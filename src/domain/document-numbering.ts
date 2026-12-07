import type { Document, State } from './types'

const prefixes: Record<Document['kind'], string> = {
 factura: 'FC', credito: 'NC', debito: 'ND', cobro: 'RC', pago: 'OP',
 pedido: 'NP', remito: 'RM', 'orden-compra': 'OC', saldo: 'SI',
}
type Series = Pick<Document, 'branchId' | 'kind' | 'letter'>
const seriesKey = (d: Series) => JSON.stringify([d.branchId, d.kind, d.letter])

function lastSequence(state: State, series: Series) {
 const active = state.documents.filter(d => d.kind === series.kind && d.branchId === series.branchId && d.letter === series.letter)
 const pattern = new RegExp(`^INT-${prefixes[series.kind]}-${series.letter}-[0-9]+-([0-9]+)$`)
 return active.reduce((last, d) => Math.max(last, Number(pattern.exec(d.number)?.[1] ?? 0)),
  Math.max(active.length, state.retiredDocumentSequences?.[seriesKey(series)] ?? 0))
}

export function reserveDocumentNumber(state: State, document: Document) {
 ;(state.retiredDocumentSequences ??= {})[seriesKey(document)] = lastSequence(state, document)
}

export function nextDocumentNumber(state: State, series: Series, point: string | number | boolean) {
 const sequence = lastSequence(state, series) + 1
 if (!Number.isSafeInteger(sequence)) throw new Error('Se agotó la numeración interna de esta serie.')
 return `INT-${prefixes[series.kind]}-${series.letter}-${String(point).padStart(5, '0')}-${String(sequence).padStart(8, '0')}`
}
