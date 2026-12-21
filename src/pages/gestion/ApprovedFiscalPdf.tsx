import { useCallback, useMemo } from 'react'
import { PdfDownload, PdfPreview } from '@/components/gestion/PdfPreview'
import InvoiceSendActions from '@/components/gestion/InvoiceSendActions'
import { usePdfFile } from '@/components/gestion/usePdfFile'
import type { FiscalRecord } from '@/domain/fiscal'
import type { Document } from '@/domain/types'
import { useStore } from '@/state/context'

export default function ApprovedFiscalPdf({documentId,record,invoice}:{documentId:string;record:FiscalRecord;invoice?:Document}) {
 const {previewFiscal,data}=useStore()
 const {model,color}=data.settings.invoiceTemplate??{}
 const authorizationKey=JSON.stringify(record)
 const authorization=useMemo(()=>JSON.parse(authorizationKey) as FiscalRecord,[authorizationKey])
 const load=useCallback(async()=>{
  const {fiscalPdfFile}=await import('@/domain/fiscal-pdf')
  const request=await previewFiscal(documentId,authorization.options??{},authorization.environment)
  return fiscalPdfFile(request,authorization,model&&color?{model,color}:undefined)
 },[documentId,authorization,previewFiscal,model,color])
 const result=usePdfFile(load)
 const file=result?.file
 return <>
  <PdfPreview file={file} error={result?.error} label="Comprobante con CAE"/>
  <div className="form-footer pdf-preview-actions">
   <PdfDownload file={file} secondary localInvoice={invoice&&record.environment==='produccion'&&!record.simulated?{id:documentId,version:'fiscal'}:undefined}/>
   {invoice&&record.environment==='produccion'&&!record.simulated&&<InvoiceSendActions document={invoice} version="fiscal" file={file} reference={`${String(record.point).padStart(5,'0')}-${String(record.number).padStart(8,'0')}`}/>}
  </div>
 </>
}
