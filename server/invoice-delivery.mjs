import {commercialPdfFile} from '../.server/domain/commercial-pdf.js'
import {fiscalPdfFile} from '../.server/domain/fiscal-pdf.js'
import {invoiceDeliveryMessage} from '../.server/domain/statement-delivery.js'
import {fingerprint} from './fiscal-store.mjs'
import {loadInvoiceFonts} from './invoice-fonts.mjs'
import {ApiError} from './api-error.mjs'

export async function invoiceAttachment(repository,state,document,version){
 let pdf,number=document.number
 if(version==='fiscal'){
  const row=await repository.fiscal.get(document.id,'produccion')
  const record=row&&repository.fiscal.record(row)
  if(!record||record.state!=='aprobado'||record.simulated||fingerprint(document)!==row.signature){
   throw new ApiError(409,'El PDF fiscal requiere una autorización válida de ARCA en producción.')
  }
  const request={...JSON.parse(row.request),environment:record.environment}
  pdf=await fiscalPdfFile(request,record,state.settings.invoiceTemplate,await loadInvoiceFonts())
  number=`${String(record.point).padStart(5,'0')}-${String(record.number).padStart(8,'0')}`
 }else{
  pdf=await commercialPdfFile(state,document,await loadInvoiceFonts())
 }
 return {filename:pdf.name,bytes:new Uint8Array(await pdf.blob.arrayBuffer()),mime:'application/pdf',...invoiceDeliveryMessage(number,state.settings.name,version,document.kind)}
}
