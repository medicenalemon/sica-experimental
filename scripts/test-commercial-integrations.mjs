import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createApplication} from '../server/http.mjs'
import {handleFetch} from '../server/fetch-adapter.mjs'
import {initialState} from '../.server/domain/seed.js'
import {loadTextileDemo} from '../.server/domain/demo.js'
import {createDocument,remainingLines} from '../.server/domain/engine.js'
import {readXlsx} from '../.server/domain/files.js'
import {today} from '../.server/domain/constants.js'
import {integrationRecords} from '../server/integration-records.mjs'
import {mercadoLibre} from '../server/marketplace-api.mjs'
import {marketplaceSync} from '../server/marketplace-sync.mjs'

test('Mercado Libre rotates credentials and updates only the configured stock location',async()=>{
 const storage=new Map(),records={get:async key=>storage.get(key),set:async(key,value)=>storage.set(key,value)}
 const shop={account:'101',clientId:'111',clientSecret:'test-secret',refreshToken:'test-initial',locationId:'42',priceMode:'standard'}
 const repository={key:Buffer.alloc(32,7)}
 const signal=AbortSignal.timeout(10000)
 let refreshed=0,stockWrites=0,priceWrites=0
 async function fetchStub(address,options){
  const {pathname}=new URL(address)
  if(pathname==='/oauth/token'){
   refreshed++
   assert.equal(options.body.get('refresh_token'),'test-initial')
   return Response.json({user_id:101,access_token:'access-test',refresh_token:'rotated-test',expires_in:21600})
  }
  assert.equal(options.headers.Authorization,'Bearer access-test')
  if(pathname==='/items/MLA123')return Response.json({seller_id:101,title:'Ejemplo',status:'active',currency_id:'ARS',user_product_id:'MLAU12',price:10})
  if(pathname==='/items/MLA123/prices')return Response.json({prices:[{amount:10,currency_id:'ARS',type:'standard',conditions:{context_restrictions:['channel_marketplace']}}]})
  if(pathname==='/items/MLA123/prices/standard'){
   priceWrites++
   assert.deepEqual(JSON.parse(options.body),{prices:[{amount:20,currency_id:'ARS',conditions:{context_restrictions:['channel_marketplace']}}]})
   return Response.json({ok:true})
  }
  if(pathname==='/user-products/MLAU12/stock')return Response.json({locations:[{type:'seller_warehouse',store_id:'42',network_node_id:'55',quantity:2},{type:'meli_facility',quantity:8}]},{headers:{'x-version':'5'}})
  if(pathname==='/user-products/MLAU12/stock/type/seller_warehouse'){
   stockWrites++
   assert.equal(options.headers['x-version'],'5')
   assert.deepEqual(JSON.parse(options.body),{locations:[{store_id:'42',network_node_id:'55',quantity:9}]})
   return Response.json({ok:true})
  }
  throw new Error('Ruta no esperada: '+pathname)
 }
 const link={id:'link',externalId:'MLA123'}
 const synced=await mercadoLibre(shop,repository,records,fetchStub,signal).listing(link,{sku:'SKU',stock:9,price:20})
 assert.equal(synced.stock,9)
 assert.equal(synced.price,20)
 assert.equal(stockWrites,1);assert.equal(priceWrites,1)
 await mercadoLibre(shop,repository,records,fetchStub,signal).listing(link,{sku:'SKU'})
 assert.equal(refreshed,1)
 assert.doesNotMatch(JSON.stringify([...storage.values()]),/access-test|rotated-test/)
})

