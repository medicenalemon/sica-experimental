import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import type { PDFDocumentProxy, PDFWorker, RenderTask } from 'pdfjs-dist'

import type { PdfFile } from './usePdfFile'
import type { InvoiceDeliveryVersion } from '@/domain/statement-delivery'
import { useStore } from '@/state/context'
import { downloadBlob } from '@/domain/files'

// Reuse an initialized worker across previews, even after the app loses connectivity.
let viewer:Promise<{api:typeof import('pdfjs-dist');worker:PDFWorker}>|undefined
export function preparePdfPreview(){
 if(!viewer)viewer=Promise.all([
  import('pdfjs-dist/legacy/build/pdf.mjs'),
  import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
 ]).then(async ([api,url])=>{
  api.GlobalWorkerOptions.workerSrc=url.default
  const worker=new api.PDFWorker()
  await worker.promise
  return {api,worker}
 }).catch(error=>{viewer=undefined;throw error})
 return viewer
}

export function PdfPreview({file,error,label='Vista previa del PDF'}:{file?:PdfFile;error?:string;label?:string}) {
 if(error)return <p className="form-error" role="alert">{error}</p>
 if(!file)return <p role="status" className="pdf-preview-message">Preparando PDF…</p>
 return <PdfPages key={file.name} blob={file.blob} label={label}/>
}

export function PdfDownload({file,secondary=false,localInvoice,small=false}:{
 file?:PdfFile;secondary?:boolean;localInvoice?:{id:string;version:InvoiceDeliveryVersion};small?:boolean
}) {
 const [download,setDownload]=useState<{file:PdfFile;url:string}>()
 const {saveLocalInvoice,notify}=useStore()
 const [saving,setSaving]=useState(false)
 const [useBrowser,setUseBrowser]=useState(false)
 useEffect(()=>{
  if(!file)return
  const url=URL.createObjectURL(file.blob)
  setDownload({file,url})
  return ()=>URL.revokeObjectURL(url)
 },[file])
 const className=(secondary?'button secondary':'button')+(small?' small':'')
 if(!file||download?.file!==file)return <button type="button" className={className} disabled><Download size={16}/>Descargar PDF</button>
 if(localInvoice&&saveLocalInvoice&&!useBrowser&&navigator.onLine!==false){
  const {id,version}=localInvoice
  const save=async()=>{
   if(navigator.onLine===false){
    downloadBlob(file.name,file.blob)
    return
   }
   setSaving(true)
   try {
    const {filename}=await saveLocalInvoice(id,version)
    notify('PDF guardado en Descargas como '+filename+'.')
   } catch {
    setUseBrowser(true)
    notify('El guardado local no pudo confirmarse. Usá Descargar PDF para guardar desde el navegador.')
   } finally {setSaving(false)}
  }
  return <button type="button" className={className} disabled={saving} onClick={()=>void save()}>
   <Download size={16}/>{saving?'Guardando…':'Descargar PDF'}
  </button>
 }
 return <a className={className} href={download.url} download={file.name}><Download size={16}/>Descargar PDF</a>
}

function PdfPages({blob,label}:{blob:Blob;label:string}) {
 const [loaded,setLoaded]=useState<{blob:Blob;doc?:PDFDocumentProxy;error?:string}>()
 const [page,setPage]=useState(1)
 const current=loaded?.blob===blob?loaded:undefined
 useEffect(()=>{
  let active=true
  let task:ReturnType<typeof import('pdfjs-dist').getDocument>|undefined
  void (async()=>{
   const [{api,worker},bytes]=await Promise.all([preparePdfPreview(),blob.arrayBuffer()])
   if(!active)return
   task=api.getDocument({data:new Uint8Array(bytes),worker,useWasm:false,disableWorkerRendering:true})
   const doc=await task.promise
   if(active){setPage(1);setLoaded({blob,doc})}
  })().catch(()=>{if(active)setLoaded({blob,error:'No se pudo mostrar la vista previa del PDF.'})})
  return ()=>{active=false;if(task)void task.destroy().catch(()=>{})}
 },[blob])

 if(current?.error)return <p className="form-error" role="alert">{current.error}</p>
 if(!current?.doc)return <p role="status" className="pdf-preview-message">Cargando vista previa…</p>
 const doc=current.doc
 return <section className="pdf-preview" aria-label={label}>
  {doc.numPages>1&&<div className="pdf-preview-navigation">
   <button type="button" className="button secondary small" disabled={page<=1} aria-label="Página anterior" onClick={()=>setPage(page-1)}><ChevronLeft size={16}/></button>
   <span aria-live="polite">Página {page} de {doc.numPages}</span>
   <button type="button" className="button secondary small" disabled={page>=doc.numPages} aria-label="Página siguiente" onClick={()=>setPage(page+1)}><ChevronRight size={16}/></button>
  </div>}
  <PdfPage key={page} doc={doc} page={page}/>
 </section>
}

function PdfPage({doc,page}:{doc:PDFDocumentProxy;page:number}) {
 const canvas=useRef<HTMLCanvasElement>(null)
 const [ready,setReady]=useState(false)
 const [error,setError]=useState(false)
 const [accessibleText,setAccessibleText]=useState('')
 useEffect(()=>{
  let active=true
  let task:RenderTask|undefined
  void (async()=>{
   const pdfPage=await doc.getPage(page)
   const surface=canvas.current
   if(!active||!surface)return
   const viewport=pdfPage.getViewport({scale:Math.max(2,Math.min(window.devicePixelRatio,3))})
   surface.width=Math.ceil(viewport.width)
   surface.height=Math.ceil(viewport.height)
   task=pdfPage.render({canvas:surface,viewport})
   await task.promise
   if(active)setReady(true)
   const content=await pdfPage.getTextContent()
   if(active)setAccessibleText(content.items.map(item=>'str' in item?item.str:'').join(' '))
  })().catch(()=>{if(active)setError(true)})
  return ()=>{active=false;task?.cancel()}
 },[doc,page])
 return <div className="pdf-preview-page">
  {error&&<p className="form-error" role="alert">No se pudo mostrar esta página del PDF.</p>}
  {!ready&&!error&&<p role="status" className="pdf-preview-message">Cargando página…</p>}
  <canvas ref={canvas} aria-hidden="true" hidden={!ready}/>
  {accessibleText&&<p className="pdf-preview-text">{accessibleText}</p>}
 </div>
}
