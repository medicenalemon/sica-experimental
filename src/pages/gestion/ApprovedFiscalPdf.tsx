import { useCallback, useMemo } from 'react'
import { PdfDownload, PdfPreview } from '@/components/gestion/PdfPreview'
import { usePdfFile } from '@/components/gestion/usePdfFile'
import type { FiscalRecord } from '@/domain/fiscal'
import { useStore } from '@/state/context'

export default function ApprovedFiscalPdf({documentId,record}:{documentId:string;record:FiscalRecord}) {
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
   <PdfDownload file={file} secondary/>
  </div>
 </>
}
