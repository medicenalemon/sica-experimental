import type {Document, Line, Product, State} from './types'
import {remainingLines, salesOrderDeliveries} from './engine'

const quantity = new Intl.NumberFormat('es-AR',{maximumFractionDigits:6})
export function unitSummary(lines:Line[]) {
 const groups=new Map<string,number>()
 for(const line of lines)groups.set(line.unit,(groups.get(line.unit)??0)+line.quantity)
 return [...groups].map(([unit,count])=>[quantity.format(count),unit].filter(Boolean).join(' ')).join(' · ')
}

export function deliveryProgress(state:State,order:Document){
 const delivered=new Map<string,number>()
 for(const remito of salesOrderDeliveries(state,order))for(const line of remito.lines){
  delivered.set(line.productId,(delivered.get(line.productId)??0)+line.quantity)
 }
 const pending=new Map(remainingLines(state,order).map(line=>[line.productId,line.quantity]))
 return order.lines.map(line=>({...line,delivered:Number((delivered.get(line.productId)??0).toFixed(6)),pending:pending.get(line.productId)??0}))
}

export function deliverySelection(pending:Line[],quantities:Record<string,number>){
 return pending.flatMap(line=>{
  const amount=quantities[line.productId]??0
  if(!Number.isFinite(amount)||amount<0||amount>line.quantity)throw new Error('La cantidad a remitir debe estar entre cero y el saldo pendiente.')
  return amount>0?[{...line,quantity:amount}]:[]
 })
}

export function productFamily(state:State,selected:Product) {
 const products=new Map(state.products.map(product=>[product.id,product]))
 const root=(item:Product)=>{
  const visited=new Set<string>()
  while(item.parent&&products.has(item.parent)&&!visited.has(item.id)){
   visited.add(item.id)
   item=products.get(item.parent)!
  }
  return item
 }
 const mother=root(selected)
 // Products entered with the three-part SKU editor may not have a separate parent row.
 const familyKey=(item:Product)=>String(item.skuMother||item.sku).trim().toLocaleUpperCase('es')
 const members=state.products.filter(item=>{
  const ancestor=root(item)
  return ancestor.id===mother.id||((ancestor.skuMother||mother.skuMother)&&familyKey(ancestor)===familyKey(mother))
 })
 const attributes=new Map<string,string[]>()
 for(const variant of state.masters.variants){
  const id=String(variant.productId)
  const text=[variant.attribute,variant.value].filter(Boolean).join(' · ')||String(variant.name||'')
  if(text)attributes.set(id,[...attributes.get(id)??[],text])
 }
 const hasVariants=members.length>1||attributes.has(selected.id)||/^(s[ií]|true)$/i.test(selected.variants)
 return {mother,hasVariants,members:members.map(product=>{
  const parent=products.get(product.parent)
  const tags=[...(parent?attributes.get(parent.id)??[]:[]),...attributes.get(product.id)??[]]
  return {product,label:tags.length?[...new Set(tags)].join(' / '):[product.skuChild,product.skuGrandchild].filter(Boolean).join(' / ')||product.name}
 })}
}
