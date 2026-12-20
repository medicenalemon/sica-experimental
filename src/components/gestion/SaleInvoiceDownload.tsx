import {useEffect,useState} from 'react'
import {preparePdfPreview} from './PdfPreview'
import {Download} from 'lucide-react'
import {downloadBlob} from '@/domain/files'
import type {Document} from '@/domain/types'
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
 const {data,notify}=useStore()
 const [working,setWorking]=useState(false)
 async function download(){
  setWorking(true)
  try{
   const {commercialPdfFile}=await import('@/domain/commercial-pdf')
   const file=await commercialPdfFile(data,invoice)
   downloadBlob(file.name,file.blob)
  }catch(error){notify('Error al descargar la copia interna. '+(error instanceof Error?error.message:'Volvé a intentarlo.'))}
  finally{setWorking(false)}
 }
 return <button type="button" className="button secondary small" title="Descargar copia interna sin validez fiscal" disabled={working} onClick={download}>
  <Download size={14}/>{working?'Preparando…':'Descargar PDF'}
 </button>
}
