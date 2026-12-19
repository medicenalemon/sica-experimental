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

export async function buildFiscalPdf(request:FiscalRequest,record:FiscalRecord,template?:InvoiceTemplate,example=false) {
 const model=fiscalPrintModel(request,record)
 const {issuer,receiver,saleTerms}=request.snapshot,d=request.detail
 const production=record.environment==='produccion',simulation=production&&record.simulated===true
 const banner=example?'EJEMPLO DE FACTURA - SIN VALIDEZ FISCAL':production?(simulation?'SIMULACIÓN DE PRODUCCIÓN - SIN VALIDEZ FISCAL':'ORIGINAL - COMPROBANTE ELECTRÓNICO'):'HOMOLOGACIÓN - SIN VALIDEZ FISCAL'
 const totals:InvoiceLayout['totals']=request.letter==='A'?[['Neto gravado',d.ImpNeto],['Exento',d.ImpOpEx],['No gravado',d.ImpTotConc],['Total IVA',d.ImpIVA],['Otros tributos',d.ImpTrib]]:request.letter==='B'?[['Subtotal (IVA incluido)',d.ImpTotal-d.ImpTrib],['IVA contenido',d.ImpIVA],['Otros tributos',d.ImpTrib]]:[['Subtotal',d.ImpNeto],['Otros tributos',d.ImpTrib]]
 const vatBreakdown=request.letter==='A'?request.iva.map(item=>{
  const rate=fiscalVatRate(item.Id)
  return {label:rate===undefined?`IVA cód. ${item.Id}`:`IVA ${percentage(rate)}`,base:item.BaseImp,tax:item.Importe}
 }):[]
 const doc=await renderInvoice({title:model.title,letter:request.letter,number:model.number,emission:model.emission,
  banner,code:record.type,
  issuer:`${issuer.name}\nCUIT: ${request.issuer} | ${issuer.iva}\nDomicilio: ${issuer.address||'No informado en la solicitud'}\nIngresos Brutos: ${issuer.iibbRegistration||'No informado en la solicitud original'}\nINICIO DE ACTIVIDADES: ${issuer.activityStart||'No informado en la solicitud original'}`,
  receiver:`${receiver.name}\nCUIT: ${d.DocNro} | ${receiver.iva}${receiver.iva==='Consumidor Final'?' | A CONSUMIDOR FINAL':''}\nDomicilio: ${receiver.address||'No informado en la solicitud'}`,
  saleTerms,lines:model.lines,totals,vatBreakdown,total:d.ImpTotal,fiscal:{request,record,model,example}},template)
 doc.setProperties({title:`${example?'EJEMPLO':production?(simulation?'SIMULACION-PRODUCCION':'ORIGINAL'):'HOMOLOGACION'} ${model.title} ${request.letter} ${model.number}`,subject:production&&!simulation&&!example?'Comprobante electrónico con CAE conservado':'Prueba sin validez fiscal',author:'SICA'})
 return {doc,model}
}

