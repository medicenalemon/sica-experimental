import { dateLabel, pesoAmountInWords } from './constants'
import type { CommercialPrintContext } from './commercial-print-context'
import { lineTotals } from './engine'
import { fiscalVatRate } from './fiscal'
import type { FiscalRecord, FiscalRequest } from './fiscal'
import { fiscalPrintModel } from './fiscal-print'
import { invoiceTemplateTheme } from './invoice-template'
import type { InvoiceTemplate } from './invoice-template'
import { createReceiptPdfDocument, receiptPdfLines } from './receipt-pdf'
import type { ReceiptFonts } from './receipt-pdf'
import type { Document, Line } from './types'

const amount=(n:number)=>new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)
const numeric=(n:number)=>new Intl.NumberFormat('es-AR',{maximumFractionDigits:6}).format(n)
const printable=(s:unknown)=>Array.from(String(s??'').normalize('NFC'),c=>c<' '&&c!=='\n'?' ':c).join('').replace(/[→–—]/g,'-').replace(/[^\n\u0020-\u00ff]/g,'?')
const percentage=(rate:string)=>`${numeric(Number(rate))} %`

export async function buildFiscalPdf(request:FiscalRequest,record:FiscalRecord,template?:InvoiceTemplate,example=false,fonts?:ReceiptFonts) {
 const model=fiscalPrintModel(request,record)
 const {issuer,receiver,saleTerms}=request.snapshot,d=request.detail
 const production=record.environment==='produccion',simulation=production&&record.simulated===true
 const banner=example?'EJEMPLO DE FACTURA - SIN VALIDEZ FISCAL':production?(simulation?'SIMULACIÓN DE PRODUCCIÓN - SIN VALIDEZ FISCAL':'ORIGINAL - COMPROBANTE ELECTRÓNICO'):'HOMOLOGACIÓN - SIN VALIDEZ FISCAL'
 const totals:InvoiceLayout['totals']=request.letter==='A'?[['Neto gravado',d.ImpNeto],['Exento',d.ImpOpEx],['No gravado',d.ImpTotConc],['Total IVA',d.ImpIVA],['Otros tributos',d.ImpTrib]]:request.letter==='B'?[['Subtotal (IVA incluido)',d.ImpTotal-d.ImpTrib],['IVA contenido',d.ImpIVA],['Otros tributos',d.ImpTrib]]:[['Subtotal',d.ImpNeto],['Otros tributos',d.ImpTrib]]
 const vatBreakdown=request.letter==='A'?request.iva.map(item=>{
  const rate=fiscalVatRate(item.Id)
  return {label:rate===undefined?`IVA cód. ${item.Id}`:`IVA ${percentage(rate)}`,base:item.BaseImp,tax:item.Importe}
 }):[]
 const doc=await renderInvoice({title:model.title,letter:request.letter,number:model.number,emission:dateLabel(model.emission),
  banner,code:record.type,
  issuer:`${issuer.name}\nCUIT: ${request.issuer}\nCondición IVA: ${issuer.iva}\nDomicilio: ${issuer.address||'No informado en la solicitud'}\nIngresos Brutos: ${issuer.iibbRegistration||'No informado en la solicitud original'}\nINICIO DE ACTIVIDADES: ${issuer.activityStart||'No informado en la solicitud original'}`,
  receiver:`${receiver.name}\nCUIT: ${d.DocNro}\nCondición IVA: ${receiver.iva}${receiver.iva==='Consumidor Final'?' | A CONSUMIDOR FINAL':''}\nDomicilio: ${receiver.address||'No informado en la solicitud'}`,
  saleTerms,due:request.snapshot.due&&dateLabel(request.snapshot.due),paymentMethod:request.snapshot.paymentMethod,
  lines:model.lines.map((line,index)=>({...line,sku:request.snapshot.lineSkus?.[index]})),totals,vatBreakdown,total:d.ImpTotal,fiscal:{request,record,model,example}},template,fonts)
 doc.setProperties({title:`${example?'EJEMPLO':production?(simulation?'SIMULACION-PRODUCCION':'ORIGINAL'):'HOMOLOGACION'} ${model.title} ${request.letter} ${model.number}`,subject:production&&!simulation&&!example?'Comprobante electrónico con CAE conservado':'Prueba sin validez fiscal',author:'SICA'})
 return {doc,model}
}

