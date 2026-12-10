import {Buffer} from 'node:buffer'
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes} from 'node:crypto'
import {httpsUrl} from '../.server/domain/ecommerce.js'

const meliBase='https://api.mercadolibre.com'
const nubeBase='https://api.tiendanube.com/2025-03/'
const priceCents=value=>value===null||value===undefined||value===''?NaN:Math.round(Number(value)*100)
const asText=value=>String(value??'')
const argentineListing=/^MLA\d{1,22}$/
const numericId=/^\d{1,24}$/

class MarketplaceError extends Error {
 constructor(status){super('La API de la tienda respondió HTTP '+status+'.');this.status=status}
}
async function fetchJson(request,url,options) {
 const response=await request(url,{...options,redirect:'error',signal:AbortSignal.any([options.signal,AbortSignal.timeout(10000)])})
 if(!response.ok)throw new MarketplaceError(response.status)
 const data=response.status===204?null:await response.json()
 return {data,headers:response.headers}
}

function mercadoAuth(shop,repository,records,request) {
 const credential=createHash('sha256').update([shop.clientId,shop.refreshToken].join('\n')).digest('hex').slice(0,24)
 const id='meli-oauth:'+shop.account+':'+credential
 const key=createHmac('sha256',repository.key).update(id).digest()
 function decrypt(stored){
  const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(stored.iv,'base64'))
  decipher.setAuthTag(Buffer.from(stored.tag,'base64'))
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(stored.data,'base64')),decipher.final()]).toString())
 }
 let cached
 async function token(signal,refresh=false){
  if(!shop.refreshToken)return shop.accessToken
  if(!cached){
   const stored=await records.get(id)
   if(stored)cached=decrypt(stored)
  }
  if(!refresh&&cached?.access&&cached.expires>Date.now()+60000)return cached.access
  const body=new URLSearchParams({grant_type:'refresh_token',client_id:shop.clientId,client_secret:shop.clientSecret,refresh_token:cached?.refresh||shop.refreshToken})
  const result=await fetchJson(request,meliBase+'/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,signal})
  const data=result.data
  if(!data?.access_token||!data.refresh_token||String(data.user_id)!==shop.account||!Number.isFinite(Number(data.expires_in)))throw new Error('OAuth de Mercado Libre no corresponde a la cuenta configurada.')
  cached={access:data.access_token,refresh:data.refresh_token,expires:Date.now()+Number(data.expires_in)*1000}
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
  const bytes=Buffer.concat([cipher.update(JSON.stringify(cached)),cipher.final()])
  await records.set(id,{iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:bytes.toString('base64')})
  return cached.access
 }
 return token
}

