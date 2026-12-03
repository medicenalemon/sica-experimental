import { useEffect, useState } from 'react'

export interface PdfFile {
 name:string
 blob:Blob
}

export function usePdfFile(load:(()=>Promise<PdfFile>)|undefined) {
 const [result,setResult]=useState<{load:()=>Promise<PdfFile>;file?:PdfFile;error?:string}>()
 useEffect(()=>{
  if(!load)return
  let active=true
  void load().then(file=>{if(active)setResult({load,file})}).catch(error=>{
   if(active)setResult({load,error:error instanceof Error?error.message:'No se pudo preparar el PDF.'})
  })
  return ()=>{active=false}
 },[load])
 return result?.load===load?result:undefined
}