export async function buildInternalInvoicePdf(document:Document,context:CommercialPrintContext,template?:InvoiceTemplate,fonts?:ReceiptFonts,note={associated:'',applications:[] as string[]}) {
 const {company,party,lineSkus,invoiceDetails}=context
 const {letter,number,date,net,vat,perceptions,total}=document
 const issuer=[company.name,company.cuit&&`CUIT: ${company.cuit}`,invoiceDetails?.companyIva&&`Condición IVA: ${invoiceDetails.companyIva}`,
  invoiceDetails?.companyAddress&&`Domicilio: ${invoiceDetails.companyAddress}`,invoiceDetails?.iibbRegistration&&`Ingresos Brutos: ${invoiceDetails.iibbRegistration}`,
  invoiceDetails?.activityStart&&`INICIO DE ACTIVIDADES: ${dateLabel(invoiceDetails.activityStart)}`].filter(Boolean).join('\n')
 const receiver=[party?.name||'Contraparte no disponible',party?.cuit&&`CUIT: ${party.cuit}`,
  invoiceDetails?.partyAddress&&`Domicilio: ${invoiceDetails.partyAddress}`,invoiceDetails?.partyIva&&`Condición IVA: ${invoiceDetails.partyIva}`].filter(Boolean).join('\n')
 const pending=document.fiscalStatus==='pendiente'&&document.fiscal?.state!=='aprobado'&&!document.fiscalHistory?.some(record=>record.state==='aprobado')
 const lines=document.lines.map((line,index)=>({...line,
  sku:lineSkus[index],...lineTotals(line,letter)}))
 const exempt=lines.filter(line=>line.tax==='Exento').reduce((sum,line)=>sum+line.net,0)
 const nonTaxable=lines.filter(line=>line.tax==='No gravado').reduce((sum,line)=>sum+line.net,0)
 const totals:InvoiceLayout['totals']=letter==='A'
  ?[['Neto gravado',net-exempt-nonTaxable],['Exento',exempt],['No gravado',nonTaxable],['Total IVA',vat],['Percepciones',perceptions]]
  :letter==='B'?[['Subtotal (IVA incluido)',total-perceptions],['IVA contenido',vat],['Percepciones',perceptions]]
   :[['Subtotal',net],['Percepciones',perceptions]]
 const grouped=new Map<string,{base:number;tax:number}>()
 if(letter==='A')for(const line of lines){
  if(line.tax==='Exento'||line.tax==='No gravado')continue
  const item=grouped.get(line.tax)??{base:0,tax:0}
  item.base+=line.net
  item.tax+=line.vat
  grouped.set(line.tax,item)
 }
 const vatBreakdown=[...grouped].map(([rate,item])=>({label:`IVA ${percentage(rate)}`,...item}))
 const title=document.kind==='credito'?'Nota de crédito':document.kind==='debito'?'Nota de débito':'Factura'
 const doc=await renderInvoice({title,letter,number,emission:dateLabel(date),banner:'COPIA INTERNA - SIN VALIDEZ FISCAL',issuer,receiver,
  saleTerms:invoiceDetails?.saleTerms,paymentMethod:invoiceDetails?.paymentMethod,due:document.due&&dateLabel(document.due),lines,totals,vatBreakdown,total,
  internal:{pending,payments:document.payments.map(payment=>[payment.method,`${amount(payment.amount)} ARS`,payment.reference].filter(Boolean).join(' | ')),observations:document.observations,note}},template,fonts)
 doc.setProperties({title:`${title} ${number} - copia interna`,author:'SICA'})
 return doc
}

interface InvoiceLayout {
 title: string
 letter: Document['letter']
 number: string
 emission: string
 banner: string
 code?: number
 issuer: string
 receiver: string
 saleTerms?: string
 due?:string
 paymentMethod?:string
 lines: (Line & {sku?:string;total:number;net:number;vat:number})[]
 totals: [string,number][]
 vatBreakdown: {label:string;base:number;tax:number}[]
 total: number
 fiscal?: {request:FiscalRequest;record:FiscalRecord;model:ReturnType<typeof fiscalPrintModel>;example:boolean}
 internal?: {pending:boolean;payments:string[];observations:string;note:{associated:string;applications:string[]}}
}

