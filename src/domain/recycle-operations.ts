import { reserveDocumentNumber } from './document-numbering'
import { assertDate, assertStockCostDate } from './engine'
import { validateInvoiceStock } from './document-rules'
import { assertStockOutflow } from './stock-transfers'
import { assertTreasuryCredit, assertTreasuryWithdrawal, sumMoney } from './treasury-model'
import type { Cheque, Document, Entry, Master, State, StockMove, TreasuryMove } from './types'

export const recyclableOperationPaths = {
 'factura-venta': '/clientes/ventas',
 'factura-compra': '/proveedores/compras',
 cobro: '/clientes/cobros',
 pago: '/proveedores/pagos',
 transferencia: '/finanzas/cajas',
}
export type RecyclableOperation = keyof typeof recyclableOperationPaths

interface ChequeLink {
 id: string
 receiptId: string
 paymentId?: string
 status: Cheque['status']
}
interface ChequeChange { before: ChequeLink; after: ChequeLink }

export interface OperationSnapshot {
 originId: string
 documents: Document[]
 entries: Entry[]
 moves: TreasuryMove[]
 stockMoves?: StockMove[]
 stockPosition?: number
 commissions: Master[]
 chequeChanges: ChequeChange[]
}

export function recyclableDocumentKind(d: Document): Exclude<RecyclableOperation, 'transferencia'> | undefined {
 if (d.kind === 'factura') return d.side === 'cliente' ? 'factura-venta' : 'factura-compra'
 if (d.kind === 'cobro' || d.kind === 'pago') return d.kind
}

export function fiscalDocumentProtected(d: Document) {
 return d.side === 'cliente' && (d.official || [d.fiscal, ...(d.fiscalHistory ?? [])].some(record => record && record.state !== 'rechazado'))
}

function chequeLink(c: Cheque): ChequeLink {
 return { id: c.id, receiptId: c.receiptId, paymentId: c.paymentId || undefined, status: c.status }
}

function setChequeLink(cheque: Cheque, link: ChequeLink) {
 cheque.receiptId = link.receiptId
 cheque.status = link.status
 if (link.paymentId === undefined) delete cheque.paymentId
 else cheque.paymentId = link.paymentId
}

function collectChequeChanges(state: State, d: Document) {
 return d.payments.filter(payment => payment.method === 'Cheque').map(payment => {
  const c = state.cheques.find(cheque => cheque.id === payment.chequeId)
  if (!c || c.amount !== payment.amount || c.branchId !== d.branchId) throw new Error('No se encontró el cheque original del comprobante.')
  const after = chequeLink(c)
  if (d.kind === 'cobro') {
   if (c.receiptId !== d.id || c.paymentId || c.status !== 'En cartera') throw new Error('El cheque del cobro está endosado o ya tiene movimientos posteriores.')
   return { before: { ...after, receiptId: '' }, after }
  }
  if (c.paymentId !== d.id || c.status !== 'Entregado' ||
   (c.type === 'Propio' ? c.receiptId !== d.id : !state.documents.some(r => r.id === c.receiptId && r.kind === 'cobro' && r.payments.some(p => p.chequeId === c.id)))) {
   throw new Error('El cheque del pago ya tiene movimientos posteriores o perdió su vínculo original.')
  }
  return { before: { ...after, paymentId: undefined, receiptId: c.type === 'Propio' ? '' : c.receiptId, status: 'En cartera' as const }, after }
 })
}

function assertMovementsEditable(state: State, moves: TreasuryMove[]) {
 const ids = new Set(moves.map(m => m.id))
 if (moves.some(m => m.reconciled || m.bankStatementLineId) || state.bankStatements?.some(s =>
  s.lines.some(l => l.treasuryMoveIds.some(id => ids.has(id))) || s.events.some(e => e.groupId && e.moveIds.some(id => ids.has(id)))
 )) throw new Error('Hay movimientos conciliados o con un vínculo bancario conservado.')
 if (moves.some(m => m.cashClosingId || m.cashClosingLineId) || state.cashClosings?.some(c =>
  c.lines.some(line => moves.some(m => line.transferId === m.documentId || (line.fromId === m.treasuryId && m.date <= c.date)))
 ) || state.masters.cashClosures.some(c => moves.some(m => m.documentId === c.id || (m.treasuryId === c.fromId && m.date <= String(c.date))))) {
  throw new Error('La operación afecta un cierre de caja conservado.')
 }
}

function assertDatesEditable(state: State, operation: OperationSnapshot) {
 const dates = new Set([...operation.documents.map(d => d.date), ...operation.entries.map(e => e.date), ...operation.moves.map(m => m.date)])
 for (const date of dates) assertDate(state, date)
}

