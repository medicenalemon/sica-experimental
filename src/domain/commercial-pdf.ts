import { dateLabel, money } from './constants'
import { commercialPrintContext } from './commercial-print-context'
import type { CommercialPrintContext } from './commercial-print-context'
import { lineTotals } from './engine'
import { buildInternalInvoicePdf } from './fiscal-pdf'
import { createReceiptPdfDocument, receiptPdfLines } from './receipt-pdf'
import type { ReceiptFonts } from './receipt-pdf'
import { supplierOriginal, supplierOriginalLabel } from './supplier-originals'
import type { Document, State } from './types'
import { customerDocumentPath, customerDocumentTitles } from './statement-delivery'

const numberFormat=new Intl.NumberFormat('es-AR',{maximumFractionDigits:6})

export async function commercialPdfFile(state:State,document:Document,fonts?:ReceiptFonts,context?:CommercialPrintContext) {
 const doc=await buildCommercialPdf(state,document,fonts,context)
 return {name:`SICA_INTERNO_${document.number.replace(/[^\w.-]/g,'_')}.pdf`,blob:doc.output('blob')}
}

export async function buildCommercialPdf(state:State,document:Document,fonts?:ReceiptFonts,context:CommercialPrintContext=commercialPrintContext(state,document)) {
 if(customerDocumentPath(document)){
  const reference=(id:string)=>state.documents.find(item=>item.id===id)??state.notePrintReferences?.[id]
  const source=reference(document.sourceId)
  const associated=source?`${source.number} · ${dateLabel(source.date)}`:''
  const applications=document.kind==='credito'?[...document.allocations.map(allocation=>{
   const charge=reference(allocation.documentId)
   return [charge?.number??'Documento no disponible',charge&&dateLabel(charge.date),money(allocation.amount)].filter(Boolean).join(' | ')
  }),`Importe sin aplicación al registrar: ${money(document.total-document.allocations.reduce((sum,item)=>sum+item.amount,0))}`]:[]
  return buildInternalInvoicePdf(document,context,state.settings.invoiceTemplate,fonts,{associated,applications})
 }
 const doc=await createReceiptPdfDocument(fonts)
 const margin=12,width=186,bottom=273
 const title=customerDocumentTitles[document.kind as keyof typeof customerDocumentTitles]??'Comprobante'
 const banner='COPIA INTERNA - SIN VALIDEZ FISCAL'
 const {company,party,lineSkus}=context
 const original=document.side==='proveedor'?supplierOriginal(state,document.id):undefined
 let y=0

 function text(value:string,x:number,baseline:number,size=9,bold=false,right=false){
  doc.setFont('SicaSans',bold?'bold':'normal')
  doc.setFontSize(size)
  doc.text(value,x,baseline,{align:right?'right':'left'})
 }
 function header(){
  doc.setTextColor('#18181b')
  doc.setDrawColor('#94a3b8')
  doc.setFillColor('#eef2f6')
  doc.rect(margin,12,width,26,'FD')
  text(`${title} ${document.letter}`,margin+3,21,14,true)
  text(banner,margin+3,29,8,true)
  text(document.number,margin+width-3,20,11,true,true)
  text(dateLabel(document.date),margin+width-3,28,9,false,true)
  y=46
 }
 function next(){doc.addPage();header()}
 function ensure(size:number){if(y+size>bottom)next()}
 function paragraph(value:string,size=9,bold=false){
  for(const line of receiptPdfLines(doc,value,width-2,size,bold)){
   ensure(5)
   text(line,margin,y,size,bold)
   y+=4.5
  }
  y+=1
 }
 function heading(label:string){
  ensure(17)
  doc.setFillColor('#eef2f6')
  doc.rect(margin,y-4,width,7,'F')
  text(label,margin+2,y+.5,9,true)
  y+=9
 }
 const columns=[
  {label:'SKU / descripción / unidad',width:75},{label:'Cant.',width:16,right:true},
  {label:'Precio',width:30,right:true},{label:'Desc. %',width:17,right:true},
  {label:'IVA',width:16,right:true},{label:'Importe',width:32,right:true},
 ]
 function tableHeader(){
  heading('DETALLE DE CONCEPTOS')
  let x=margin
  for(const col of columns){
   text(col.label,col.right?x+col.width-2:x+2,y,8,true,col.right)
   x+=col.width
  }
  y+=3
  doc.line(margin,y-1,margin+width,y-1)
 }
 function tableLine(cells:string[]) {
  const wrapped=cells.map((cell,i)=>receiptPdfLines(doc,cell,columns[i].width-4,8))
  const rows=Math.max(...wrapped.map(lines=>lines.length)),step=4
  let start=0
  while(start<rows){
   if(y+8>bottom){next();tableHeader()}
   const count=Math.min(rows-start,Math.floor((bottom-y-4)/step))
   let x=margin
   columns.forEach((col,i)=>{
    wrapped[i].slice(start,start+count).forEach((line,j)=>text(line,col.right?x+col.width-2:x+2,y+4+j*step,8,false,col.right))
    x+=col.width
   })
   y+=count*step+4
   doc.line(margin,y,margin+width,y)
   start+=count
  }
 }

 header()
 heading('EMPRESA')
 paragraph(company.name,10,true)
 if(company.cuit)paragraph(`CUIT: ${company.cuit}`)
 heading(document.side==='cliente'?'CLIENTE':'PROVEEDOR')
 paragraph(party?.name||'Contraparte no disponible',10,true)
 if(party?.cuit)paragraph(`CUIT: ${party.cuit}`)
 if(document.taxIdentity)paragraph('Identidad impositiva conservada al registrar.')
 if(document.supplierReference)paragraph(`Número original del proveedor: ${document.supplierReference}`,9,true)
 if(original){
  const {input}=original.preview
  paragraph(`Original del proveedor: ${supplierOriginalLabel(original)} | Fecha: ${dateLabel(input.date)}`,9,true)
  paragraph('Datos declarados sin constatación ARCA.')
 }else if(document.side==='proveedor'&&document.letter!=='X')paragraph('Original del proveedor pendiente de identificar.')
 if(document.fiscalStatus==='pendiente'&&document.side==='cliente'&&!document.fiscalHistory?.some(record=>record.state==='aprobado')&&document.fiscal?.state!=='aprobado')paragraph('Pendiente de autorización ARCA.')
 if(document.lines.length){
  ensure(25)
  tableHeader()
  for(const [index,line] of document.lines.entries()){
   const sku=lineSkus[index]
   tableLine([[sku,line.description,line.unit].filter(Boolean).join(' / '),numberFormat.format(line.quantity),money(line.price),numberFormat.format(line.discount),line.tax,money(lineTotals(line,document.letter).total)])
  }
  y+=8
 }
 if(document.payments.length){
  heading('MEDIOS REGISTRADOS')
  for(const payment of document.payments)paragraph([payment.method,money(payment.amount),payment.reference].filter(Boolean).join(' | '))
 }
 if(document.kind==='credito'){
  heading('APLICACIONES AL REGISTRAR')
  for(const allocation of document.allocations){
   const charge=state.documents.find(item=>item.id===allocation.documentId)
   paragraph([charge?.number??'Documento no disponible',charge&&dateLabel(charge.date),money(allocation.amount)].filter(Boolean).join(' | '))
  }
  paragraph(`Importe sin aplicación al registrar: ${money(document.total-document.allocations.reduce((sum,item)=>sum+item.amount,0))}`)
 }
 ensure(44)
 heading('TOTALES EN PESOS ARGENTINOS')
 paragraph(`Neto: ${money(document.net)} | IVA: ${money(document.vat)} | Percepciones: ${money(document.perceptions)}`)
 paragraph(`Total: ${money(document.total)}`,12,true)
 if(document.observations){
  heading('OBSERVACIONES')
  paragraph(document.observations)
 }
 for(let page=1;page<=doc.getNumberOfPages();page++){
  doc.setPage(page)
  doc.line(margin,281,margin+width,281)
  text(banner,margin,287,8,true)
  text(`Página ${page} de ${doc.getNumberOfPages()}`,margin+width,287,8,false,true)
 }
 doc.setProperties({title:`${title} ${document.number} - copia interna`,author:'SICA'})
 return doc
}
