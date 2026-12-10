import {Buffer} from 'node:buffer'
import {createHash,randomBytes} from 'node:crypto'
import {accountStatementMime,buildAccountStatement,statementMessage} from '../.server/domain/account-statements.js'
import {contactDestinations} from '../.server/domain/contact-drafts.js'
import {bulkAccountsPath,bulkAccountCustomers} from '../.server/domain/statement-delivery.js'
import {canAccess} from '../.server/domain/permissions.js'
import {ApiError} from './api-error.mjs'
import {integrationRecords,integrationSnapshot} from './integration-records.mjs'

const ttl=7*24*60*60*1000
const hash=value=>createHash('sha256').update(value).digest('hex')
const fileKey=token=>`statement-file:${hash(token)}`

export function statementDelivery(repository,config={},request=fetch) {
 const records=integrationRecords(repository)
 const {email,whatsapp}=config
 const status={email:Boolean(email?.token&&email?.from),whatsapp:Boolean(whatsapp?.token&&/^\d+$/.test(whatsapp.phoneNumberId||'')&&/^v\d+\.\d+$/.test(whatsapp.apiVersion||''))}
 if(status.whatsapp&&whatsapp.template&&!whatsapp.language)throw new Error('Configurá el idioma de la plantilla WhatsApp.')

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
  const fromBulk=typeof source?.sellerId==='string'
  if(!canAccess(actor,fromBulk?bulkAccountsPath:'/clientes/cuenta-corriente'))throw new ApiError(403,'Tu perfil no permite enviar estos estados de cuenta.')
  if(!status[channel])return {channel,status:'unavailable',message:'Canal sin configurar.'}
  const {state}=await integrationSnapshot(repository)
  const party=state.parties.find(item=>item.id===partyId&&item.side==='cliente'&&!item.archived)
  if(!party||(branch!=='all'&&!state.masters.branches.some(item=>item.id===branch)))throw new ApiError(404,'Cliente o sucursal no disponible.')
  if(fromBulk){
   const {sellers}=bulkAccountCustomers(state,branch)
   if(party.seller!==source.sellerId||!sellers.some(seller=>seller.id===source.sellerId))throw new ApiError(409,'El cliente ya no pertenece al listado seleccionado.')
  }else{
   const document=state.documents.find(item=>item.id===source?.documentId&&item.partyId===partyId&&item.side==='cliente')
   if(!document||!['factura','cobro'].includes(document.kind)||!canAccess(actor,document.kind==='factura'?'/clientes/ventas':'/clientes/cobros'))throw new ApiError(403,'Comprobante no disponible para el envío.')
  }
  const destination=contactDestinations(party)[channel]
  if(!destination)return {channel,status:'unavailable',message:'El cliente no tiene un contacto válido para este canal.'}
  const key=`statement-send:${hash([actor.userId,requestId,partyId,channel].join('\n'))}`
  const expires=Date.now()+ttl
  await records.prune()
  const prior=await records.get(key)
  if(prior)return prior
  const {filename,bytes}=await buildAccountStatement(state,party,branch)
  if(bytes.byteLength>20*1024*1024)throw new ApiError(413,'El XLSX supera el tamaño admitido para envío.')
  const {subject,body}=statementMessage(party,state.settings.name)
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
    if(whatsapp.template){
     const token=randomBytes(32).toString('hex')
     sharedFile=fileKey(token)
     await records.add(sharedFile,{content:Buffer.from(bytes).toString('base64')},expires)
     const response=await provider(`${url}/messages`,whatsapp.token,{...envelope,type:'template',template:{name:whatsapp.template,language:{code:whatsapp.language},components:[{type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:`${token}.xlsx`}]}]}})
     if(!response.messages?.[0]?.id)throw new Error('Envío sin identificador.')
    }else{
     const form=new FormData()
     form.set('messaging_product','whatsapp')
     form.set('file',new Blob([bytes],{type:accountStatementMime}),filename)
     const media=await provider(`${url}/media`,whatsapp.token,form)
     if(!media.id)throw new ApiError(502,'WhatsApp no identificó el adjunto.')
     const response=await provider(`${url}/messages`,whatsapp.token,{...envelope,type:'document',document:{id:media.id,filename,caption:body}})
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
 return {status,send,getFile,prune:records.prune}
}