test('commercial routes send PDFs and customer statements to stored contacts and synchronize both marketplaces idempotently',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sica-commercial-')),origin='https://sica.test',password='Commercial-Only-Test-2026'
 const state=initialState();loadTextileDemo(state)
 const client=state.parties.find(p=>p.side==='cliente'),product=state.products.find(p=>p.sku==='REM-M-NEG')
 client.email='destinatario@example.test';client.phone='+5493811234567'
 const invoice=createDocument(state,{kind:'factura',side:'cliente',letter:'X',date:today(),due:today(),branchId:'central',partyId:client.id,lines:[{productId:product.id,description:product.name,unit:product.unit,quantity:1,price:10000,tax:product.tax,discount:0}],payments:[],perceptions:0,sourceId:'',allocations:[],observations:'Prueba de cuenta',responsible:'Test',costCenter:'',depositId:'',official:false,valued:true,seller:client.seller,priceList:client.priceList},'Administrador General')
 state.masters.ecommerce.push({id:'ml-link',name:'Mercado Libre',productId:product.id,platform:'Mercado Libre',externalId:'MLA123'},{id:'tn-link',name:'Tiendanube',productId:product.id,platform:'Tiendanube',externalId:'321',externalVariantId:'22'})
 const shop={branchId:'central',depositId:'principal',customerId:client.id,ordersSince:new Date(Date.now()-86400000).toISOString().slice(0,10),publishPrices:true,publishStock:true}
 const calls=[]
 let cancelled=false
 const upstream=async(address,options)=>{
  const {origin,pathname,searchParams}=new URL(address)
  const body=options.body instanceof FormData?options.body:options.body?JSON.parse(options.body):undefined
  calls.push({origin,pathname,method:options.method,body})
  if(origin==='https://api.resend.com')return Response.json({id:'email-id'})
  if(origin==='https://graph.facebook.com')return Response.json(pathname.endsWith('/media')?{id:'pdf-media-id'}:{messages:[{id:'message-id'}]})
  if(pathname==='/orders/search'){
   assert.equal(searchParams.get('seller'),'101')
   return Response.json({paging:{total:1},results:[{id:'111',seller:{id:101},status:cancelled?'cancelled':'paid',date_created:today()+'T13:00:00-03:00',currency_id:'ARS',order_items:[{item:{id:'MLA123',seller_sku:product.sku},quantity:1,unit_price:100}]}]})
  }
  if(pathname==='/2025-03/102/orders')return Response.json([{id:222,status:'open',payment_status:'paid',created_at:today()+'T14:00:00-03:00',currency:'ARS',products:[{product_id:321,variant_id:22,sku:product.sku,quantity:1,price:'120'}]}])
  if(options.method==='PUT')return Response.json({ok:true})
  if(pathname==='/items/MLA123')return Response.json({seller_id:101,title:'Artículo ML',status:'active',seller_custom_field:product.sku,price:50,available_quantity:3,currency_id:'ARS'})
  if(pathname==='/2025-03/102/products/321')return Response.json({name:{es:'Artículo TN'},published:true,variants:[{id:22,sku:product.sku,price:'100',stock:3}]})
  throw new Error('Ruta de proveedor inesperada: '+pathname)
 }
 const tasks=[]
 const app=await createApplication({fetchOnly:true,filename:join(dir,'sica.sqlite'),adminPassword:password,origins:[origin],bearerSessions:true,waitUntil:task=>tasks.push(task),integrationFetch:upstream,integrations:{sica:{statements:{email:{token:'email-test',from:'SICA <cuentas@example.test>'},whatsapp:{token:'wa-test',phoneNumberId:'1234',apiVersion:'v24.0',template:'cuenta_sica',invoiceTemplate:'comprobante_sica',language:'es_AR'}},marketplace:{mercadoLibre:{...shop,account:'101',accessToken:'ml-test'},tiendanube:{...shop,account:'102',accessToken:'tn-test',userAgent:'SICA test (test@example.test)'}}}}})
 let auth={}
 const call=(path,input,headers=auth)=>handleFetch(app,new Request(origin+'/sica-api/api/'+path,{method:input===undefined?'GET':'POST',headers:{Origin:origin,'X-SICA-Client':'web','Content-Type':'application/json',...headers},body:input===undefined?undefined:JSON.stringify(input)}))
 try{
  assert.equal((await call('statement-delivery')).status,401)
  const login=await (await call('login',{username:'admin',password})).json()
  auth={Authorization:'Bearer '+login.token,'X-SICA-CSRF':login.csrf}
  const restored=await call('restore',{revision:0,requestId:crypto.randomUUID(),command:{state}})
  assert.equal(restored.status,200)
  assert.deepEqual(await (await call('statement-delivery')).json(),{email:true,whatsapp:true})
  const input={requestId:crypto.randomUUID(),partyId:client.id,branch:'all',channel:'email',source:{sellerId:client.seller},to:'incorrecto@example.test'}
  assert.equal((await call('statement-delivery',input,{Authorization:auth.Authorization})).status,403)
  assert.equal((await (await call('statement-delivery',input)).json()).status,'accepted')
  assert.equal((await (await call('statement-delivery',input)).json()).status,'accepted')
  const emails=calls.filter(call=>call.origin==='https://api.resend.com')
  assert.equal(emails.length,1)
  assert.deepEqual(emails[0].body.to,[client.email])
  assert.equal(emails[0].body.attachments[0].filename,`Cuenta_Corriente_${client.name.replace(/\s+/g,'_')}.xlsx`)
  const attachment=Buffer.from(emails[0].body.attachments[0].content,'base64')
  const workbook=await readXlsx(new File([attachment],'sica.xlsx'))
  assert.equal(workbook.rows[0].Comprobante,invoice.number)
  const whatsapp=await (await call('statement-delivery',{...input,channel:'whatsapp',source:{documentId:invoice.id}})).json()
  assert.equal(whatsapp.status,'accepted')
  const message=calls.find(call=>call.origin==='https://graph.facebook.com').body
  assert.equal(message.to,'5493811234567')
  const file=message.template.components[0].parameters[0].text
  const download=await call('statement-files/'+file,undefined,{})
  assert.equal(download.status,200)
  assert.equal(download.headers.get('cache-control'),'no-store')
  assert.equal((await readXlsx(new File([await download.arrayBuffer()],'sica.xlsx'))).rows[0].Comprobante,invoice.number)
  assert.equal((await call('statement-files/'+'a'.repeat(64)+'.xlsx',undefined,{})).status,404)
  const write={revision:app.repository.read().revision,requestId:crypto.randomUUID(),command:{type:'document.create',document:{...invoice,observations:'Factura que se acaba de registrar'}}}
  const saved=await (await call('commands',write)).json()
  const sale=saved.state.documents.find(item=>item.id===saved.documentId)
  assert.ok(sale&&sale.id!==invoice.id)
  const retry=await (await call('commands',write)).json()
  assert.equal(retry.duplicate,true)
  assert.equal(retry.documentId,sale.id)
  const pdfInput={requestId:crypto.randomUUID(),partyId:client.id,branch:sale.branchId,channel:'email',source:{invoiceId:sale.id,version:'internal'},to:'incorrecto@example.test'}
  assert.equal((await call('statement-delivery',{...pdfInput,branch:'all'})).status,403)
  assert.equal((await call('statement-delivery',{...pdfInput,source:{invoiceId:sale.id,version:'fiscal'}})).status,409)
  assert.equal((await (await call('statement-delivery',pdfInput)).json()).status,'accepted')
  assert.equal((await (await call('statement-delivery',pdfInput)).json()).status,'accepted')
  const pdfEmails=calls.filter(call=>call.origin==='https://api.resend.com'&&call.body.attachments[0].filename.endsWith('.pdf'))
  assert.equal(pdfEmails.length,1)
  assert.deepEqual(pdfEmails[0].body.to,[client.email])
  assert.match(pdfEmails[0].body.subject,/Sin validez fiscal/)
  const pdfEmail=pdfEmails[0].body.attachments[0]
  assert.equal(pdfEmail.filename,`SICA_INTERNO_${sale.number}.pdf`)
  assert.equal(Buffer.from(pdfEmail.content,'base64').subarray(0,5).toString(),'%PDF-')
  assert.equal((await (await call('statement-delivery',{...pdfInput,channel:'whatsapp'})).json()).status,'accepted')
  const media=calls.find(call=>call.pathname.endsWith('/media')).body.get('file')
  assert.equal(media.type,'application/pdf')
  assert.equal(media.name,pdfEmail.filename)
  assert.equal(Buffer.from(await media.arrayBuffer()).subarray(0,5).toString(),'%PDF-')
  const invoiceMessage=calls.find(call=>call.body?.template?.name==='comprobante_sica').body
  assert.equal(invoiceMessage.to,'5493811234567')
  assert.deepEqual(invoiceMessage.template.components,[{type:'header',parameters:[{type:'document',document:{id:'pdf-media-id',filename:pdfEmail.filename}}]}])
  const notesUser={id:crypto.randomUUID(),name:'Operadora notas',username:'notas',role:'Personalizado',active:true,permissions:'seleccion,/clientes/notas'}
  const createUser=await call('commands',{revision:app.repository.read().revision,requestId:crypto.randomUUID(),
   command:{type:'users.save',item:notesUser,password}})
  assert.equal(createUser.status,200)
  const notesLogin=await (await call('login',{username:notesUser.username,password},{})).json()
  const notesAuth={Authorization:'Bearer '+notesLogin.token,'X-SICA-CSRF':notesLogin.csrf}
  assert.equal(notesLogin.state.parties.find(party=>party.id===client.id).email,client.email)
  assert.equal((await call('statement-delivery',{...pdfInput,requestId:crypto.randomUUID()},notesAuth)).status,403)
  for(const [kind,title] of [['credito','Nota de crédito'],['debito','Nota de débito']]){
   const noteWrite={...write,revision:app.repository.read().revision,requestId:crypto.randomUUID(),
    command:{type:'document.create',document:{...invoice,kind,sourceId:sale.id}}}
   const noteResponse=await call('commands',noteWrite)
   assert.equal(noteResponse.status,200,await noteResponse.clone().text())
   const {documentId}=await noteResponse.json()
   const {state:notesState}=await (await call('state',undefined,notesAuth)).json()
   assert.deepEqual(notesState.notePrintReferences[sale.id],{number:sale.number,date:sale.date})
   assert.ok(!notesState.documents.some(document=>document.id===sale.id))
   const noteInput={...pdfInput,requestId:crypto.randomUUID(),source:{invoiceId:documentId,version:'internal'}}
   for(const channel of ['email','whatsapp']){
    assert.equal((await (await call('statement-delivery',{...noteInput,channel},notesAuth)).json()).status,'accepted')
   }
   const email=calls.filter(call=>call.origin==='https://api.resend.com').at(-1).body
   const noteMedia=calls.filter(call=>call.pathname.endsWith('/media')).at(-1).body.get('file')
   assert.ok(email.subject.startsWith(title))
   assert.equal(noteMedia.type,'application/pdf')
   assert.equal(noteMedia.name,email.attachments[0].filename)
   assert.equal(Buffer.from(email.attachments[0].content,'base64').subarray(0,5).toString(),'%PDF-')
  }
  assert.equal((await call('marketplace/sync',{})).status,202)
  await Promise.all(tasks.splice(0))
  const status=await (await call('marketplace')).json()
  assert.equal(status['Mercado Libre'].last.imported,1,JSON.stringify(status))
  assert.equal(status.Tiendanube.last.imported,1,JSON.stringify(status))
  const orders=app.repository.read().state.documents.filter(doc=>doc.marketplaceOrder)
  assert.deepEqual(orders.map(order=>order.marketplaceOrder.id).sort(),['111','222'])
  assert.ok(calls.some(call=>call.pathname==='/items/MLA123'&&call.method==='PUT'&&call.body.available_quantity!==undefined&&call.body.price>0))
  assert.ok(calls.some(call=>call.pathname==='/2025-03/102/products/321/variants/22'&&call.body.stock!==undefined&&Number(call.body.price)>0))
  cancelled=true
  await call('marketplace/sync',{});await Promise.all(tasks.splice(0))
  const updated=app.repository.read().state
  const after=updated.documents.filter(doc=>doc.marketplaceOrder)
  assert.equal(after.length,2)
  assert.equal(after.find(doc=>doc.marketplaceOrder.id==='111').marketplaceOrder.cancelled,true)
  assert.deepEqual(remainingLines(updated,after.find(doc=>doc.marketplaceOrder.id==='111')),[])
  const blockedMarket=marketplaceSync(app.repository,{mercadoLibre:{...shop,account:'103',accessToken:'ml-test',customerId:'cliente-de-otra-empresa'}},()=>{
   assert.fail('Una tienda con referencias inválidas no debe contactar al proveedor.')
  })
  const configuration=(await blockedMarket.status())['Mercado Libre']
  assert.match(configuration.configurationIssues[0],/cliente activo/)
  await blockedMarket.queue(true)
  assert.equal((await blockedMarket.status())['Mercado Libre'].last.imported,0)
  const records=integrationRecords(app.repository)
  await records.add('expired-test',{value:1},Date.now()-1)
  assert.equal(await records.get('expired-test'),null)
  await records.prune()
  assert.equal(app.repository.db.prepare("SELECT COUNT(*) AS count FROM integration_records WHERE key='expired-test'").get().count,0)
 }finally{
  await app.close()
  await rm(dir,{recursive:true,force:true})
 }
})

