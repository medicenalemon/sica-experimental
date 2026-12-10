import { partyBalance } from './engine'
import type {State} from './types'

export const bulkAccountsPath='/reportes/cuentas-corrientes-masivas'
export type StatementChannel='email'|'whatsapp'
export type StatementDeliveryStatus=Record<StatementChannel,boolean>
export type StatementDeliveryResult={channel:StatementChannel;status:'accepted'|'failed'|'unavailable'|'uncertain';message?:string}
export type StatementDeliveryInput={requestId:string;partyId:string;branch:string;channel:StatementChannel;source:{sellerId:string}|{documentId:string}}

export function bulkAccountCustomers(state:State,branch:string) {
 const clients=state.parties.filter(party=>party.side==='cliente'&&!party.archived&&party.seller).map(party=>({
  party,balance:partyBalance(state,party.id,branch==='all'?undefined:branch),
 }))
 const debtorSellers=new Set(clients.filter(row=>row.balance>0).map(row=>row.party.seller))
 const sellers=state.parties.filter(party=>party.side==='proveedor'&&!party.archived&&debtorSellers.has(party.id)).sort((a,b)=>a.name.localeCompare(b.name,'es-AR'))
 return {clients,sellers}
}
