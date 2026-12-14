import { useCallback, useEffect, useRef, useState } from 'react'
import InvoiceSendActions from '@/components/gestion/InvoiceSendActions'
import { PdfDownload } from '@/components/gestion/PdfPreview'
import { usePdfFile } from '@/components/gestion/usePdfFile'
import { Panel } from '@/components/gestion/UI'
import { downloadBlob } from '@/domain/files'
import { customerDocumentTitles } from '@/domain/statement-delivery'
import type { Document, State } from '@/domain/types'

export default function RegisteredInvoice({document,state}:{document:Document;state:State}) {
 const [source]=useState(()=>({document,state}))
 const downloaded=useRef(false)
 const load=useCallback(async()=>{
  const {commercialPdfFile}=await import('@/domain/commercial-pdf')
  return commercialPdfFile(source.state,source.document)
 },[source])
 const result=usePdfFile(load)
 const file=result?.file

 useEffect(()=>{
  if(!file||downloaded.current)return
  downloaded.current=true
  downloadBlob(file.name,file.blob)
 },[file])

 const title=customerDocumentTitles[document.kind as keyof typeof customerDocumentTitles]
 return <Panel title={`${title} registrada · ${document.number}`}>
  {result?.error?<p role="alert">No se pudo generar el PDF. {result.error}</p>:!file&&<p role="status">Preparando PDF…</p>}
  <div className="actions">
   <PdfDownload file={file}/>
   <InvoiceSendActions document={document} version="internal" file={file}/>
  </div>
 </Panel>
}
