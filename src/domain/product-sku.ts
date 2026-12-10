import type {Product} from './types'

export const skuTypes=['Numérico','Alfabético','Alfanumérico','Madre-Hijo-Nieto'] as const
export type SkuType=typeof skuTypes[number]

export function isSkuType(value:unknown):value is SkuType {
 return skuTypes.some(type=>type===value)
}

export function composeSku(mother:string,child:string,grandchild:string) {
 const parts=[mother,child,grandchild].map(part=>part.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,'-').replace(/^-+|-+$/g,''))
 return parts.every(Boolean)?parts.join('-'):''
}

export function validateProductSku(product:Product,defaultType:string,previous?:Product) {
 const type=product.skuType
 if(type!==undefined&&!isSkuType(type))throw new Error('Elegí un tipo de SKU válido.')
 if(type===undefined&&previous?.sku===product.sku&&previous.skuType===undefined)return
 const effectiveType=type??defaultType
 if(effectiveType==='Numérico'&&!/^\d+$/.test(product.sku))throw new Error('El SKU debe ser numérico.')
 if(effectiveType==='Alfabético'&&!/^[A-Z]+$/i.test(product.sku))throw new Error('El SKU debe ser alfabético.')
 if(type==='Alfanumérico'&&!/^[A-Z0-9]+$/i.test(product.sku))throw new Error('El SKU alfanumérico admite letras y números.')
 if(type==='Madre-Hijo-Nieto'){
  const {skuMother,skuChild,skuGrandchild}=product
  if(typeof skuMother!=='string'||typeof skuChild!=='string'||typeof skuGrandchild!=='string'||composeSku(skuMother,skuChild,skuGrandchild)!==product.sku)throw new Error('Completá Madre, Hijo y Nieto para generar el SKU.')
 }
}
