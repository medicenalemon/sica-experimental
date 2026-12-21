import { useCallback, useEffect, useRef, useState } from 'react'
import InvoiceSendActions from '@/components/gestion/InvoiceSendActions'
import { PdfDownload } from '@/components/gestion/PdfPreview'
import { usePdfFile } from '@/components/gestion/usePdfFile'
import { Panel } from '@/components/gestion/UI'
import { downloadBlob } from '@/domain/files'
import { customerDocumentTitles } from '@/domain/statement-delivery'
import type { StatementDeliveryResult } from '@/domain/statement-delivery'
import type { Document, State } from '@/domain/types'

export default function RegisteredInvoice({document,state,pdfTab,delivery}:{document:Document;state:State;pdfTab?:Window|null;delivery?:StatementDeliveryResult[]}) {
 const [source]=useState(()=>({document,state}))
 const delivered=useRef(false)
 const [openFailed,setOpenFailed]=useState(false)
 const load=useCallback(async()=>{
  const {commercialPdfFile}=await import('@/domain/commercial-pdf')
  return commercialPdfFile(source.state,source.document)
 },[source])
 const result=usePdfFile(load)
 const file=result?.file

 useEffect(()=>{
  if(result?.error){pdfTab?.close();return}
  if(!file||delivered.current)return
  delivered.current=true
  if(pdfTab===undefined){downloadBlob(file.name,file.blob);return}
  if(!pdfTab||pdfTab.closed){setOpenFailed(true);return}
  const url=URL.createObjectURL(file.blob)
  try {
   if(pdfTab.location.href!=='about:blank'){
    URL.revokeObjectURL(url)
    setOpenFailed(true)
    return
   }
   pdfTab.location.replace(url)
   const checkClosed=window.setInterval(()=>{
    if(!pdfTab.closed)return
    window.clearInterval(checkClosed)
    URL.revokeObjectURL(url)
   },5000)
  } catch {
   URL.revokeObjectURL(url)
   setOpenFailed(true)
  }
 },[file,pdfTab,result?.error])

 const title=customerDocumentTitles[document.kind as keyof typeof customerDocumentTitles]
 return <Panel title={`${title} registrada · ${document.number}`}>
  {result?.error?<p role="alert">No se pudo generar el PDF. {result.error}</p>:!file&&<p role="status">Preparando PDF…</p>}
  {openFailed&&<p role="status">No se abrió la pestaña. Usá Descargar PDF para guardar la factura.</p>}
  <div className="actions">
   <PdfDownload file={file} localInvoice={document.kind==='factura'?{id:document.id,version:'internal'}:undefined}/>
   <InvoiceSendActions document={document} version="internal" file={file} automaticResults={delivery}/>
  </div>
 </Panel>
}