export async function buildInternalInvoicePdf(document:Document,context:CommercialPrintContext,template?:InvoiceTemplate,fonts?:ReceiptFonts,note={associated:'',applications:[] as string[]}) {
 const {company,party,lineSkus,invoiceDetails}=context
 const {letter,number,date,net,vat,perceptions,total}=document
 const issuer=[company.name,[company.cuit&&`CUIT: ${company.cuit}`,invoiceDetails?.companyIva].filter(Boolean).join(' | '),
  invoiceDetails?.companyAddress&&`Domicilio: ${invoiceDetails.companyAddress}`,invoiceDetails?.iibbRegistration&&`Ingresos Brutos: ${invoiceDetails.iibbRegistration}`,
  invoiceDetails?.activityStart&&`INICIO DE ACTIVIDADES: ${dateLabel(invoiceDetails.activityStart)}`].filter(Boolean).join('\n')
 const receiver=[party?.name||'Contraparte no disponible',[party?.cuit&&`CUIT: ${party.cuit}`,invoiceDetails?.partyIva].filter(Boolean).join(' | '),
  invoiceDetails?.partyAddress&&`Domicilio: ${invoiceDetails.partyAddress}`].filter(Boolean).join('\n')
 const pending=document.fiscalStatus==='pendiente'&&document.fiscal?.state!=='aprobado'&&!document.fiscalHistory?.some(record=>record.state==='aprobado')
 const lines=document.lines.map((line,index)=>({...line,
  description:[lineSkus[index],line.description].filter(Boolean).join(' / '),...lineTotals(line,letter)}))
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
  saleTerms:invoiceDetails?.saleTerms,lines,totals,vatBreakdown,total,
  internal:{pending,identityRecorded:!!document.taxIdentity,payments:document.payments.map(payment=>[payment.method,`${amount(payment.amount)} ARS`,payment.reference].filter(Boolean).join(' | ')),observations:document.observations,note}},template,fonts)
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
 lines: (Line & {total:number})[]
 totals: [string,number][]
 vatBreakdown: {label:string;base:number;tax:number}[]
 total: number
 fiscal?: {request:FiscalRequest;record:FiscalRecord;model:ReturnType<typeof fiscalPrintModel>;example:boolean}
 internal?: {pending:boolean;identityRecorded:boolean;payments:string[];observations:string;note:{associated:string;applications:string[]}}
}