async function renderInvoice(invoice:InvoiceLayout,template?:InvoiceTemplate,fonts?:ReceiptFonts) {
 const {title:documentTitle,letter,number,emission,banner,code,fiscal,internal}=invoice
 const showVat=letter==='A'||letter==='B'
 const {model:design,fill,accent,onFill,tint}=invoiceTemplateTheme(template)
 const modern=design==='moderno',compact=design==='compacto',ink='#0f172a',border='#bac7d6'
 const embedded=!!internal||!!fonts||typeof window!=='undefined'
 const doc=embedded?await createReceiptPdfDocument(fonts):new (await import('jspdf')).jsPDF({unit:'mm',format:'a4',compress:true})
 const width=190,margin=10,bottom=273
 const currency=(value:number)=>'$ '+amount(value)
 let y=0
 function wrap(s:unknown,w:number,size:number,bold=false):string[]{
  if(embedded)return receiptPdfLines(doc,s,w,size,bold)
  doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size)
  return doc.splitTextToSize(printable(s),w)
 }
 function text(s:unknown,x:number,top:number,w:number,size=9,bold=false,align:'left'|'center'|'right'='left'){
  const lines=wrap(s,w,size,bold)
  doc.text(lines,x,top,{align})
  return lines.length*size*0.42
 }
 function heading(){
  doc.setDrawColor(border)
  doc.setFillColor(tint)
  const reference='Nº '+number
  const h=Math.max(13,wrap(reference,69,10,true).length*4.4+6)
  if(compact)doc.rect(125,12,75,h,'FD')
  else doc.roundedRect(125,12,75,h,2,2,'FD')
  doc.setTextColor(modern?accent:ink)
  text('SICA',10,19,31,15,true)
  text((documentTitle==='Factura'?'FACTURA':documentTitle)+' '+letter,43,20,80,documentTitle==='Factura'?21:14,true)
  doc.setTextColor(ink)
  text(reference,197,20,69,10,true,'right')
  y=17+h
  const bannerHeight=text(banner,10,y,123,8,true)
  text('Emisión: '+emission,200,y+1,64,9,false,'right')
  y+=Math.max(5,bannerHeight+1)
  if(code!==undefined){text('Cód. '+String(code).padStart(3,'0'),200,y,64,8,true,'right');y+=3}
  doc.line(10,y,200,y)
  y+=7
 }
 function newPage(){doc.addPage();heading()}
 function ensure(h:number){if(y+h>bottom)newPage()}
 function box(label:string,lines:string[],x:number,w:number,h:number){
  doc.setDrawColor(border)
  if(compact)doc.rect(x,y,w,h)
  else doc.roundedRect(x,y,w,h,1.5,1.5)
  doc.setFillColor(modern?fill:tint);doc.rect(x,y,w,7,'F')
  doc.setTextColor(modern?onFill:ink);text(label,x+3,y+5,w-6,9,true)
  doc.setTextColor(ink)
  lines.forEach((line,i)=>text(line,x+3,y+12+i*4,w-6,8))
 }
 function paragraph(value:string){
  for(const line of wrap(value,width,8)){ensure(6);text(line,margin,y,width,8);y+=4.5}
 }
 heading()
 const [name,...identity]=invoice.issuer.split('\n')
 for(const [i,value] of [name,...identity].entries()){
  const size=i?8:11
  for(const line of wrap(value,width,size,!i)){ensure(7);text(line,10,y,width,size,!i);y+=compact?5:6}
 }
 const customer=wrap(invoice.receiver,92,8)
 const terms=wrap([invoice.due&&'Vencimiento: '+invoice.due,invoice.saleTerms&&'Condición: '+invoice.saleTerms,
  invoice.paymentMethod&&'Forma de pago habitual: '+invoice.paymentMethod,'Moneda: pesos argentinos'].filter(Boolean).join('\n'),82,8)
 for(let offset=0;offset<Math.max(customer.length,terms.length);){
  if(y+28>bottom)newPage()
  const count=Math.min(Math.floor((bottom-y-12)/4),Math.max(customer.length,terms.length)-offset)
  const h=Math.max(4,count)*4+12
  box('Cliente',customer.slice(offset,offset+count),10,98,h)
  box('Condiciones de venta',terms.slice(offset,offset+count),112,88,h)
  y+=h+6;offset+=count
 }
 if(fiscal){
  const {detail,associated}=fiscal.request
  if(detail.FchServDesde)paragraph(`PRESTACIÓN: ${detail.FchServDesde} a ${detail.FchServHasta} | Vencimiento del pago: ${detail.FchVtoPago}`)
  for(const a of associated)paragraph(`COMPROBANTE ASOCIADO: Tipo ${a.Tipo} | Punto ${String(a.PtoVta).padStart(5,'0')} | Nº ${String(a.Nro).padStart(8,'0')} | CUIT ${a.Cuit}`)
  if(detail.FchServDesde||associated.length)y+=3
 }
 const cols=[{title:'Cant.',w:16},{title:'Código',w:22},{title:'Descripción',w:letter==='A'?42:showVat?69:84},
  {title:letter==='B'?'Precio bruto':'Precio unit.',w:28},{title:'Bonif.',w:13},
  ...(showVat?[{title:'IVA',w:15}]:[]),...(letter==='A'?[{title:'Monto IVA',w:27}]:[]),{title:'Subtotal',w:27}]
 function tableHeader(){
  doc.setDrawColor(border);doc.setFillColor(fill);doc.rect(margin,y,width,8,'FD')
  doc.setTextColor(onFill)
  let x=margin
  cols.forEach((column,i)=>{
   text(column.title,i<3?x+2:x+column.w-2,y+5,column.w-4,7.5,true,i<3?'left':'right')
   x+=column.w
  })
  doc.setTextColor(ink);y+=8
 }
 if(invoice.lines.length){
  ensure(24);tableHeader()
  for(const [index,l] of invoice.lines.entries()){
   const exempt=['Exento','No gravado'].includes(l.tax)
   const cells=[numeric(l.quantity),l.sku||'',[l.description,l.unit].filter(Boolean).join(' / '),currency(l.price),numeric(l.discount)+' %',
    ...(showVat?[exempt?l.tax:percentage(l.tax)]:[]),...(letter==='A'?[exempt?'':currency(l.vat)]:[]),currency(letter==='A'?l.net:l.total)]
   const wrapped=cells.map((value,i)=>wrap(value,cols[i].w-4,8))
   const rows=Math.max(...wrapped.map(lines=>lines.length)),step=compact?3.5:4,padding=compact?3:4
   if(y+rows*step+padding>bottom&&y>60){newPage();tableHeader()}
   for(let offset=0;offset<rows;){
    const count=Math.min(rows-offset,Math.floor((bottom-y-padding)/step))
    if(count<1){newPage();tableHeader();continue}
    const h=count*step+padding
    doc.setDrawColor(border)
    let x=margin
    for(const [i,cell] of wrapped.entries()){
     const w=cols[i].w
     if(index%2)doc.setFillColor('#f8fafc')
     doc.rect(x,y,w,h,index%2?'FD':'S')
     cell.slice(offset,offset+count).forEach((value,j)=>text(value,i<3?x+2:x+w-2,y+5+j*step,w-4,8,false,i<3?'left':'right'))
     x+=w
    }
    y+=h;offset+=count
    if(offset<rows){newPage();tableHeader()}
   }
  }
  if(y+4<=bottom){doc.rect(margin,y,width,4);y+=4}
 }
 const before=invoice.lines.reduce((sum,line)=>sum+Math.round(line.price*line.quantity),0)
 const after=invoice.lines.reduce((sum,line)=>sum+(letter==='A'?line.net:line.total),0)
 const summary:[string,number][]=[['Subtotal',before],['Bonificaciones',before-after]]
 for(const [label,value] of invoice.totals){
  if(label==='Total IVA'||label==='Subtotal'||!value&&label!=='Neto gravado')continue
  summary.push([label,value])
 }
 for(const item of invoice.vatBreakdown){
  const label=invoice.vatBreakdown.length>1?item.label+' · Base '+amount(item.base)+' ARS':item.label
  summary.push([label,item.tax])
 }
 summary.push(['TOTAL',invoice.total])
 const words=wrap(pesoAmountInWords(invoice.total),92,8)
 const wordHeight=words.length*4+12
 const rows=summary.map(([label,value])=>{
  const last=label==='TOTAL'
  const lines=wrap(label,47,8,true)
  const size=last?10:8
  const money=wrap(currency(value),34,size,true)
  return {lines,money,size,last,height:Math.max(lines.length,money.length)*4+3}
 })
 const summaryHeight=Math.max(wordHeight,rows.reduce((sum,row)=>sum+row.height,0))
 ensure(summaryHeight+15+(fiscal?62+(letter==='B'?21:0):0));y+=6
 const wordEnd=y+wordHeight
 box('Importe en letras',words,10,98,wordHeight)
 for(const row of rows){
  doc.setFillColor(row.last?fill:tint);doc.setDrawColor(border);doc.rect(112,y,88,row.height,'FD')
  doc.setTextColor(row.last?onFill:ink)
  row.lines.forEach((value,i)=>text(value,115,y+5+i*4,47,8,true))
  row.money.forEach((value,i)=>text(value,197,y+5+i*4,34,row.size,true,'right'))
  y+=row.height
 }
 doc.setTextColor(ink);y=Math.max(y,wordEnd)+7
 if(!showVat)paragraph('IVA: Sin cargo')
 if(fiscal){
  const {request,record,model,example}=fiscal,d=request.detail
  const production=record.environment==='produccion',simulation=production&&record.simulated===true
  for(const t of request.tributes){if(y+15>258)newPage();y+=text(`${t.Desc}: ${amount(t.Importe)} ARS (base ${amount(t.BaseImp)}; ${numeric(t.Alic)} %)`,margin,y,width,8)+4}
  if(letter==='B'){
   if(y+30>258)newPage();y+=3
   y+=text('Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)',margin,y,width,9,true)+3
   text(`IVA Contenido: ${amount(d.ImpIVA)} ARS`,margin,y,width,9);y+=5
   y+=text(`Otros Impuestos Nacionales Indirectos: ${model.nationalIndirect===null?'No informado en la solicitud original':`${amount(model.nationalIndirect)} ARS`}`,margin,y,width,9)+3
  }
  for(const legend of model.legends){if(y+22>258)newPage();y+=text(legend,margin,y+3,width,8)+6}
  if(production&&record.messages.length){if(y+15>258)newPage();text('OBSERVACIONES DE LA AUTORIZACIÓN ARCA',margin,y,width,9,true);y+=6;for(const message of record.messages){const lines=wrap(message,width,8);for(const line of lines){if(y+6>258)newPage();text(line,margin,y,width,8);y+=4}y+=3}}
  ensure(62);y+=5
  const side=42;doc.setFillColor(255,255,255);doc.rect(margin,y,side,side,'F');doc.setFillColor(0,0,0)
  if(example){doc.setDrawColor(accent);doc.rect(margin,y,side,side);text('Espacio para QR',margin+5,y+22,side-10,8,true);text('CAE y vencimiento del comprobante',62,y+13,136,10,true)}
  else {
   const {default:QRCode}=await import('qrcode')
   const qr=QRCode.create(model.qrUrl,{errorCorrectionLevel:'M'}).modules,cell=side/(qr.size+8)
   for(let row=0;row<qr.size;row++)for(let col=0;col<qr.size;col++)if(qr.get(row,col))doc.rect(margin+(col+4)*cell,y+(row+4)*cell,cell,cell,'F')
   text(production?(simulation?'CAE simulado':'CAE'):'CAE de homologación',62,y+7,136,10,true);text(record.cae,62,y+14,136,12,true);text(`Vencimiento del CAE: ${record.expires}`,62,y+21,136,9);text(production?(simulation?'Código QR de simulación.\nNo corresponde a una emisión real.':'Código QR para consulta del comprobante.\nConservá los datos y observaciones de la autorización.'):'QR de prueba conforme al formato ARCA.\nNo acredita una autorización productiva.',62,y+29,136,9);y+=side+6
   text(production?(simulation?'Ejemplo sintético de producción simulada. No se contactó ARCA y este documento no tiene validez fiscal.':'Representación del comprobante electrónico original a partir de la solicitud y autorización conservadas. Revisá las observaciones de ARCA que correspondan al comprobante.'):'Documento de prueba generado a partir de la solicitud fiscal conservada. No usar como factura legal. Pendiente validación de datos registrales y leyendas aplicables antes de habilitar producción.',margin,y,width,8)
  }
 }
 if(internal){
  paragraph(internal.pending?'Pendiente de autorización ARCA.':'Copia interna sin CAE. Sin QR fiscal.')
  if(internal.note.associated)paragraph(`Comprobante asociado: ${internal.note.associated}`)
  if(internal.note.applications.length){
   if(y+11>268)newPage()
   doc.setTextColor(accent);text('APLICACIONES AL REGISTRAR',margin,y,width,9,true);doc.setTextColor(ink);y+=5
   for(const application of internal.note.applications)paragraph(application)
  }
  if(internal.payments.length){
   if(y+11>268)newPage()
   doc.setTextColor(accent);text('MEDIOS REGISTRADOS',margin,y,width,9,true);doc.setTextColor(ink);y+=5
   for(const payment of internal.payments)paragraph(payment)
  }
  if(internal.observations){
   if(y+11>268)newPage()
   doc.setTextColor(accent);text('OBSERVACIONES',margin,y,width,9,true);doc.setTextColor(ink);y+=5
   paragraph(internal.observations)
  }
 }
 for(let page=1;page<=doc.getNumberOfPages();page++){
  doc.setPage(page);doc.setDrawColor(border);doc.line(10,280,200,280);doc.setTextColor(ink)
  text('SICA',10,287,32,8,true)
  text('Gracias por su compra',105,287,100,8,false,'center')
  text(`Página ${page} de ${doc.getNumberOfPages()}`,200,287,42,8,false,'right')
 }
 return doc
}
export async function fiscalPdfFile(request:FiscalRequest,record:FiscalRecord,template?:InvoiceTemplate,fonts?:ReceiptFonts) {
 const {doc,model}=await buildFiscalPdf(request,record,template,false,fonts)
 const prefix=record.environment==='produccion'?(record.simulated?'SIMULACION-PRODUCCION':'COMPROBANTE'):'HOMOLOGACION'
 return {name:`${prefix}-${request.letter}-${model.number}.pdf`,blob:doc.output('blob')}
}

