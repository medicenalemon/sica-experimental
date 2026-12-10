import {ecommercePlatform,ecommercePlatforms} from '../.server/domain/ecommerce.js'
import {mercadoLibre,tiendaNube} from './marketplace-api.mjs'
import {marketplaceAvailability} from './marketplace-orders.mjs'
import {integrationRecords,integrationSnapshot} from './integration-records.mjs'

const day=86400000
const interval=2*day
const lockKey='marketplace-running'
const keyFor=(platform,account)=>'marketplace:'+platform+':'+account
const time=value=>new Date(value).toISOString()
const orderConflict='El stock queda pendiente hasta que se completen los pedidos de las tiendas que comparten el depósito.'
const safeError=error=>error?.name==='AbortError'||error?.name==='TimeoutError'?'La tienda tardó en responder. Se reintentará en la próxima sincronización.':String(error?.message??'No se pudo sincronizar.').slice(0,220)

export function marketplaceSync(repository,config={},request=fetch,onCommit) {
 const records=integrationRecords(repository),shops=new Map()
 const pollMinutes=Number(config.pollMinutes??5)
 if(!Number.isFinite(pollMinutes)||pollMinutes<1)throw new Error('La sincronización de tiendas necesita un intervalo válido.')
 for(const [platform,settings] of [[ecommercePlatforms[0],config.mercadoLibre],[ecommercePlatforms[1],config.tiendanube]]){
  if(!settings)continue
  const account=String(settings.account??'')
  const token=settings.accessToken||(platform==='Mercado Libre'&&settings.refreshToken&&settings.clientId&&settings.clientSecret)
  if(!/^\d{1,24}$/.test(account)||!token||platform==='Tiendanube'&&!settings.userAgent||!settings.branchId||!settings.depositId||!settings.customerId||
   !/^\d{4}-\d{2}-\d{2}$/.test(settings.ordersSince||'')||!Number.isFinite(Date.parse(settings.ordersSince))||
   platform==='Mercado Libre'&&settings.refreshToken&&!(settings.clientId&&settings.clientSecret))throw new Error('Configuración incompleta de la tienda '+platform+'.')
  shops.set(platform,{...settings,account})
 }
 let running

 async function status() {
  const locked=shops.size?Boolean(running||await records.get(lockKey)):false
  return Object.fromEntries(await Promise.all(ecommercePlatforms.map(async platform=>{
   const shop=shops.get(platform)
   const saved=shop?await records.get(keyFor(platform,shop.account)):null
   return [platform,{configured:Boolean(shop),running:Boolean(shop&&locked),...(saved?.last?{last:saved.last}:{})}]
  })))
 }

 async function sync(force=false) {
  if(!shops.size)return
  if(!force){
   const now=Date.now()
   const saved=await Promise.all([...shops].map(([platform,shop])=>records.get(keyFor(platform,shop.account))))
   if(saved.every(entry=>entry?.last&&now-Date.parse(entry.last.at)<pollMinutes*60000))return
  }
  const lease=crypto.randomUUID()
  if(!await records.acquire(lockKey,lease,Date.now()+4*60000))return
  try {
   const start=Date.now()
   const signal=AbortSignal.timeout(100000)
   const cutoff=start-30000
   const before=(await integrationSnapshot(repository)).state
   const runs=await Promise.all([...shops].map(async([platform,shop])=>{
    const key=keyFor(platform,shop.account),previous=(await records.get(key))??{}
    const api=platform==='Mercado Libre'?mercadoLibre(shop,repository,records,request,signal):tiendaNube(shop,request,signal)
    const cursor=typeof previous.cursor==='number'?previous.cursor:0
    const last={at:time(start),orders:0,imported:0,cancelled:0,listings:[],issues:[]}
    const min=Date.parse(shop.ordersSince+'T00:00:00-03:00')
    const from=Math.max(min,cursor-10*60000)
    const to=Math.min(cutoff,from+interval)
    const run={platform,shop,key,api,last,cursor,caughtUp:false,previous,ready:false}
    const deposit=before.masters.deposits.find(item=>item.id===shop.depositId&&item.branchId===shop.branchId)
    if(!deposit||!before.masters.branches.some(item=>item.id===shop.branchId&&item.active)){
     last.issues.push('La sucursal activa o el depósito configurado no está disponible.')
     return run
    }
    if(shop.priceList&&!before.masters.priceLists.some(item=>item.id===shop.priceList)){
     last.issues.push('La lista de precios configurada no está disponible.')
     return run
    }
    run.ready=true
    if(from>=to){run.caughtUp=from===to&&cutoff===to;return run}
    try {
     const orders=await api.orders(time(from),time(to))
     last.orders=orders.length
     const outcome=await repository.syncMarketplaceOrders(platform,shop,orders)
     last.imported=outcome.imported
     last.cancelled=outcome.cancelled
     last.issues.push(...outcome.issues.slice(0,30))
     if(!outcome.incomplete){
      run.cursor=to
      run.caughtUp=to===cutoff
      if(!run.caughtUp)last.issues.push('Todavía se están recuperando pedidos del intervalo inicial.')
     }
    }catch(error){last.issues.push(safeError(error))}
    return run
   }))
   const {state}=await integrationSnapshot(repository)
   const products=new Map(state.products.map(product=>[product.id,product]))
   await Promise.all(runs.map(async run=>{
    const {platform,shop,key,api,last,previous}=run
    const links=state.masters.ecommerce.filter(link=>ecommercePlatform(link.platform)===platform)
    const byLink=new Map((previous.last?.listings??[]).filter(item=>links.some(link=>link.id===item.id)).map(item=>[item.id,item]))
    const allowStock=runs.every(other=>other.shop.depositId!==shop.depositId||other.caughtUp)
    if(shop.publishStock&&!allowStock)last.issues.push(orderConflict)
    const available=shop.publishStock&&allowStock?marketplaceAvailability(state,shop,[...products.values()]):null
    const offsets=new Map(state.masters.prices.filter(price=>price.priceList===shop.priceList).map(price=>[price.productId,Number(price.price)]))
    const adjustment=Number(state.masters.priceLists.find(list=>list.id===shop.priceList)?.adjustment??0)
    let next=links.length?(previous.next??0)%links.length:0
    if(run.ready){
     for(let index=0;index<Math.min(links.length,25)&&!signal.aborted;index++){
      const link=links[next]
      next=(next+1)%links.length
      const product=products.get(link.productId)
      if(!product)continue
      try {
       const desired={sku:String(link.externalSku||product.sku).trim()}
       if(shop.publishPrices){
        const net=offsets.get(product.id)??Math.round(product.price*(1+adjustment/100))
        const gross=state.settings.iva==='Responsable Inscripto'?net+Math.round(net*(Number(product.tax)||0)/100):net
        if(!Number.isSafeInteger(gross)||gross<=0)throw new Error('El producto necesita un precio válido en ARS.')
        desired.price=gross/100
       }
       if(available&&product.kind==='Producto')desired.stock=available.get(product.id)??0
       byLink.set(link.id,await api.listing(link,desired))
      }catch(error){byLink.set(link.id,{...byLink.get(link.id),id:link.id,error:safeError(error)})}
     }
    }
    last.listings=[...byLink.values()]
    await records.set(key,{cursor:run.cursor,next,last})
   }))
   await records.prune()
   if(onCommit&&runs.some(({last})=>last.imported||last.cancelled)){
    try{await onCommit(repository)}catch{console.error('SICA: falló el respaldo de pedidos sincronizados.')}
   }
  }finally{await records.release(lockKey,lease)}
 }

 function queue(force=false){
  if(!running&&shops.size&&(force||config.automatic!==false)){
   running=sync(force).finally(()=>{running=undefined})
  }
  return running
 }
 return {status,queue,close:()=>running}
}
