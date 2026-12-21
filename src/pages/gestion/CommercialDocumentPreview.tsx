import { useCallback, useState } from 'react'
import { PdfDownload, PdfPreview } from '@/components/gestion/PdfPreview'
import InvoiceSendActions from '@/components/gestion/InvoiceSendActions'
import { usePdfFile } from '@/components/gestion/usePdfFile'
import { Field, Modal } from '@/components/gestion/UI'
import { fiscalRecordLabel } from '@/domain/fiscal'
import type { RecycleDocumentPreview } from '@/domain/recycle-bin'
import type { Document, State } from '@/domain/types'
import { customerDocumentPath } from '@/domain/statement-delivery'
import { canAccess } from '@/domain/permissions'
import { useStore } from '@/state/context'
import ApprovedFiscalPdf from './ApprovedFiscalPdf'

export default function CommercialDocumentPreview({document,state,onClose,recycled}:{document:Document;state:State;onClose:()=>void;recycled?:RecycleDocumentPreview}) {
 const {session}=useStore()
 const receipt=document.kind==='cobro'||document.kind==='pago'
 const deliveryPath=customerDocumentPath(document)
 const canSend=!recycled&&Boolean(deliveryPath&&canAccess(session,deliveryPath))
 const records=(document.fiscalHistory??(document.fiscal?[document.fiscal]:[]))
  .filter(record=>record.state==='aprobado')
  .sort((a,b)=>Number(b.environment==='produccion')-Number(a.environment==='produccion'))
 const [version,setVersion]=useState<string>(navigator.onLine===false&&deliveryPath?'interno':records[0]?.environment??'interno')
 const approved=records.find(record=>record.environment===version)
 return <Modal title={`Vista previa · ${document.number}`} onClose={onClose}>
  {records.length>0&&<Field label="Versión del comprobante">
   <select value={version} onChange={event=>setVersion(event.target.value)}>
    {records.map(record=><option key={record.environment} value={record.environment}>{fiscalRecordLabel(record)}</option>)}
    <option value="interno">Copia interna</option>
   </select>
  </Field>}
  {recycled?.kind==='factura'&&recycled.legacy&&<p className="pdf-preview-message">Factura histórica. Los datos de catálogo que no se conservaron se consultan en el catálogo actual.</p>}
  {approved?<ApprovedFiscalPdf documentId={document.id} record={approved} invoice={canSend?document:undefined}/>:<InternalPdf document={document} state={state} receipt={receipt} recycled={recycled} canSend={canSend}/>}
 </Modal>
}

function InternalPdf({document,state,receipt,recycled,canSend}:{document:Document;state:State;receipt:boolean;recycled?:RecycleDocumentPreview;canSend:boolean}) {
 const [source]=useState(()=>state)
 const load=useCallback(async()=>{
  if(recycled?.kind==='unavailable')throw new Error(recycled.error)
  if(receipt){
   const {receiptPdfFile,receiptPdfFileFromModel}=await import('@/domain/receipt-pdf')
   if(recycled?.kind==='recibo')return receiptPdfFileFromModel(recycled.model)
   return receiptPdfFile(source,document.id)
  }
  const {commercialPdfFile}=await import('@/domain/commercial-pdf')
  return commercialPdfFile(source,document,undefined,recycled?.kind==='factura'?recycled.context:undefined)
 },[source,document,receipt,recycled])
 const result=usePdfFile(load)
 const file=result?.file
 return <>
  <PdfPreview file={file} error={result?.error} label={receipt?'Constancia interna':'Comprobante interno'}/>
  <div className="form-footer pdf-preview-actions">
   <PdfDownload file={file} localInvoice={!recycled&&document.side==='cliente'&&document.kind==='factura'?{id:document.id,version:'internal'}:undefined}/>
   {canSend&&<InvoiceSendActions document={document} version="internal" file={file}/>}
  </div>
 </>
}
