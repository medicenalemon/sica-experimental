import { useCallback, useState } from 'react'
import { PdfDownload, PdfPreview } from '@/components/gestion/PdfPreview'
import { usePdfFile } from '@/components/gestion/usePdfFile'
import { Field, Modal } from '@/components/gestion/UI'
import { fiscalRecordLabel } from '@/domain/fiscal'
import type { Document, State } from '@/domain/types'
import ApprovedFiscalPdf from './ApprovedFiscalPdf'

export default function CommercialDocumentPreview({document,state,onClose}:{document:Document;state:State;onClose:()=>void}) {
 const receipt=document.kind==='cobro'||document.kind==='pago'
 const records=(document.fiscalHistory??(document.fiscal?[document.fiscal]:[]))
  .filter(record=>record.state==='aprobado')
  .sort((a,b)=>Number(b.environment==='produccion')-Number(a.environment==='produccion'))
 const [version,setVersion]=useState<string>(records[0]?.environment??'interno')
 const approved=records.find(record=>record.environment===version)
 return <Modal title={`Vista previa · ${document.number}`} onClose={onClose}>
  {records.length>0&&<Field label="Versión del comprobante">
   <select value={version} onChange={event=>setVersion(event.target.value)}>
    {records.map(record=><option key={record.environment} value={record.environment}>{fiscalRecordLabel(record)}</option>)}
    <option value="interno">Copia interna</option>
   </select>
  </Field>}
  {approved?<ApprovedFiscalPdf documentId={document.id} record={approved}/>:<InternalPdf document={document} state={state} receipt={receipt}/>}
 </Modal>
}

function InternalPdf({document,state,receipt}:{document:Document;state:State;receipt:boolean}) {
 const [source]=useState(()=>state)
 const load=useCallback(async()=>{
  if(receipt){
   const {receiptPdfFile}=await import('@/domain/receipt-pdf')
   return receiptPdfFile(source,document.id)
  }
  const {buildCommercialPdf}=await import('@/domain/commercial-pdf')
  const doc=await buildCommercialPdf(source,document)
  return {name:`SICA_INTERNO_${document.number}.pdf`,blob:doc.output('blob')}
 },[source,document,receipt])
 const result=usePdfFile(load)
 const file=result?.file
 return <>
  <PdfPreview file={file} error={result?.error} label={receipt?'Constancia interna':'Comprobante interno'}/>
  <div className="form-footer pdf-preview-actions">
   <PdfDownload file={file}/>
  </div>
 </>
}