export async function invoiceExamplePdfFile(template:InvoiceTemplate) {
 const environment='produccion',issuer='30712345671',receiver='20123456786',point=1,type=1,number=1
 const request:FiscalRequest={
  environment,issuer,point,type,letter:'A',documentId:'ejemplo',
  detail:{Concepto:1,DocTipo:80,DocNro:receiver,CbteDesde:number,CbteHasta:number,CbteFch:'20261201',ImpTotal:2420000,ImpTotConc:0,ImpNeto:2000000,ImpOpEx:0,ImpTrib:0,ImpIVA:420000,MonId:'PES',MonCotiz:1,CondicionIVAReceptorId:1},
  iva:[{Id:5,BaseImp:2000000,Importe:420000}],tributes:[],associated:[],
  snapshot:{
   issuer:{name:'Comercio de ejemplo',cuit:issuer,iva:'Responsable Inscripto',address:'Domicilio de muestra',iibbRegistration:'Inscripción de ejemplo',activityStart:'2020-01-01'},
   receiver:{name:'Cliente de ejemplo',cuit:receiver,iva:'Responsable Inscripto',address:'Domicilio de muestra'},
   branchName:'Sucursal de muestra',lineSkus:['ART-001'],due:'2026-12-01',paymentMethod:'Transferencia',saleTerms:'Contado',
   lines:[{productId:'ejemplo',description:'Artículo de ejemplo',unit:'Unidad',quantity:2,price:1000000,tax:'21',discount:0}],
  },
 }
 const record:FiscalRecord={environment,simulated:true,state:'aprobado',point,type,number,cae:'12345678901234',expires:'2026-12-11',messages:[],updated:'2026-12-01'}
 const {doc}=await buildFiscalPdf(request,record,template,true)
 return {name:'Factura de ejemplo.pdf',blob:doc.output('blob')}
}
