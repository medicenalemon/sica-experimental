import { documentSign } from './engine'
import { buildXlsx, downloadBlob } from './files'
import { money } from './constants'
import type { Party, Side, State } from './types'
import { contactDraftLinks } from './contact-drafts'

export function accountStatement(state: State, side: Side, partyId: string, branch: string, through = '') {
 const documents = state.documents.filter(doc => doc.side === side && (!partyId || doc.partyId === partyId) &&
  (branch === 'all' || branch === doc.branchId) && (!through || doc.date <= through) && documentSign(doc.kind) !== 0)
  .sort((a,b) => a.date.localeCompare(b.date))
 const references = new Map(state.documents.map(doc => [doc.id,doc.number]))
 let balance = 0
 const entries = documents.map(document => {
  const signed = document.total * documentSign(document.kind)
  balance += signed
  const applications = document.allocations.map(item => `${references.get(item.documentId) ?? item.documentId}: ${money(item.amount)}`)
  for(const entry of state.accountApplications ?? []) {
   const { preview } = entry
   if(through && preview.date > through)continue
   const amount = preview.credit.id === document.id ? preview.total : preview.lines.find(line => line.document.id === document.id)?.amount
   if(amount !== undefined)applications.push(`${entry.number} · ${preview.kind}: ${money(amount)}`)
  }
  return { document, charge:Math.max(0,signed), payment:Math.max(0,-signed), balance, applications:applications.join('; ') }
 })
 return { entries,balance }
}

export const accountStatementMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const accountStatementLegend = 'SICA Soluciones Integrales Contables Administrativas'

export function accountReportTitle(partyName:string){
 return `Cuenta Corriente (${partyName.trim()})`
}

export function accountReportFilename(title:string){
 return Array.from(title.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim()).slice(0,150).join('')
}

export function accountStatementFilename(partyName: string) {
 const name=partyName.normalize('NFC').trim().replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g,'_').replace(/^[._]+|[._]+$/g,'')
 return `Cuenta_Corriente_${Array.from(name || 'Sin_razón_social').slice(0,100).join('')}`
}

export async function buildAccountStatement(state: State, party: Party, branch = 'all') {
 const { entries,balance } = accountStatement(state,party.side,party.id,branch)
 const rows = entries.map(({document,charge,payment,balance,applications})=>({
  Cliente:party.name, Fecha:document.date, Sucursal:String(state.masters.branches.find(item=>item.id===document.branchId)?.name??document.branchId),
  Comprobante:document.number, Tipo:String(document.kind), Neto:document.net/100, IVA:document.vat/100,
  Cargo:charge/100, 'Cobro o crédito':payment/100, 'Saldo acumulado':balance/100, Aplicaciones:applications, Observaciones:document.observations,
 }))
 rows.push({Cliente:party.name,Fecha:'',Sucursal:'',Comprobante:'Saldo final',Tipo:'',Neto:0,IVA:0,Cargo:0,'Cobro o crédito':0,'Saldo acumulado':balance/100,Aplicaciones:'',Observaciones:''})
 return {filename:`${accountStatementFilename(party.name)}.xlsx`,bytes:await buildXlsx(rows,undefined,{
  title:accountReportTitle(party.name),legend:accountStatementLegend,
 })}
}

export async function downloadAccountStatement(state: State, party: Party, branch = 'all') {
 const {filename,bytes}=await buildAccountStatement(state,party,branch)
 downloadBlob(filename,new Blob([bytes],{type:accountStatementMime}))
}

export function statementMessage(party: Party, company: string) {
 const subject = `Estado de cuenta corriente · ${company}`
 const body = `Hola, ${party.name}. Te compartimos el estado actualizado de tu cuenta corriente. Saludos, ${company}.`
 return {subject,body}
}

export function statementContacts(party: Party, company: string) {
 const {subject,body}=statementMessage(party,company)
 return contactDraftLinks(party,subject,body)
}