export function mercadoLibre(shop,repository,records,request,signal) {
 const token=mercadoAuth(shop,repository,records,request)
 async function api(path,{method='GET',body,headers={}}={},retry=true){
  const access=await token(signal,!retry)
  try{return await fetchJson(request,meliBase+path,{method,headers:{Authorization:'Bearer '+access,...(body?{'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined,signal})}
  catch(error){if(error.status===401&&shop.refreshToken&&retry)return api(path,{method,body,headers},false);throw error}
 }
 async function orders(from,to){
  const found=[]
  for(let offset=0;offset<1000;offset+=50){
   const params=new URLSearchParams({seller:shop.account,'order.date_last_updated.from':from,'order.date_last_updated.to':to,sort:'date_asc',limit:'50',offset:String(offset)})
   const {data}=await api('/orders/search?'+params)
   if(!Array.isArray(data?.results))throw new Error('Mercado Libre no devolvió un listado de pedidos válido.')
   for(const order of data.results){
    if(order.seller?.id!=null&&String(order.seller.id)!==shop.account)throw new Error('La consulta devolvió pedidos de otro vendedor.')
    found.push({id:asText(order.id),status:order.status,date:order.date_created,currency:order.currency_id,
     items:(order.order_items??[]).map(line=>({id:asText(line.item?.id),variant:asText(line.item?.variation_id),sku:asText(line.item?.seller_sku),quantity:Number(line.quantity),cents:priceCents(line.unit_price)}))})
   }
   if(Number(data.paging?.total)<=offset+data.results.length||data.results.length<50)return found
  }
  throw new Error('Hay más de 1.000 pedidos de Mercado Libre en el intervalo. Reducí el intervalo inicial.')
 }
 async function listing(link,desired){
  const itemId=String(link.externalId).trim().toUpperCase()
  if(!argentineListing.test(itemId))throw new Error('Ingresá el ID de publicación MLA para Mercado Libre Argentina.')
  const path='/items/'+itemId,{data:item}=await api(path)
  if(String(item?.seller_id)!==shop.account)throw new Error('La publicación pertenece a otro vendedor.')
  const variantId=String(link.externalVariantId||'').trim()
  const variants=item.variations??[]
  const variant=variantId?variants.find(entry=>String(entry.id)===variantId):undefined
  if(variants.length&&!variant)throw new Error('Completá el ID de variante de la publicación.')
  const selected=variant??item
  const sku=selected.seller_custom_field||selected.attributes?.find(attribute=>attribute.id==='SELLER_SKU')?.value_name||''
  const result={id:link.id,name:item.title,status:item.status,sku,url:httpsUrl(item.permalink||''),price:Number(selected.price),stock:Number(selected.available_quantity)}
  const changes={}
  const mismatch=sku&&desired.sku.toLowerCase()!==String(sku).trim().toLowerCase()
  if(mismatch)return {...result,error:'El SKU publicado no coincide con el vínculo.'}
  const canPush=item.currency_id==='ARS'&&['active','paused'].includes(item.status)
  if(!canPush&&(desired.price!==undefined||desired.stock!==undefined))return {...result,error:'La publicación debe estar activa o pausada y usar ARS.'}
  if(desired.price!==undefined&&shop.priceMode==='standard'&&!variant){
   const {data}=await api(path+'/prices')
   const standards=(data?.prices??[]).filter(price=>price.type==='standard'&&price.currency_id==='ARS'&&!price.conditions?.min_purchase_unit)
   const price=standards.find(entry=>entry.conditions?.context_restrictions?.includes('channel_marketplace'))??standards.find(entry=>!entry.conditions?.context_restrictions?.length)
   if(!price)throw new Error('Mercado Libre no devolvió el precio estándar de la publicación.')
   if(Number(price.amount)!==desired.price){
    const restrictions=price.conditions?.context_restrictions??[]
    await api(path+'/prices/standard',{method:'POST',body:{prices:[{amount:desired.price,currency_id:'ARS',conditions:{context_restrictions:restrictions.length?restrictions:['channel_marketplace']}}]}})
   }
   result.price=desired.price
  }else if(desired.price!==undefined&&desired.price!==result.price)changes.price=desired.price
  if(desired.stock!==undefined&&item.shipping?.logistic_type==='fulfillment'&&!selected.user_product_id)throw new Error('El stock de Full se administra en Mercado Libre.')
  if(desired.stock!==undefined&&selected.user_product_id){
   const stockPath='/user-products/'+encodeURIComponent(selected.user_product_id)+'/stock'
   for(let attempt=0;attempt<2;attempt++){
    const {data,headers}=await api(stockPath)
    const locations=data?.locations??[]
    const warehouse=locations.some(location=>location.type==='seller_warehouse')
    const target=warehouse?locations.find(location=>location.type==='seller_warehouse'&&String(location.store_id)===String(shop.locationId)):locations.find(location=>location.type==='selling_address')
    const version=headers.get('x-version')
    if(!target||!version)throw new Error('La publicación requiere configurar su depósito de origen de Mercado Libre.')
    const body=warehouse?{locations:[{store_id:target.store_id,network_node_id:target.network_node_id,quantity:desired.stock}]}:{quantity:desired.stock}
    try {
     if(Number(target.quantity)!==desired.stock)await api(stockPath+'/type/'+target.type,{method:'PUT',body,headers:{'x-version':version}})
     break
    }catch(error){if(error.status!==409||attempt===1)throw error}
   }
   result.stock=desired.stock
  }else if(desired.stock!==undefined&&desired.stock!==result.stock)changes.available_quantity=desired.stock
  if(Object.keys(changes).length){
   const body=variant?{variations:variants.map(entry=>String(entry.id)===variantId?{id:entry.id,...changes}:{id:entry.id})}:changes
   await api(path,{method:'PUT',body})
   if(changes.price!==undefined)result.price=changes.price
   if(changes.available_quantity!==undefined)result.stock=changes.available_quantity
  }
  return result
 }
 return {orders,listing}
}

export function tiendaNube(shop,request,signal) {
 async function api(path,method='GET',body){
  return fetchJson(request,nubeBase+shop.account+path,{method,headers:{Authentication:'bearer '+shop.accessToken,'User-Agent':shop.userAgent,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal})
 }
 async function orders(from,to){
  const found=[]
  for(let page=1;page<=20;page++){
   const params=new URLSearchParams({updated_at_min:from,updated_at_max:to,per_page:'50',page:String(page)})
   let rows
   try{({data:rows}=await api('/orders?'+params))}catch(error){if(error.status===404&&page>1)return found;throw error}
   if(!Array.isArray(rows))throw new Error('Tiendanube no devolvió un listado de pedidos válido.')
   for(const order of rows)found.push({id:asText(order.id),status:order.status==='cancelled'?'cancelled':order.payment_status,date:order.created_at,currency:order.currency,
    items:(order.products??[]).map(line=>({id:asText(line.product_id),variant:asText(line.variant_id),sku:asText(line.sku),quantity:Number(line.quantity),cents:priceCents(line.price)}))})
   if(rows.length<50)return found
  }
  throw new Error('Hay más de 1.000 pedidos de Tiendanube en el intervalo. Reducí el intervalo inicial.')
 }
 async function listing(link,desired){
  const productId=String(link.externalId).trim()
  if(!numericId.test(productId))throw new Error('Ingresá un ID numérico de producto Tiendanube.')
  const path='/products/'+productId,{data:product}=await api(path)
  const variants=product?.variants??[]
  const externalId=String(link.externalVariantId||'').trim()
  const variant=externalId?variants.find(entry=>String(entry.id)===externalId):variants.length===1?variants[0]:undefined
  if(!variant)throw new Error('Completá el ID de variante de la publicación.')
  const name=product.name?.es??Object.values(product.name??{})[0]
  const result={id:link.id,name,status:product.published?'Publicada':'Oculta',sku:variant.sku||'',url:httpsUrl(product.canonical_url||''),price:Number(variant.price),stock:Number(variant.stock)}
  if(result.sku&&desired.sku.toLowerCase()!==String(result.sku).trim().toLowerCase())return {...result,error:'El SKU publicado no coincide con el vínculo.'}
  const changes={}
  if(desired.price!==undefined&&desired.price!==result.price)changes.price=desired.price.toFixed(2)
  if(desired.stock!==undefined){
   const levels=variant.inventory_levels??[]
   const location=shop.locationId?levels.find(level=>level.location_id===shop.locationId):levels.length===1?levels[0]:undefined
   if(!location&&(levels.length||shop.locationId))throw new Error('Configurá la ubicación de inventario de Tiendanube.')
   const quantity=location?.stock??variant.stock
   if(quantity===null||Number(quantity)!==desired.stock){
    if(location)changes.inventory_levels=[{location_id:location.location_id,stock:desired.stock}]
    else changes.stock=desired.stock
   }
   result.stock=desired.stock
  }
  if(Object.keys(changes).length)await api(path+'/variants/'+encodeURIComponent(String(variant.id)),'PUT',changes)
  if(changes.price!==undefined)result.price=desired.price
  return result
 }
 return {orders,listing}
}