async function renderInvoice(invoice:InvoiceLayout,template?:InvoiceTemplate,fonts?:ReceiptFonts) {
 const {title:documentTitle,letter,number,emission,banner,code,fiscal,internal}=invoice
 const showVat=letter==='A'||letter==='B'
 const homologationNote=fiscal?.record.environment==='homologacion'&&documentTitle!=='Factura'
 const {model:design,fill,accent,onFill,tint}=invoiceTemplateTheme(template)
 const modern=design==='moderno',compact=design==='compacto',ink='#0f172a'
 const white=fill==='#ffffff'
 const doc=internal?await createReceiptPdfDocument(fonts):new (await import('jspdf')).jsPDF({unit:'mm',format:'a4',compress:true})
 const width=186,margin=12
 let y=0
 function wrap(s:unknown,w:number,size:number,bold=false):string[]{
  if(internal)return receiptPdfLines(doc,s,w,size,bold)
  doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size)
  return doc.splitTextToSize(printable(s),w)
 }
 function text(s:unknown,x:number,top:number,w:number,size=9,bold=false){const lines=wrap(s,w,size,bold);doc.text(lines,x,top);return lines.length*size*0.39}
 function title(){
  doc.setFillColor(compact&&!white?tint:fill)
  if(compact)doc.rect(margin,4,width,12,'F');else doc.rect(0,0,210,17,'F')
  if(white){const ruleY=compact?16:17;doc.setDrawColor(accent);doc.line(margin,ruleY,margin+width,ruleY)}
  doc.setTextColor(compact?accent:onFill)
  text(banner,compact?margin+3:margin,11,width-6,homologationNote?12:10,true)
  doc.setTextColor(ink)
  if(!homologationNote){
   doc.setDrawColor(accent)
   if(modern){doc.setFillColor(tint);doc.rect(94,22,22,25,'FD')}else doc.rect(94,22,22,25)
   text(letter,100,39,14,22,true);text(documentTitle,margin,32,77,14,true)
   text(code===undefined?'Referencia interna':`Cód. ${String(code).padStart(3,'0')}`,126,28,72,10,true)
   const extraHeight=text(`Nº ${number}`,126,36,72,11,true)-11*0.39
   text(`Fecha: ${emission}`,126,43+extraHeight,72,10)
   y=57+extraHeight
  }else{
   y=25;text(`SICA - ${documentTitle} ${letter}`,margin,y,130,14,true)
   text(`Cód. ${String(code).padStart(3,'0')}`,166,y,32,10,true);y+=8
   y+=text(`Nº ${number} | Fecha: ${emission}`,margin,y,width,10)+5
  }
 }
 function newPage(){doc.addPage();title()}
 function section(label:string,content:string){
  const inset=modern?4:0,w=width-2*inset
  const h=5+wrap(content,w,9).length*9*0.39+(modern?7:compact?2:4)
  if(h>190)throw new Error('Los datos de cabecera superan el espacio del comprobante.')
  if(y+h>260)newPage()
  if(modern){doc.setFillColor(tint);doc.roundedRect(margin,y-4,width,h-1,2,2,'F')}
  doc.setTextColor(accent);text(label,margin+inset,y,w,9,true)
  doc.setTextColor(ink);text(content,margin+inset,y+5,w,9);y+=h
 }
 title()
 section('EMISOR',invoice.issuer)
 section('RECEPTOR',invoice.receiver)
 if(invoice.saleTerms)section('CONDICIÓN DE VENTA',invoice.saleTerms)
 if(fiscal){
  const {detail,associated}=fiscal.request
  if(detail.FchServDesde)section('PRESTACIÓN',`${detail.FchServDesde} a ${detail.FchServHasta} | Vencimiento del pago: ${detail.FchVtoPago}`)
  for(const a of associated)section('COMPROBANTE ASOCIADO',`Tipo ${a.Tipo} | Punto ${String(a.PtoVta).padStart(5,'0')} | Nº ${String(a.Nro).padStart(8,'0')} | CUIT ${a.Cuit}`)
 }
 const cols=[{title:internal?'SKU / descripción / unidad':'Descripción / unidad',w:showVat?70:88},
  {title:'Cant.',w:19},{title:letter==='B'?'P. bruto':letter==='A'?'P. neto':'Precio',w:27},{title:'Desc. %',w:19},
  ...(showVat?[{title:'IVA',w:18}]:[]),{title:'Total ARS',w:33}]
 function tableHeader(){
  const height=compact?7:9
  doc.setFillColor(modern||white?fill:tint);doc.rect(margin,y-4,width,height,'F')
  if(white){doc.setDrawColor(accent);doc.line(margin,y+height-4,margin+width,y+height-4)}
  doc.setTextColor(modern?onFill:ink)
  let x=margin;cols.forEach(c=>{text(c.title,x+1,y,c.w-2,8,true);x+=c.w})
  doc.setTextColor(ink);y+=height
 }
 if(invoice.lines.length){
  if(y+20>258)newPage();tableHeader()
  for(const l of invoice.lines){
   const cells=[[l.description,l.unit].filter(Boolean).join(' / '),numeric(l.quantity),amount(l.price),numeric(l.discount),
    ...(showVat?[['Exento','No gravado'].includes(l.tax)?l.tax:percentage(l.tax)]:[]),amount(l.total)]
   const wrapped=cells.map((s,i)=>wrap(s,cols[i].w-3,8)),rows=Math.max(...wrapped.map(lines=>lines.length)),spacing=compact?3.5:5
   const height=rows*3.5+spacing
   if(!internal&&height>200)throw new Error('Una descripción es demasiado extensa para el PDF.')
   if(y+height>258){newPage();tableHeader()}
   for(let offset=0;offset<rows;){
    const count=Math.min(rows-offset,Math.floor((258-y-spacing)/3.5))
    let x=margin
    for(const [i,cell] of wrapped.entries()){
     const segment=cell.slice(offset,offset+count)
     if(segment.length)doc.text(segment,x+1,y)
     x+=cols[i].w
    }
    const blockHeight=count*3.5+spacing
    doc.setDrawColor(225,230,237);doc.line(margin,y+blockHeight-5,198,y+blockHeight-5);y+=blockHeight
    offset+=count
    if(offset<rows){newPage();tableHeader()}
   }
  }
 }
 const words=`Importe en letras: ${pesoAmountInWords(invoice.total)}.`
 const needed=(invoice.totals.length+invoice.vatBreakdown.length+Number(!showVat))*5+72+wrap(words,width,9).length*4+
  (fiscal?fiscal.request.tributes.length*9+(letter==='B'?27:0):0)
 if(y+needed>265)newPage();y+=4
 y+=text(words,margin,y,width,9)+4
 for(const [label,value] of invoice.totals){text(`${label}: ${amount(value)} ARS`,111,y,87,9);y+=5}
 if(!showVat){text('IVA: Sin cargo',111,y,87,9);y+=5}
 for(const {label,base,tax} of invoice.vatBreakdown){
  y+=text(`${label} · Base ${amount(base)} ARS · Impuesto ${amount(tax)} ARS`,111,y,87,8)+2
 }
 if(modern){doc.setFillColor(tint);doc.roundedRect(108,y-5,90,8,2,2,'F')}
 doc.setTextColor(accent);text(`TOTAL: ${amount(invoice.total)} ARS`,111,y,87,13,true);doc.setTextColor(ink);y+=9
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
  if(production&&record.messages.length){if(y+15>258)newPage();text('OBSERVACIONES DE LA AUTORIZACIÓN ARCA',margin,y,width,9,true);y+=6;for(const message of record.messages){const lines=doc.splitTextToSize(printable(message),width);for(const line of lines){if(y+6>258)newPage();text(line,margin,y,width,8);y+=4}y+=3}}
  if(y+62>266)newPage();y+=5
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
  const paragraph=(value:string)=>{
   for(const line of wrap(value,width,8)){
    if(y+5>268)newPage()
    text(line,margin,y,width,8);y+=4.5
   }
  }
  if(y+58>266)newPage();y+=5
  doc.setDrawColor(accent);doc.rect(margin,y,42,42)
  text('Sin QR fiscal',margin+5,y+22,32,8,true)
  text(internal.pending?'Pendiente de autorización ARCA.':'Copia interna sin CAE.',62,y+13,136,10,true)
  y+=49
  if(internal.identityRecorded)paragraph('Identidad impositiva conservada al registrar.')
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
 for(let page=1;page<=doc.getNumberOfPages();page++){doc.setPage(page);doc.setDrawColor(200,205,212);doc.line(margin,278,198,278);text(`SICA | ${banner} | Página ${page} de ${doc.getNumberOfPages()}`,margin,285,width,8)}
 return doc
}
export async function fiscalPdfFile(request:FiscalRequest,record:FiscalRecord,template?:InvoiceTemplate) {
 const {doc,model}=await buildFiscalPdf(request,record,template)
 const prefix=record.environment==='produccion'?(record.simulated?'SIMULACION-PRODUCCION':'COMPROBANTE'):'HOMOLOGACION'
 return {name:`${prefix}-${request.letter}-${model.number}.pdf`,blob:doc.output('blob')}
}

