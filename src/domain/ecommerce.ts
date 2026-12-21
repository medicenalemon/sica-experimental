import type { Master, Product } from './types'

export const ecommercePlatforms = ['Mercado Libre', 'Tiendanube'] as const
export type Marketplace = typeof ecommercePlatforms[number]
export type SyncedListing = {id:string;name?:string;status?:string;sku?:string;url?:string;price?:number;stock?:number;error?:string}
export type MarketplaceSync = {configured:boolean;running:boolean;configurationIssues?:string[];last?:{at:string;imported:number;cancelled:number;orders:number;listings:SyncedListing[];issues:string[]}}

export function ecommercePlatform(value: unknown) {
 return value === 'Tienda Nube' ? 'Tiendanube' : value
}

export function httpsUrl(value: string) {
 try {
  const url = new URL(value)
  return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
 } catch {
  return ''
 }
}

export function duplicateListing(links: Master[], item: Master) {
 return links.some(link => link.id !== item.id && ecommercePlatform(link.platform) === ecommercePlatform(item.platform) &&
  String(link.externalId).trim().toLowerCase() === String(item.externalId).trim().toLowerCase() &&
  (!link.externalVariantId||!item.externalVariantId||String(link.externalVariantId).trim()===String(item.externalVariantId).trim()))
}

export function validateEcommerceLink(item: Master, links: Master[], products: Product[]) {
 if (!products.some(product => product.id === item.productId)) throw new Error('Seleccioná un SKU de SICA.')
 if (![...ecommercePlatforms, 'Otra'].some(platform => platform === ecommercePlatform(item.platform))) throw new Error('Seleccioná una plataforma válida.')
 if (typeof item.externalId !== 'string' || !item.externalId.trim()) throw new Error('Ingresá el identificador de la publicación.')
 if (item.externalVariantId && (typeof item.externalVariantId!=='string'||!/^\d{1,24}$/.test(item.externalVariantId.trim()))) throw new Error('El ID de variante externa debe ser numérico.')
 if (item.url && (typeof item.url !== 'string' || !httpsUrl(item.url))) throw new Error('Ingresá una URL HTTPS válida.')
 if (duplicateListing(links, item)) throw new Error('La publicación ya está vinculada en esta plataforma.')
}
