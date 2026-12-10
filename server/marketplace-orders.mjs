import {createDocument,remainingLines} from '../.server/domain/engine.js'
import {ecommercePlatform} from '../.server/domain/ecommerce.js'

const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Tucuman',year:'numeric',month:'2-digit',day:'2-digit'})
const identifier=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value)

export function registerMarketplaceOrders(state,platform,shop,orders) {
 const party=state.parties.find(item=>item.id===shop.customerId&&item.side==='cliente'&&!item.archived)
 if(!party)throw new Error('Elegí un cliente activo para los pedidos de esta tienda.')
 const links=state.masters.ecommerce.filter(link=>ecommercePlatform(link.platform)===platform)
 const externalKey=({id,variant})=>(platform==='Mercado Libre'?id.toUpperCase():id)+':'+(variant||'')
 const byListing=new Map(links.map(link=>[externalKey({id:String(link.externalId).trim(),variant:String(link.externalVariantId||'').trim()}),link]))
 const products=new Map(state.products.map(item=>[item.id,item]))
 const known=new Map(state.documents.filter(document=>document.marketplaceOrder?.platform===platform&&document.marketplaceOrder.account===shop.account).map(document=>[document.marketplaceOrder.id,document]))
 const result={imported:0,cancelled:0,issues:[]}
 for(const order of orders){
  if(!identifier(order.id)){result.issues.push('Un pedido tiene un identificador inválido.');continue}
  const existing=known.get(order.id)
  if(order.status==='cancelled'){
   if(existing&&!existing.marketplaceOrder.cancelled){
    existing.marketplaceOrder.cancelled=true
    existing.observations+=' · Cancelado en la tienda'
    result.cancelled++
    if(state.documents.some(document=>document.sourceId===existing.id))result.issues.push('Pedido '+order.id+': cancelado en la tienda con remito asociado. Revisá la operación en SICA.')
   }
   continue
  }
  if(existing||order.status!=='paid')continue
  try {
   if(order.currency!=='ARS')throw new Error('El pedido debe estar expresado en ARS.')
   const lines=new Map()
   for(const item of order.items){
    const exact=byListing.get(externalKey(item))
    const link=exact??(item.sku?byListing.get(externalKey({id:item.id})):undefined)
    const product=link?products.get(link.productId):undefined
    if(!product||item.sku&&String(link.externalSku||product.sku).toLowerCase()!==item.sku.trim().toLowerCase())throw new Error('Revisá el vínculo de SKU para '+item.id+(item.variant?' / '+item.variant:'')+'.')
    if(!Number.isSafeInteger(item.quantity)||item.quantity<=0||!Number.isSafeInteger(item.cents)||item.cents<0)throw new Error('El precio o la cantidad externa no es válido.')
    const prior=lines.get(product.id)
    if(prior&&prior.price!==item.cents)throw new Error('El SKU '+product.sku+' aparece con distintos precios en el mismo pedido.')
    lines.set(product.id,{productId:product.id,description:product.name,unit:product.unit,quantity:(prior?.quantity??0)+item.quantity,price:item.cents,tax:product.tax,discount:0})
   }
   if(!lines.size)throw new Error('El pedido no contiene artículos.')
   const date=dateFormat.format(new Date(order.date))
   const document=createDocument(state,{kind:'pedido',side:'cliente',letter:state.settings.iva==='Responsable Inscripto'?'B':'C',date,due:date,branchId:shop.branchId,partyId:party.id,lines:[...lines.values()],payments:[],perceptions:0,sourceId:'',allocations:[],observations:'Pedido '+platform+' '+order.id,responsible:'Integración · '+platform,costCenter:'',depositId:'',official:false,valued:true,seller:party.seller,priceList:party.priceList},'Administración')
   document.marketplaceOrder={platform,account:shop.account,id:order.id}
   known.set(order.id,document)
   result.imported++
  }catch(error){result.issues.push('Pedido '+order.id+': '+error.message);result.incomplete=true}
 }
 return result
}

export function marketplaceAvailability(state,shop,products) {
 const open=new Map(),stock=new Map()
 for(const document of state.documents){
  if(document.kind!=='pedido'||document.branchId!==shop.branchId)continue
  for(const line of remainingLines(state,document))open.set(line.productId,(open.get(line.productId)??0)+line.quantity)
 }
 for(const move of state.stockMoves){
  if(move.depositId===shop.depositId)stock.set(move.productId,(stock.get(move.productId)??0)+move.quantity)
 }
 return new Map(products.map(product=>[product.id,Math.max(0,Math.floor((stock.get(product.id)??0)-(open.get(product.id)??0)))]))
}
