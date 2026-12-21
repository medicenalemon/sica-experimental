import {open,unlink} from 'node:fs/promises'
import {join,isAbsolute} from 'node:path'
import {ApiError} from './api-error.mjs'

export function isLocalBrowserRequest(req) {
 const loopback=['127.0.0.1','::1','::ffff:127.0.0.1']
 if(!loopback.includes(req.socket.remoteAddress))return false
 try {
  const origin=new URL(req.headers.origin||'')
  return ['http:','https:'].includes(origin.protocol)&&['127.0.0.1','localhost','[::1]'].includes(origin.hostname)
 } catch {return false}
}

export async function saveLocalInvoice(directory,attachment) {
 if(!isAbsolute(directory))throw new ApiError(503,'La carpeta local de descargas debe tener una ruta absoluta.')
 const stem=attachment.filename.replace(/\.pdf$/i,'').replace(/[^\p{L}\p{N} ._-]/gu,'_').replace(/^[. ]+|[. ]+$/g,'').slice(0,120)||'Comprobante'
 for(let index=0;index<1000;index++){
  const filename=stem+(index?' ('+index+')':'')+'.pdf'
  const path=join(directory,filename)
  let file
  try {file=await open(path,'wx',0o600)}
  catch(error){
   if(error.code==='EEXIST')continue
   throw new ApiError(503,'SICA no tiene acceso a la carpeta local de descargas.')
  }
  try {
   await file.writeFile(attachment.bytes)
   await file.close()
   return {filename}
  } catch {
   await file.close().catch(()=>{})
   await unlink(path).catch(()=>{})
   throw new ApiError(503,'No se pudo guardar el comprobante en la carpeta local.')
  }
 }
 throw new ApiError(409,'Ya existen demasiadas copias con el mismo nombre en la carpeta de descargas.')
}
