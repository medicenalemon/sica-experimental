import { uid } from './constants'
import { archiveParty } from './engine'
import { canAccess, requireAdmin } from './permissions'
import type { Cheque, Session, Side, State } from './types'

export const recycleBinPath = '/herramientas/papelera'
export const recycleRetention = 7 * 24 * 60 * 60 * 1000

interface Removal {
 id: string
 userId: string
 deletedAt: number
 label: string
}

export type RecycleEntry = Removal & (
 { kind: Side; partyId: string } |
 { kind: 'cheque'; cheque: Cheque }
)

const partyPath = (side: Side) => side === 'cliente' ? '/clientes/alta' : '/proveedores/alta'

export function canRestoreRecycleEntry(entry: RecycleEntry, actor: Session | null) {
 if (!actor || entry.userId !== actor.userId) return false
 return entry.kind === 'cheque' ? actor.role === 'Administrador General' : canAccess(actor, partyPath(entry.kind))
}

export function recycleEntryExpiresAt(entry: RecycleEntry) {
 return entry.deletedAt + recycleRetention
}

export function activeRecycleEntries(state: State, actor: Session | null, now = Date.now()) {
 return (state.recycleBin ?? []).filter(entry => canRestoreRecycleEntry(entry, actor) && recycleEntryExpiresAt(entry) > now)
}

export function expiredRecycleEntriesForUser(state: State, actor: Session | null, now = Date.now()) {
 return Boolean(state.recycleBin?.some(entry => entry.userId === actor?.userId && recycleEntryExpiresAt(entry) <= now))
}

export function purgeExpiredRecycleEntries(state: State, now = Date.now()) {
 if (!state.recycleBin) return
 const active = state.recycleBin.filter(entry => recycleEntryExpiresAt(entry) > now)
 if (active.length) state.recycleBin = active
 else delete state.recycleBin
}

export function recycleParty(state: State, actor: Session, id: string, side: Side, now = Date.now()) {
 const label = archiveParty(state, id, side)
 ;(state.recycleBin ??= []).push({ id: uid(), userId: actor.userId, deletedAt: now, label, kind: side, partyId: id })
 return label
}

function chequeIsApplied(state: State, cheque: Cheque) {
 return Boolean(cheque.receiptId || cheque.paymentId || state.documents.some(document =>
  document.payments.some(payment => payment.chequeId === cheque.id)
 ))
}

export function recycleCheque(state: State, actor: Session, id: string, now = Date.now()) {
 requireAdmin(actor.role)
 const cheque = state.cheques.find(item => item.id === id)
 if (!cheque || chequeIsApplied(state, cheque)) throw new Error('Sólo se puede eliminar un cheque existente sin aplicación.')
 ;(state.recycleBin ??= []).push({
  id: uid(), userId: actor.userId, deletedAt: now, label: cheque.number, kind: 'cheque', cheque: structuredClone(cheque),
 })
 state.cheques = state.cheques.filter(item => item.id !== id)
 return cheque.number
}

export function restoreRecycleEntry(state: State, actor: Session, id: string, now = Date.now()) {
 const entry = state.recycleBin?.find(item => item.id === id)
 if (!entry || !canRestoreRecycleEntry(entry, actor) || recycleEntryExpiresAt(entry) <= now) {
  throw new Error('El elemento ya no está disponible para restaurar.')
 }
 if (entry.kind === 'cheque') {
  const cheque = entry.cheque
  if (state.cheques.some(item => item.id === cheque.id || (item.number === cheque.number && item.bank === cheque.bank))) {
   throw new Error('Ya existe un cheque con ese identificador o con el mismo número y banco.')
  }
  if (chequeIsApplied(state, cheque)) throw new Error('El cheque está vinculado a una operación.')
  state.cheques.push(structuredClone(cheque))
 } else {
  const party = state.parties.find(item => item.id === entry.partyId && item.side === entry.kind)
  if (!party?.archived) throw new Error('La contraparte ya no está dada de baja.')
  delete party.archived
 }
 state.recycleBin = state.recycleBin!.filter(item => item.id !== entry.id)
 return entry.label
}

export function validateRecycleBin(state: State) {
 const entries = state.recycleBin
 if (entries === undefined) return
 if (!Array.isArray(entries)) throw new Error('La papelera contiene datos inválidos.')
 const ids = new Set<string>()
 const records = new Set<string>()
 for (const entry of entries) {
  if (!entry || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id) ||
   typeof entry.userId !== 'string' || !entry.userId || typeof entry.label !== 'string' ||
   !Number.isSafeInteger(entry.deletedAt) || entry.deletedAt < 0 || entry.deletedAt + recycleRetention > 8.64e15) {
   throw new Error('La papelera contiene una eliminación inválida.')
  }
  ids.add(entry.id)
  let recordId: string
  if (entry.kind === 'cheque') {
   const cheque = entry.cheque
   if (!cheque || ![cheque.id, cheque.number, cheque.bank, cheque.holder, cheque.issued, cheque.due, cheque.branchId].every(value => typeof value === 'string' && value) ||
    !Number.isFinite(cheque.amount) || cheque.amount <= 0 || !['Propio', 'Terceros'].includes(cheque.type) ||
    !['En cartera', 'Depositado', 'Cobrado', 'Rechazado', 'Entregado'].includes(cheque.status) ||
    chequeIsApplied(state, cheque) || state.cheques.some(item => item.id === cheque.id)) {
    throw new Error('La papelera contiene un cheque inválido o aplicado.')
   }
   recordId = cheque.id
  } else {
   if (!['cliente', 'proveedor'].includes(entry.kind) ||
    !state.parties.some(party => party.id === entry.partyId && party.side === entry.kind && party.archived)) {
    throw new Error('La papelera contiene una contraparte que no está dada de baja.')
   }
   recordId = entry.partyId
  }
  const key = entry.kind + ':' + recordId
  if (records.has(key)) throw new Error('La papelera contiene un registro duplicado.')
  records.add(key)
 }
}