function assertTreasuryChanges(state: State, moves: TreasuryMove[], direction: 1 | -1) {
 const accounts = new Map<string, TreasuryMove[]>()
 for (const m of moves) accounts.set(m.treasuryId, [...(accounts.get(m.treasuryId) ?? []), m])
 for (const [id, rows] of accounts) {
  if (!state.masters.treasury.some(account => account.id === id && rows.every(row => row.branchId === account.branchId))) {
   throw new Error('La cuenta y la sucursal de tesorería deben seguir disponibles.')
  }
  const dates = new Set(rows.map(m => m.date))
  if (dates.size !== 1) throw new Error('Los movimientos de una operación deben compartir su fecha.')
  const date = rows[0].date, amount = sumMoney(rows.map(m => m.amount)) * direction
  if (amount < 0) assertTreasuryWithdrawal(state, id, date, -amount)
  else assertTreasuryCredit(state, id, date, amount)
 }
}

export function captureDocumentRemoval(state: State, document: Document): OperationSnapshot {
 if (fiscalDocumentProtected(document)) throw new Error('El comprobante tiene una solicitud ARCA protegida.')
 if (state.supplierOriginals?.some(record => record.preview.source.id === document.id)) {
  throw new Error('La factura tiene un original de proveedor identificado y conservado.')
 }
 const commissions = state.masters.commissions.filter(c => c.receiptId === document.id)
 const commissionDocuments = commissions.map(c => {
  const linked = state.documents.find(d => d.number === c.name && d.kind === 'debito' && d.side === 'proveedor' && d.partyId === c.sellerId)
  if (!linked) throw new Error('La comisión del cobro perdió su comprobante asociado.')
  return linked
 })
 const documents = [document, ...commissionDocuments]
 const ids = new Set(documents.map(d => d.id))
 if (state.documents.some(d => !ids.has(d.id) && (ids.has(d.sourceId) || d.allocations.some(a => ids.has(a.documentId)))) ||
  state.accountApplications?.some(r => ids.has(r.preview.credit.id) || r.preview.lines.some(line => ids.has(line.document.id)))) {
  throw new Error('Hay comprobantes o aplicaciones vinculados que impiden la baja.')
 }
 if (state.cardSettlements?.some(c => c.items.some(item => item.receiptId === document.id))) {
  throw new Error('El cobro ya está incluido en una liquidación de tarjetas.')
 }
 const stockMoves=state.stockMoves.filter(m=>ids.has(m.documentId))
 validateInvoiceStock(state,document,stockMoves)
 for(const move of stockMoves)assertStockCostDate(state,move.date)
 const entries = state.entries.filter(e => ids.has(e.documentId))
 if (documents.some(d => entries.filter(e => e.documentId === d.id).length !== 1)) {
  throw new Error('El comprobante tiene asientos posteriores o perdió su asiento de origen.')
 }
 return {
  originId: document.id, documents, commissions, chequeChanges: collectChequeChanges(state, document),
  entries,
  ...(stockMoves.length?{stockMoves,stockPosition:state.stockMoves.indexOf(stockMoves[0])}:{}),
  moves: state.treasuryMoves.filter(m => ids.has(m.documentId)),
 }
}

export function transferPair(moves: TreasuryMove[]) {
 if (moves.length !== 2) return
 const debit = moves.find(m => m.amount < 0), credit = moves.find(m => m.amount > 0)
 if (!debit || !credit || debit.amount !== -credit.amount || debit.treasuryId === credit.treasuryId ||
  debit.date !== credit.date || debit.branchId !== credit.branchId || debit.reason !== credit.reason || debit.documentId !== credit.documentId) return
 return { debit, credit }
}

export function captureTransferRemoval(state: State, id: string): OperationSnapshot {
 const moves = state.treasuryMoves.filter(m => m.documentId === id)
 const pair = transferPair(moves)
 const entries = state.entries.filter(e => e.documentId === id)
 if (!id || !pair || entries.length !== 1 || state.documents.some(d => d.id === id) ||
  state.cheques.some(c => c.id === id) || state.cardSettlements?.some(c => c.id === id) ||
  moves.some(m => m.cardDisputeRecordId)) throw new Error('Seleccioná una transferencia de caja existente con sus dos movimientos.')
 const journal = entries[0]
 const from = state.masters.treasury.find(a => a.id === pair.debit.treasuryId)
 const to = state.masters.treasury.find(a => a.id === pair.credit.treasuryId)
 if (!from || !to || journal.branchId !== pair.debit.branchId || journal.date !== pair.debit.date ||
  journal.concept !== pair.debit.reason || journal.lines.length !== 2 ||
  !journal.lines.some(l => l.accountId === from.accountId && l.credit === pair.credit.amount && l.debit === 0) ||
  !journal.lines.some(l => l.accountId === to.accountId && l.debit === pair.credit.amount && l.credit === 0)) {
  throw new Error('La transferencia no conserva su asiento de origen.')
 }
 return { originId: id, documents: [], entries, moves, commissions: [], chequeChanges: [] }
}

