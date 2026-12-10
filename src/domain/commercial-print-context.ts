import type { Document, State, TaxPerson } from './types'

export interface CommercialPrintContext {
 company: TaxPerson
 party?: TaxPerson
 lineSkus: string[]
}

export function commercialPrintContext(state: State, document: Document): CommercialPrintContext {
 const company = document.taxIdentity?.company ?? state.settings
 const party = document.taxIdentity?.counterparty ?? state.parties.find(item => item.id === document.partyId)
 const skus = new Map(state.products.map(product => [product.id, product.sku]))
 return {
  company: {name:company.name, cuit:company.cuit},
  party: party && {name:party.name, cuit:party.cuit},
  lineSkus: document.lines.map(line => skus.get(line.productId) ?? ''),
 }
}
