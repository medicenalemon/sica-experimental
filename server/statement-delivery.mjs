import {Buffer} from 'node:buffer'
import {createHash,randomBytes} from 'node:crypto'
import {accountStatementMime,buildAccountStatement,statementMessage} from '../.server/domain/account-statements.js'
import {contactDestinations} from '../.server/domain/contact-drafts.js'
import {bulkAccountsPath,bulkAccountCustomers,customerDocumentPath} from '../.server/domain/statement-delivery.js'
import {canAccess} from '../.server/domain/permissions.js'
import {ApiError} from './api-error.mjs'
import {integrationRecords,integrationSnapshot} from './integration-records.mjs'
import {invoiceAttachment} from './invoice-delivery.mjs'

const ttl=7*24*60*60*1000
const hash=value=>createHash('sha256').update(value).digest('hex')
const fileKey=token=>`statement-file:${hash(token)}`

export function statementDelivery(repository,config={},request=fetch) {
 const records=integrationRecords(repository)
 const {email,whatsapp}=config
 const status={email:Boolean(email?.token&&email?.from),whatsapp:Boolean(whatsapp?.token&&/^\d+$/.test(whatsapp.phoneNumberId||'')&&/^v\d+\.\d+$/.test(whatsapp.apiVersion||''))}
 if(status.whatsapp&&(whatsapp.template||whatsapp.invoiceTemplate)&&!whatsapp.language)throw new Error('Configurá el idioma de la plantilla WhatsApp.')

 async function provider(url,token,body,headers={}) {
  const json=!(body instanceof FormData)
  const response=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(7500),headers:{Authorization:`Bearer ${token}`,...(json?{'Content-Type':'application/json'}:{}),...headers},body:json?JSON.stringify(body):body})
  if(!response.ok){
   if(response.status>=500||response.status===408)throw new Error('El proveedor no confirmó el envío.')
   throw new ApiError(response.status,'El proveedor rechazó el envío. Revisá sus permisos y el destinatario.')
  }
  return response.json()
 }

 async function getFile(token) {
  if(!status.whatsapp||!whatsapp.template)return null
  const stored=await records.get(fileKey(token))
  return stored?Buffer.from(stored.content,'base64'):null
 }

 async function send(actor,input) {
  const {requestId,partyId,channel,branch,source}=input
  if(typeof requestId!=='string'||!/^[-a-f0-9]{36}$/.test(requestId)||typeof partyId!=='string'||typeof branch!=='string'||!['email','whatsapp'].includes(channel))throw new ApiError(400,'Solicitud de envío inválida.')
  const isInvoice=source&&Object.hasOwn(source,'invoiceId')
  const fromBulk=!isInvoice&&typeof source?.sellerId==='string'
  if(isInvoice&&(typeof source.invoiceId!=='string'||!['internal','fiscal'].includes(source.version)))throw new ApiError(400,'Solicitud de envío de comprobante inválida.')
  if(isInvoice&&!['/clientes/ventas','/clientes/notas'].some(path=>canAccess(actor,path)))throw new ApiError(403,'Tu perfil no permite enviar este documento.')
  if(!isInvoice&&!canAccess(actor,fromBulk?bulkAccountsPath:'/clientes/cuenta-corriente'))throw new ApiError(403,'Tu perfil no permite enviar este documento.')
  if(!isInvoice&&!status[channel])return {channel,status:'unavailable',message:'Canal sin configurar.'}
  const {state}=await integrationSnapshot(repository)
  const party=state.parties.find(item=>item.id===partyId&&item.side==='cliente'&&!item.archived)
  if(!party||(branch!=='all'&&!state.masters.branches.some(item=>item.id===branch)))throw new ApiError(404,'Cliente o sucursal no disponible.')
  let invoice
  if(isInvoice){
   invoice=state.documents.find(item=>item.id===source.invoiceId&&item.partyId===partyId&&item.side==='cliente')
   const path=invoice&&customerDocumentPath(invoice)
   if(!path||invoice.branchId!==branch||!canAccess(actor,path))throw new ApiError(403,'Comprobante no disponible para el envío.')
   if(!status[channel])return {channel,status:'unavailable',message:'Canal sin configurar.'}
  }else if(fromBulk){
   const {sellers}=bulkAccountCustomers(state,branch)
   if(party.seller!==source.sellerId||!sellers.some(seller=>seller.id===source.sellerId))throw new ApiError(409,'El cliente ya no pertenece al listado seleccionado.')
  }else{
   const document=state.documents.find(item=>item.id===source?.documentId&&item.partyId===partyId&&item.side==='cliente')
   if(!document||!['factura','cobro'].includes(document.kind)||!canAccess(actor,document.kind==='factura'?'/clientes/ventas':'/clientes/cobros'))throw new ApiError(403,'Comprobante no disponible para el envío.')
  }
  const destination=contactDestinations(party)[channel]
  if(!destination)return {channel,status:'unavailable',message:'El cliente no tiene un contacto válido para este canal.'}
  const requestScope=invoice?[actor.userId,requestId,partyId,channel,invoice.id,source.version]:[actor.userId,requestId,partyId,channel]
  const key=`${invoice?'invoice':'statement'}-send:${hash(requestScope.join('\n'))}`
  const expires=Date.now()+ttl
  await records.prune()
  const prior=await records.get(key)
  if(prior)return prior
  const {filename,bytes,mime,subject,body}=invoice?await invoiceAttachment(repository,state,invoice,source.version):{
   ...await buildAccountStatement(state,party,branch),mime:accountStatementMime,...statementMessage(party,state.settings.name),
  }
  if(bytes.byteLength>20*1024*1024)throw new ApiError(413,'El archivo supera el tamaño admitido para envío.')
  const pending={channel,status:'uncertain',message:'El proveedor todavía no confirmó el envío. Revisá su historial antes de reenviar.'}
  if(!await records.add(key,pending,expires))return (await records.get(key))??pending
  let result
  let sharedFile
  try {
   if(channel==='email'){
    const response=await provider('https://api.resend.com/emails',email.token,{from:email.from,to:[destination],subject,text:body,attachments:[{filename,content:Buffer.from(bytes).toString('base64')}]},{'Idempotency-Key':`sica-${hash(repository.companyId+key)}`})
    if(!response.id)throw new Error('Envío sin identificador.')
   }else{
    const url=`https://graph.facebook.com/${whatsapp.apiVersion}/${whatsapp.phoneNumberId}`
    const envelope={messaging_product:'whatsapp',to:destination}
    if(!invoice&&whatsapp.template){
     const token=randomBytes(32).toString('hex')
     sharedFile=fileKey(token)
     await records.add(sharedFile,{content:Buffer.from(bytes).toString('base64')},expires)
     const response=await provider(`${url}/messages`,whatsapp.token,{...envelope,type:'template',template:{name:whatsapp.template,language:{code:whatsapp.language},components:[{type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:`${token}.xlsx`}]}]}})
     if(!response.messages?.[0]?.id)throw new Error('Envío sin identificador.')
    }else{
     const form=new FormData()
     form.set('messaging_product','whatsapp')
     form.set('file',new Blob([bytes],{type:mime}),filename)
     const media=await provider(`${url}/media`,whatsapp.token,form)
     if(!media.id)throw new ApiError(502,'WhatsApp no identificó el adjunto.')
     const document={id:media.id,filename}
     const message=invoice&&whatsapp.invoiceTemplate?{
      type:'template',template:{name:whatsapp.invoiceTemplate,language:{code:whatsapp.language},components:[{type:'header',parameters:[{type:'document',document}]}]},
     }:{type:'document',document:{...document,caption:body}}
     const response=await provider(`${url}/messages`,whatsapp.token,{...envelope,...message})
     if(!response.messages?.[0]?.id)throw new Error('Envío sin identificador.')
    }
   }
   result={channel,status:'accepted'}
  }catch(error){
   result=error instanceof ApiError?{channel,status:'failed',message:error.message}:pending
   if(sharedFile&&result.status==='failed')await records.delete(sharedFile)
  }
  await records.set(key,result,expires)
  return result
 }
 async function afterDocumentSaved(actor,document,documentId,requestId) {
  if(config.autoSendInvoices!==true||!documentId||!customerDocumentPath(document))return undefined
  const channels=['email','whatsapp'].filter(channel=>status[channel])
  if(!channels.length)return undefined
  // The commit already succeeded. Delivery failures must never be reported as a failed sale.
  return Promise.all(channels.map(async channel=>{
   try {
    return await send(actor,{requestId,partyId:document.partyId,branch:document.branchId,channel,
     source:{invoiceId:documentId,version:'internal'}})
   } catch {
    return {channel,status:'failed',message:'No se pudo preparar el envío automático del PDF.'}
   }
  }))
 }
 const autoSendInvoices=config.autoSendInvoices===true&&(status.email||status.whatsapp)
 return {status:{...status,...(autoSendInvoices?{autoSendInvoices}:{})},
  send,afterDocumentSaved,getFile,prune:records.prune}
}