function checkChequeChanges(state: State, changes: ChequeChange[], direction: 'before' | 'after') {
 return changes.map(change => {
  const expected = change[direction]
  const live = state.cheques.find(c => c.id === expected.id)
  if (!live || live.receiptId !== expected.receiptId || (live.paymentId || undefined) !== expected.paymentId || live.status !== expected.status) {
   throw new Error('Cambió el vínculo de un cheque desde que se registró la operación.')
  }
  return live
 })
}

export function removeOperation(state: State, snapshot: OperationSnapshot) {
 assertDatesEditable(state, snapshot)
 assertMovementsEditable(state, snapshot.moves)
 assertTreasuryChanges(state, snapshot.moves, -1)
 const cheques = checkChequeChanges(state, snapshot.chequeChanges, 'after')
 const ids = new Set([snapshot.originId, ...snapshot.documents.map(d => d.id)])
 const commissions = new Set(snapshot.commissions.map(c => c.id))
 for (const document of snapshot.documents) if (recyclableDocumentKind(document)) reserveDocumentNumber(state, document)
 state.documents = state.documents.filter(d => !ids.has(d.id))
 state.entries = state.entries.filter(e => !ids.has(e.documentId))
 state.treasuryMoves = state.treasuryMoves.filter(m => !ids.has(m.documentId))
 if(snapshot.stockMoves?.length)state.stockMoves=state.stockMoves.filter(m=>!ids.has(m.documentId))
 state.masters.commissions = state.masters.commissions.filter(c => !commissions.has(c.id))
 cheques.forEach((c, index) => setChequeLink(c, snapshot.chequeChanges[index].before))
}

export function restoreOperation(state: State, snapshot: OperationSnapshot) {
 assertDatesEditable(state, snapshot)
 assertMovementsEditable(state, snapshot.moves)
 assertTreasuryChanges(state, snapshot.moves, 1)
 const cheques = checkChequeChanges(state, snapshot.chequeChanges, 'before')
 const documents = snapshot.documents
 const ids = new Set([snapshot.originId, ...documents.map(d => d.id)])
 if (state.documents.some(active => ids.has(active.id) || documents.some(d => (d.number === active.number && d.branchId === active.branchId) ||
   (d.kind === 'factura' && active.kind === 'factura' && d.sourceId && d.sourceId === active.sourceId))) ||
  state.entries.some(e => ids.has(e.documentId) || snapshot.entries.some(saved => saved.id === e.id)) ||
  state.treasuryMoves.some(m => ids.has(m.documentId) || snapshot.moves.some(saved => saved.id === m.id)) ||
  state.stockMoves.some(m => ids.has(m.documentId) || snapshot.stockMoves?.some(saved => saved.id === m.id)) ||
  state.masters.commissions.some(c => snapshot.commissions.some(saved => saved.id === c.id))) {
  throw new Error('La referencia o el origen de la operación ya están en uso.')
 }
 for (const d of documents) {
  if (!state.parties.some(p => p.id === d.partyId && p.side === d.side && !p.archived)) {
   throw new Error('La contraparte está dada de baja o ya no está disponible.')
  }
  for (const p of d.payments) {
   if (p.chequeId) {
    const c = cheques.find(cheque => cheque.id === p.chequeId)
    if (!c || c.amount !== p.amount || c.branchId !== d.branchId) throw new Error('El cheque ya no conserva el importe o la sucursal del comprobante.')
   }
  }
 }
 const stockMoves=snapshot.stockMoves??[]
 if(documents[0])validateInvoiceStock(state,documents[0],stockMoves)
 for(const move of stockMoves){
  assertStockCostDate(state,move.date)
  const product=state.products.find(p=>p.id===move.productId&&p.kind==='Producto')
  if(!product||!state.masters.deposits.some(d=>d.id===move.depositId&&d.branchId===move.branchId&&d.active!==false))throw new Error('El producto o depósito de la factura ya no está disponible.')
  assertStockOutflow(state,product.id,move.depositId,move.date,-move.quantity,product.negative,product.sku)
 }
 if(stockMoves.length)state.stockMoves.splice(snapshot.stockPosition??state.stockMoves.length,0,...structuredClone(stockMoves))
 state.documents.push(...structuredClone(documents))
 state.entries.push(...structuredClone(snapshot.entries))
 state.treasuryMoves.push(...structuredClone(snapshot.moves))
 state.masters.commissions.push(...structuredClone(snapshot.commissions))
 cheques.forEach((c, index) => setChequeLink(c, snapshot.chequeChanges[index].after))
}