export async function invoiceExamplePdfFile(template:InvoiceTemplate) {
 const environment='produccion',issuer='30712345671',receiver='20123456786',point=1,type=6,number=1
 const request:FiscalRequest={
  environment,issuer,point,type,letter:'B',documentId:'ejemplo',
  detail:{Concepto:1,DocTipo:80,DocNro:receiver,CbteDesde:number,CbteHasta:number,CbteFch:'20261201',ImpTotal:2420000,ImpTotConc:0,ImpNeto:2000000,ImpOpEx:0,ImpTrib:0,ImpIVA:420000,MonId:'PES',MonCotiz:1,CondicionIVAReceptorId:5},
  iva:[{Id:5,BaseImp:2000000,Importe:420000}],tributes:[],associated:[],
  snapshot:{
   issuer:{name:'Comercio de ejemplo',cuit:issuer,iva:'Responsable Inscripto',address:'Domicilio de muestra',iibbRegistration:'Inscripción de ejemplo',activityStart:'2020-01-01'},
   receiver:{name:'Cliente de ejemplo',cuit:receiver,iva:'Consumidor Final',address:'Domicilio de muestra'},
   branchName:'Sucursal de muestra',saleTerms:'Contado',nationalIndirect:{amount:0,reference:'Ejemplo'},
   lines:[{productId:'ejemplo',description:'Artículo de ejemplo',unit:'Unidad',quantity:2,price:1210000,tax:'21',discount:0}],
  },
 }
 const record:FiscalRecord={environment,simulated:true,state:'aprobado',point,type,number,cae:'12345678901234',expires:'2026-12-11',messages:[],updated:'2026-12-01'}
 const {doc}=await buildFiscalPdf(request,record,template,true)
 return {name:'Factura de ejemplo.pdf',blob:doc.output('blob')}
}
