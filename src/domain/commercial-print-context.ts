import type { Document, State, TaxPerson } from './types'
import { customerDocumentPath } from './statement-delivery'

export interface CommercialPrintContext {
 company: TaxPerson
 party?: TaxPerson
 lineSkus: string[]
 invoiceDetails?: {
  companyAddress: string
  companyIva: string
  iibbRegistration: string
  activityStart: string
  partyAddress: string
  partyIva: string
  paymentMethod?: string
  saleTerms: string
 }
}

export function commercialPrintContext(state: State, document: Document): CommercialPrintContext {
 const company = document.taxIdentity?.company ?? state.settings
 const customer = state.parties.find(item => item.id === document.partyId)
 const party = document.taxIdentity?.counterparty ?? customer
 const branch = state.masters.branches.find(item => item.id === document.branchId)
 const skus = new Map(state.products.map(product => [product.id, product.sku]))
 return {
  company: {name:company.name, cuit:company.cuit},
  party: party && {name:party.name, cuit:party.cuit},
  lineSkus: document.lines.map(line => skus.get(line.productId) ?? ''),
  ...(customerDocumentPath(document) ? {invoiceDetails:{
   companyAddress:String(branch?.address || state.settings.address || ''),
   companyIva:state.settings.iva,
   iibbRegistration:state.settings.iibbRegistration || '',
   activityStart:String(branch?.activityStart || state.settings.activityStart || ''),
   partyAddress:customer?.address || '',
   partyIva:customer?.iva || '',
   paymentMethod:customer?.paymentMethod || '',
   saleTerms:customer?.paymentTerms || '',
  }} : {}),
 }
}
