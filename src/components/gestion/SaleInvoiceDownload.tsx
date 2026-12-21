import {useEffect,useState} from 'react'
import {PdfDownload,preparePdfPreview} from './PdfPreview'
import {Download} from 'lucide-react'
import {downloadBlob} from '@/domain/files'
import type {Document} from '@/domain/types'
import type {PdfFile} from './usePdfFile'
import {useStore} from '@/state/context'

// A loaded session must not need a first online PDF download to populate these assets.
export function useInvoiceAssets(enabled:boolean) {
 useEffect(()=>{
  if(!enabled)return
  const prepare=()=>{void Promise.all([
   import('@/domain/commercial-pdf'),
   preparePdfPreview(),
   import('@/domain/receipt-pdf').then(module=>module.preparePdfAssets()),
  ]).catch(()=>{/* Retry on reconnection. A manual download also retries the fonts. */})}
  prepare()
  window.addEventListener('online',prepare)
  return ()=>window.removeEventListener('online',prepare)
 },[enabled])
}

export function SaleInvoiceDownload({invoice}:{invoice:Document}){
 const {data,notify,saveLocalInvoice}=useStore()
 const [working,setWorking]=useState(false)
 const [prepared,setPrepared]=useState<{file:PdfFile;state:typeof data}>()
 const file=prepared?.state===data?prepared.file:undefined
 async function download(){
  setWorking(true)
  try{
   if(saveLocalInvoice&&navigator.onLine!==false){
    try {
     const {filename}=await saveLocalInvoice(invoice.id,'internal')
     notify('PDF guardado en Descargas como '+filename+'.')
     return
    } catch {
     notify('El guardado local no pudo confirmarse. La copia sigue disponible para descargar en el navegador.')
    }
   }
   const {commercialPdfFile}=await import('@/domain/commercial-pdf')
   const pdf=await commercialPdfFile(data,invoice)
   setPrepared({file:pdf,state:data})
   downloadBlob(pdf.name,pdf.blob)
  }catch(error){notify('Error al descargar la copia interna. '+(error instanceof Error?error.message:'Volvé a intentarlo.'))}
  finally{setWorking(false)}
 }
 return file?<PdfDownload file={file} secondary small/>:<button type="button" className="button secondary small" title="Descargar copia interna sin validez fiscal" disabled={working} onClick={download}>
  <Download size={14}/>{working?'Preparando…':'Descargar PDF'}
 </button>
}
