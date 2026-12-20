import type ExcelJS from 'exceljs'
import type {ImportError,InvalidCell} from './imports'
import {reportDate} from './constants'

export interface ReportIdentity { title:string; legend:string }

export function downloadBlob(name: string, data: Blob) {
  const url=URL.createObjectURL(data), a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),60000)
}
export async function buildXlsx(rows: Record<string,unknown>[], headers?: string[], identity?:ReportIdentity) {
  const { default: ExcelJS } = await import('exceljs')
  const book=new ExcelJS.Workbook(), sheet=book.addWorksheet('SICA')
  const keys=headers || Object.keys(rows[0] || {})
  sheet.columns=keys.map(k=>({
    header:k,key:k,width:k==='Motivo'?60:k==='Producto'||k==='Campo'?32:Math.min(45,Math.max(18,k.length+3)),
    ...(['Motivo','Producto','Campo'].includes(k)?{alignment:{wrapText:true,vertical:'middle' as const}}:{}),
    ...(!rows.length&&/^(?:SKU|SKU Madre|SKU Hijo|SKU Nieto)(?: \(O\))?$/.test(k)?{style:{numFmt:'@'}}:{}),
  }))
  rows.forEach(row=>{
    const line=sheet.addRow(Object.fromEntries(keys.map(key=>[key,typeof row[key]==='object'?JSON.stringify(row[key]):row[key]??''])))
    keys.forEach((key,index)=>{
      const formatted=reportDate(row[key],key)
      if(!formatted)return
      const cell=line.getCell(index+1)
      if(/^\d{4}-\d{2}-\d{2}$/.test(String(row[key]))){
        cell.value=new Date(`${row[key]}T00:00:00Z`)
        cell.numFmt='dd/mm/yyyy'
      }else cell.value=formatted
    })
  })
  sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}}
  sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF0F172A'}}
  sheet.views=[{state:'frozen',ySplit:1}]
  sheet.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,rows.length+1),column:Math.max(1,keys.length)}}
  if(identity){
    for(const [text,bold] of [[identity.title,true],[identity.legend,false]] as const){
      const footer=sheet.addRow([text])
      if(keys.length>1)sheet.mergeCells(footer.number,1,footer.number,keys.length)
      footer.getCell(1).font={bold,color:{argb:'FF334155'}}
      footer.getCell(1).alignment={wrapText:true,vertical:'middle'}
      footer.height=28
    }
  }
  const bytes=await book.xlsx.writeBuffer()
  return new Uint8Array(bytes)
}
export async function exportXlsx(title: string, rows: Record<string,unknown>[], headers?: string[], identity?:ReportIdentity) {
  downloadBlob(`${title}.xlsx`,new Blob([await buildXlsx(rows,headers,identity)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
}
export async function buildPdf(title: string, rows: Record<string,unknown>[], identity?:ReportIdentity) {
  const { jsPDF } = await import('jspdf')
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'})
  const keys=Object.keys(rows[0]||{}), width=277/Math.max(1,keys.length)
  let y=30
  function header() {
    doc.setFontSize(14)
    const titleLines=doc.splitTextToSize(identity?.title??`SICA · ${title}`,277) as string[]
    doc.text(titleLines,10,12)
    const titleEnd=12+(titleLines.length-1)*6
    doc.setFontSize(8)
    if(identity)doc.text(identity.legend,10,titleEnd+5)
    const subtitleY=identity?titleEnd+10:titleEnd+9
    doc.text('Reporte de gestión interna · ARS · Sin autorización fiscal',10,subtitleY)
    const headingY=subtitleY+4
    if(!keys.length){y=headingY+12;return}
    const headings=keys.map(k=>doc.splitTextToSize(k,width-3))
    const height=Math.max(1,...headings.map(h=>h.length))*4+5
    doc.setFillColor(15,23,42)
    doc.rect(10,headingY,277,height,'F')
    doc.setTextColor(255,255,255)
    headings.forEach((h,i)=>doc.text(h,12+i*width,headingY+5))
    doc.setTextColor(15,23,42)
    y=headingY+height+6
  }
  header()
  rows.forEach((row,index)=>{
    const cells=keys.map(k=>doc.splitTextToSize(reportDate(row[k],k)||String(row[k]??''),width-3))
    const height=Math.max(1,...cells.map(c=>c.length))*4+4
    if(y+height>195) {doc.addPage();header()}
    if(index%2===0) {doc.setFillColor(248,250,252);doc.rect(10,y-4,277,height,'F')}
    cells.forEach((cell,i)=>doc.text(cell,12+i*width,y));y+=height
  })
  if(!rows.length) doc.text('Sin movimientos para el filtro seleccionado.',10,y)
  return doc
}
export async function exportPdf(title: string, rows: Record<string,unknown>[], filename=title, identity?:ReportIdentity) {
  const doc=await buildPdf(title,rows,identity)
  downloadBlob(`${filename}.pdf`,doc.output('blob'))
}
export class XlsxError extends Error {
  issues:ImportError[]
  constructor(issues:ImportError[]){
    super(issues[0].message)
    this.issues=issues
  }
}
export async function readXlsx(file:File,{collectCellErrors=false}={}) {
  if(file.size>10*1024*1024)throw new Error('El archivo debe pesar menos de 10 MB.')
  const {default:ExcelJS}=await import('exceljs')
  const book=new ExcelJS.Workbook()
  try{await book.xlsx.load(await file.arrayBuffer())}
  catch{throw new Error('No se pudo leer el archivo. Verificá que sea un XLSX válido, sin daños ni contraseña.')}
  const sheet=book.worksheets[0]
  if(!sheet)throw new Error('El archivo no contiene hojas.')
  if(sheet.rowCount>5001)throw new XlsxError([{sheet:sheet.name,row:5002,field:'Archivo',message:'Importá hasta 5000 filas por archivo.'}])
  const issues:ImportError[]=[],invalidCells:InvalidCell[]=[]
  function value(cell:ExcelJS.Cell,field:string):string {
    const v=cell.value
    if(v===null||v===undefined)return ''
    if(v instanceof Date)return v.toISOString().slice(0,10)
    if(typeof v==='object'){
      if('formula' in v||'sharedFormula' in v||'error' in v){
        if(collectCellErrors&&Number(cell.row)>1){
          invalidCells.push({row:Number(cell.row),index:Number(cell.col)-1,kind:'error' in v?'error':'formula'})
          return ''
        }
        const message='error' in v?'La planilla contiene una celda con error.':'Las fórmulas no se importan. Pegá los valores antes de subir el archivo.'
        issues.push({sheet:sheet.name,row:Number(cell.row),column:cell.address.replace(/\d+$/,''),field,message})
        return ''
      }
      if('text' in v)return v.text
      if('richText' in v)return v.richText.map(t=>t.text).join('')
    }
    return String(v)
  }
  const headers:string[]=[]
  sheet.getRow(1).eachCell({includeEmpty:true},cell=>{
    const header=value(cell,'Encabezado').trim()
    if(!header||headers.includes(header))issues.push({
      sheet:sheet.name,row:1,column:cell.address.replace(/\d+$/,''),field:header||'Encabezado',
      message:'Las columnas deben tener nombres únicos y no vacíos.',
    })
    headers.push(header)
  })
  if(!headers.length)issues.push({sheet:sheet.name,row:1,field:'Encabezado',message:'Faltan los encabezados de la primera fila.'})
  if(issues.length)throw new XlsxError(issues)
  const rows:Record<string,string>[]=[]
  for(let r=2;r<=sheet.rowCount;r++) {
    const row=Object.fromEntries(headers.map((header,index)=>{
      const cell=sheet.getCell(r,index+1)
      if(/^(?:\(O\)\s*)?IVA(?:\s*\(O\))?$/i.test(header)&&typeof cell.value==='number'&&cell.numFmt?.includes('%')){
        return [header,String(Number((cell.value*100).toFixed(8)))]
      }
      return [header,value(cell,header).trim()]
    }))
    if(Object.values(row).some(Boolean)||invalidCells.at(-1)?.row===r)rows.push({...row,__row:String(r)})
  }
  if(issues.length)throw new XlsxError(issues)
  return {sheet:sheet.name,headers,rows,...(invalidCells.length?{invalidCells}:{})}
}