test('configured invoices send once on save and local downloads never replace the existing PDF',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sica-pdf-save-'))
 const origin='http://127.0.0.1:5257',password='Local-Automatic-QA-2026'
 const calls=[]
 const whatsappCalls=[]
 let rejectEmail=false
 const app=await createApplication({
  filename:join(dir,'qa.sqlite'),adminPassword:password,origins:[origin],bearerSessions:true,localPdfDirectory:dir,
  integrations:{sica:{statements:{autoSendInvoices:true,email:{token:'test',from:'SICA <cuentas@example.test>'},
   whatsapp:{token:'test',phoneNumberId:'1234',apiVersion:'v24.0',invoiceTemplate:'comprobante_qa',language:'es_AR'}}}},
  integrationFetch:async(url,options)=>{
   if(url==='https://graph.facebook.com/v24.0/1234/media'){
    const file=options.body.get('file')
    assert.equal(Buffer.from(await file.arrayBuffer()).subarray(0,5).toString(),'%PDF-')
    return Response.json({id:'test-media'})
   }
   if(url==='https://graph.facebook.com/v24.0/1234/messages'){
    const message=JSON.parse(options.body)
    assert.equal(message.to,'5493811234567')
    assert.equal(message.template.components[0].parameters[0].document.id,'test-media')
    whatsappCalls.push(message)
    return Response.json({messages:[{id:'test-whatsapp'}]})
   }
   assert.equal(url,'https://api.resend.com/emails')
   const input=JSON.parse(options.body)
   assert.deepEqual(input.to,['prueba@example.test'])
   assert.equal(Buffer.from(input.attachments[0].content,'base64').subarray(0,5).toString(),'%PDF-')
   calls.push(input)
   return rejectEmail?Response.json({error:'simulated'},{status:422}):Response.json({id:'test-email'})
  },
 })
 let auth={}
 const call=(path,input,remoteAddress='127.0.0.1')=>handleFetch(app,new Request(origin+'/api/'+path,{
  method:input?'POST':'GET',headers:{...auth,Origin:origin,'Content-Type':'application/json','X-SICA-Client':'web'},
  body:input?JSON.stringify(input):undefined,
 }),{prefix:'',remoteAddress})
 try {
  const login=await (await call('login',{username:'admin',password})).json()
  assert.equal(login.localInvoiceDownloads,true)
  auth={Authorization:'Bearer '+login.token,'X-SICA-CSRF':login.csrf}
  const state=initialState()
  loadTextileDemo(state)
  const customer=state.parties.find(item=>item.side==='cliente')
  customer.email='prueba@example.test'
  customer.phone='+5493811234567'
  const restore=await call('restore',{revision:login.revision,requestId:crypto.randomUUID(),command:{state}})
  assert.equal(restore.status,200,await restore.clone().text())
  const product=state.products[0]
  const date=today()
  const write={revision:(await restore.json()).revision,requestId:crypto.randomUUID(),command:{type:'document.create',document:{
   kind:'factura',side:'cliente',letter:'X',date,due:date,partyId:customer.id,branchId:'central',sourceId:'',
   lines:[{productId:product.id,description:product.name,unit:product.unit,tax:'Exento',quantity:1,price:1000,discount:0}],
   perceptions:0,payments:[],allocations:[],observations:'PDF de prueba',responsible:'QA',costCenter:'',depositId:'',official:false,valued:true,
  }}}
  const response=await call('commands',write)
  assert.equal(response.status,200,await response.clone().text())
  const saved=await response.json()
  assert.deepEqual(saved.delivery,[{channel:'email',status:'accepted'},{channel:'whatsapp',status:'accepted'}])
  assert.equal((await (await call('commands',write)).json()).duplicate,true)
  assert.equal(calls.length,1)
  assert.equal(whatsappCalls.length,1)

  const download={documentId:saved.documentId,version:'internal'}
  assert.equal((await call('local-invoice-download',download,'192.0.2.5')).status,404)
  assert.equal((await call('local-invoice-download',{...download,version:'fiscal'})).status,409)
  const first=await (await call('local-invoice-download',download)).json()
  const second=await (await call('local-invoice-download',download)).json()
  assert.match(second.filename,/ \(1\)\.pdf$/)
  const firstPdf=await readFile(join(dir,first.filename))
  assert.equal(firstPdf.subarray(0,5).toString(),'%PDF-')
  assert.equal(first.filename,calls[0].attachments[0].filename)
  assert.ok((await readFile(join(dir,second.filename))).length>0)

  rejectEmail=true
  const note={revision:saved.revision,requestId:crypto.randomUUID(),command:{type:'document.create',
   document:{...write.command.document,kind:'credito',sourceId:saved.documentId}}}
  const failure=await call('commands',note)
  assert.equal(failure.status,200,await failure.clone().text())
  const stored=await failure.json()
  assert.equal(stored.delivery[0].status,'failed')
  assert.equal(stored.delivery[1].status,'accepted')
  assert.ok(stored.state.documents.some(doc=>doc.id===stored.documentId&&doc.kind==='credito'))
 }finally{
  await app.close()
  await rm(dir,{recursive:true,force:true})
 }
})
