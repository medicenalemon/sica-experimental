import { partyBalance } from './engine'
import type {Document,State} from './types'

export const bulkAccountsPath='/reportes/cuentas-corrientes-masivas'
export type StatementChannel='email'|'whatsapp'
export type StatementDeliveryStatus=Record<StatementChannel,boolean>&{autoSendInvoices?:boolean}
export type StatementDeliveryResult={channel:StatementChannel;status:'accepted'|'failed'|'unavailable'|'uncertain';message?:string}
export type InvoiceDeliveryVersion='internal'|'fiscal'
export type StatementDeliveryInput={requestId:string;partyId:string;branch:string;channel:StatementChannel;source:{sellerId:string}|{documentId:string}|{invoiceId:string;version:InvoiceDeliveryVersion}}

export const customerDocumentTitles={factura:'Factura',credito:'Nota de crédito',debito:'Nota de débito'} as const

export function customerDocumentPath(document:Pick<Document,'side'|'kind'>) {
 if(document.side!=='cliente')return undefined
 if(document.kind==='factura')return '/clientes/ventas'
 if(document.kind==='credito'||document.kind==='debito')return '/clientes/notas'
}

export function invoiceDeliveryMessage(number:string,company:string,version:InvoiceDeliveryVersion,kind:Document['kind']='factura') {
 const title=customerDocumentTitles[kind as keyof typeof customerDocumentTitles]??'Comprobante'
 const subject=version==='fiscal'?`${title} ${number}`:kind==='factura'?`Copia interna ${number} · Sin validez fiscal`:`${title} ${number} · Copia interna sin validez fiscal`
 return {subject,body:`Hola. Adjuntamos el PDF de ${subject} de ${company}.`}
}

export function bulkAccountCustomers(state:State,branch:string) {
 const clients=state.parties.filter(party=>party.side==='cliente'&&!party.archived&&party.seller).map(party=>({
  party,balance:partyBalance(state,party.id,branch==='all'?undefined:branch),
 }))
 const debtorSellers=new Set(clients.filter(row=>row.balance>0).map(row=>row.party.seller))
 const sellers=state.parties.filter(party=>party.side==='proveedor'&&!party.archived&&debtorSellers.has(party.id)).sort((a,b)=>a.name.localeCompare(b.name,'es-AR'))
 return {clients,sellers}
}
