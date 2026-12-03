import { dateLabel, money } from './constants'
import { payrollDraftLabel, payrollGroups } from './payroll-receipts'
import type { PayrollReceipt } from './payroll-receipts'
import { createReceiptPdfDocument, receiptPdfLines } from './receipt-pdf'
import type { ReceiptFonts } from './receipt-pdf'

export async function buildPayrollPdf(receipt:PayrollReceipt,fontBytes?:ReceiptFonts) {
 const doc=await createReceiptPdfDocument(fontBytes)
 const {employer,holder}=receipt.model
 const {period,totals}=receipt
 const margin=12,width=186,bottom=275,ink='#18181b',rule='#71717a',shade='#eeeeee'
 let y=0

 function wrap(value:string,cellWidth:number,size=9,bold=false) {
  return receiptPdfLines(doc,value,cellWidth-4,size,bold)
 }
 function draw(value:string|string[],x:number,baseline:number,size=9,bold=false,right=false) {
  doc.setFont('SicaSans',bold?'bold':'normal')
  doc.setFontSize(size)
  doc.text(value,x,baseline,{align:right?'right':'left'})
 }
 function header() {
  doc.setTextColor(ink)
  doc.setDrawColor(rule)
  doc.setLineWidth(.22)
  doc.rect(margin,12,width,19)
  draw('RECIBO DE HABERES',margin+3,19,14,true)
  draw(period.month,margin+width-3,19,10,true,true)
  draw(payrollDraftLabel,margin+3,26,8,true)
  y=31
 }
 function nextPage() {
  doc.addPage()
  header()
 }
 function reserve(height:number) {
  if(y+height>bottom)nextPage()
 }
 function bar(title:string) {
  reserve(16)
  doc.setFillColor(shade)
  doc.rect(margin,y,width,6,'FD')
  draw(title,margin+2,y+4.2,8,true)
  y+=6
 }
 type FieldCell={label:string;value:string;w:number}
 function fields(cells:FieldCell[]) {
  const wrapped=cells.map(cell=>wrap(cell.value||'-',cell.w))
  const height=Math.max(...wrapped.map(lines=>lines.length))*4.1+9
  reserve(height)
  let x=margin
  cells.forEach((cell,i)=>{
   doc.rect(x,y,cell.w,height)
   draw(cell.label,x+2,y+4,7,true)
   wrapped[i].forEach((line,j)=>draw(line,x+2,y+8.5+j*4.1))
   x+=cell.w
  })
  y+=height
 }
 type Column={label:string;w:number;numeric?:boolean}
 function detailTable(title:string,columns:Column[],rows:string[][],empty?:string) {
  const headerHeight=9
  function columnHead() {
   bar(title)
   doc.setFillColor(shade)
   doc.rect(margin,y,width,headerHeight,'F')
   let x=margin
   for(const col of columns){
    doc.rect(x,y,col.w,headerHeight)
    wrap(col.label,col.w,7,true).forEach((line,i)=>draw(line,x+2,y+3.6+3.1*i,7,true))
    x+=col.w
   }
   y+=headerHeight
  }
  if(!rows.length){
   bar(title)
   fields([{label:'Conceptos',value:empty??'Sin conceptos informados',w:width}])
   return
  }
  reserve(29)
  columnHead()
  for(const row of rows){
   const wrapped=row.map((value,i)=>wrap(value,columns[i].w,8))
   const height=Math.max(...wrapped.map(lines=>lines.length))*3.7+3
   if(y+height>bottom){
    nextPage()
    columnHead()
   }
   let x=margin
   columns.forEach((col,i)=>{
    doc.rect(x,y,col.w,height)
    wrapped[i].forEach((line,j)=>draw(line,col.numeric?x+col.w-2:x+2,y+4.4+j*3.7,8,false,col.numeric))
    x+=col.w
   })
   y+=height
  }
 }
 const shown=(amount:number|null)=>amount===null?'':money(amount)
 const active=(line:{amount:number|null;detail:string})=>line.amount!==null||!!line.detail
 const rate=(value:string)=>value?value+' %':''
 const labeledDate=(date:string)=>date?dateLabel(date):''

 header()
 bar('EMPLEADOR')
 fields([{label:'Razón social',value:employer.name,w:140},{label:'CUIT',value:employer.cuit,w:46}])
 fields([{label:'Domicilio',value:employer.address,w:width}])
 y+=3
 bar('TRABAJADOR')
 fields([{label:'Apellido y nombre',value:holder.name,w:101},{label:'CUIL',value:holder.cuil,w:47},{label:'Legajo',value:holder.employeeNumber??'',w:38}])
 fields([{label:'Categoría o tarea',value:holder.category,w:101},{label:'Fecha de ingreso',value:labeledDate(holder.joined),w:47},{label:'Antigüedad',value:holder.seniority,w:38}])
 y+=3
 fields([{label:'Período liquidado',value:period.month,w:38},{label:'Fecha prevista de pago',value:labeledDate(period.paymentDate),w:48},{label:'Lugar previsto de pago',value:period.paymentPlace,w:100}])
 if(period.depositPeriod||period.depositDate||period.depositPlace){
  fields([{label:'Período último depósito',value:period.depositPeriod,w:48},{label:'Fecha del depósito',value:labeledDate(period.depositDate),w:38},{label:'Entidad o lugar del depósito',value:period.depositPlace,w:100}])
 }
 y+=3

 detailTable('HABERES, APORTES Y DEDUCCIONES',[
  {label:'Concepto / detalle',w:62},{label:'Base',w:26,numeric:true},{label:'Tasa',w:14},
  {label:'Haberes\nremunerativos',w:28,numeric:true},{label:'Haberes no\nremunerativos',w:28,numeric:true},{label:'Deducciones',w:28,numeric:true},
 ],[
  ...totals.earnings.filter(active).map(line=>[[line.concept,line.detail].filter(Boolean).join('\n'),shown(line.calculationBase),rate(line.rate),line.remunerative?shown(line.amount):'',line.remunerative?'':shown(line.amount),'']),
  ...totals.deductions.filter(active).map(line=>[[line.concept,line.detail].filter(Boolean).join('\n'),shown(line.calculationBase),rate(line.rate),'','',shown(line.amount)]),
 ])
 reserve(60)
 fields([
  {label:'Total remunerativo',value:money(totals.remunerative),w:46.5},
  {label:'Total no remunerativo',value:money(totals.nonRemunerative),w:46.5},
  {label:'Total bruto',value:money(totals.gross),w:46.5},
  {label:'Total deducciones',value:money(totals.deducted),w:46.5},
 ])
 bar('NETO A COBRAR')
 fields([{label:'Son pesos',value:receipt.netWords,w:138},{label:'Neto a cobrar (ARS)',value:money(totals.net),w:48}])
 y+=4

 detailTable('CONTRIBUCIONES PATRONALES A CARGO DEL EMPLEADOR',[
  {label:'Rubro / concepto',w:98},{label:'Base',w:33,numeric:true},{label:'Tasa',w:20},{label:'Importe',w:35,numeric:true},
 ],totals.contributions.filter(active).map(line=>{
  const group=payrollGroups[line.group]
  return [[line.concept,line.detail,group===line.concept?'':group].filter(Boolean).join('\n'),shown(line.calculationBase),rate(line.rate),shown(line.amount)]
 }), 'Sin contribuciones informadas')
 fields([{label:'Total contribuciones patronales',value:money(totals.contributed),w:93},{label:'Costo laboral del borrador',value:money(totals.laborCost),w:93}])
 reserve(24)
 const signatureWidth=64
 for(const [index,label] of ['Firma y aclaración del empleador','Firma y aclaración del trabajador'].entries()){
  const x=margin+8+index*(width-16-signatureWidth)
  doc.line(x,y+14,x+signatureWidth,y+14)
  draw(label,x,y+19,8)
 }

 for(let page=1;page<=doc.getNumberOfPages();page++){
  doc.setPage(page)
  doc.line(margin,281,margin+width,281)
  draw(`Página ${page} de ${doc.getNumberOfPages()}`,margin+width,287,8,false,true)
 }
 doc.setProperties({title:`Borrador de recibo de haberes - ${period.month}`,author:'SICA'})
 return doc
}

export async function payrollPdfFile(receipt:PayrollReceipt) {
 const doc=await buildPayrollPdf(receipt)
 const holder=receipt.model.holder.name.replace(/[\\/:*?"<>|]+/g,' ').slice(0,80)
 return {name:`Borrador de recibo - ${holder} - ${receipt.period.month}.pdf`,blob:doc.output('blob')}
}
