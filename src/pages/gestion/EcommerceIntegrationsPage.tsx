import {dateTimeLabel} from '@/domain/constants'
import { useEffect,useRef,useState } from 'react'
import type { FormEvent } from 'react'
import { Page, Panel, Field, DataTable, Hint, Modal } from '@/components/gestion/UI'
import { money, uid } from '@/domain/constants'
import { duplicateListing, ecommercePlatform, ecommercePlatforms, httpsUrl } from '@/domain/ecommerce'
import type {Marketplace,MarketplaceSync} from '@/domain/ecommerce'
import type { Master } from '@/domain/types'
import { useStore } from '@/state/context'


export default function EcommerceIntegrationsPage() {
 const { data, busy, companyId, mode, notify, session, transact, marketplaceStatus, syncMarketplaces, reload } = useStore()
 const links = data.masters.ecommerce
 const platforms = links.some(link => link.platform === 'Otra') ? [...ecommercePlatforms,'Otra'] : ecommercePlatforms
 const [platform,setPlatform] = useState<string>(ecommercePlatforms[0])
 const [draft,setDraft] = useState<Master | null>(null)
 const [sync,setSync] = useState<Partial<Record<Marketplace,MarketplaceSync>>>({})
 const [starting,setStarting] = useState(false)
 const [connectionError,setConnectionError] = useState('')
 const platformSync=sync[platform as Marketplace]
 const active=Object.values(sync).some(item=>item.running)
 const configured=Object.values(sync).some(item=>item.configured)
 const ready=Object.values(sync).some(item=>item.configured&&!item.configurationIssues?.length)
 const lastCompleted=useRef<{companyId:string;time:string}|undefined>(undefined)
 useEffect(()=>{
  if(active)return
  const time=Object.values(sync).map(item=>item.last?.at??'').sort().at(-1)
  if(!time)return
  const previous=lastCompleted.current
  if(previous?.companyId===companyId&&previous.time!==time)void reload()
  lastCompleted.current={companyId,time}
 },[active,companyId,reload,sync])
 useEffect(()=>{
  if(mode!=='server')return
  let cancelled=false
  async function load(){
   try{const result=await marketplaceStatus();if(!cancelled){setSync(result);setConnectionError('')}}
   catch(error){if(!cancelled)setConnectionError(error instanceof Error?error.message:'No se pudo consultar la sincronización.')}
  }
  void load()
  const timer=window.setInterval(()=>void load(),active?3000:20000)
  return ()=>{cancelled=true;window.clearInterval(timer)}
 },[active,companyId,marketplaceStatus,mode])

 async function synchronize(){
  setStarting(true)
  try{const result=await syncMarketplaces();setSync(result);if(!Object.values(result).some(item=>item.running))void reload()}
  catch(error){notify(`Error: ${error instanceof Error?error.message:'No se pudo iniciar la sincronización.'}`)}
  finally{setStarting(false)}
 }

 const rows = links.filter(link => ecommercePlatform(link.platform) === platform).map(link => {
  const product = data.products.find(item => item.id === link.productId)
  const publication=platformSync?.last?.listings.find(item=>item.id===link.id)
  const externalSku=publication?.sku||String(link.externalSku||'')
  const different=externalSku.trim()&&externalSku.trim().toLowerCase()!==String(link.externalSku||product?.sku||'').trim().toLowerCase()
  return {...link, sku:product?.sku ?? '', detail:product?.name ?? '', externalSku, publication, price:publication?.price, stock:publication?.stock,
   status:publication?.error|| (duplicateListing(links,link)?'Publicación duplicada':different?'SKU distinto':publication?.status||'Vinculada')}
 })

 async function save(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  if(!draft)return
  const values = new FormData(event.currentTarget)
  const productId = String(values.get('productId') ?? '')
  const externalId = String(values.get('externalId') ?? '').trim()
  const externalVariantId=String(values.get('externalVariantId')??'').trim()
  const item = {...draft, platform, productId, externalId, externalVariantId, name:`${platform} · ${externalId}${externalVariantId?` / ${externalVariantId}`:''}`,
   externalSku:String(values.get('externalSku') ?? '').trim(),url:String(values.get('url') ?? '').trim()}
  if(await transact('/integraciones','Guardar vínculo',externalId,{type:'master.save',key:'ecommerce',item}))setDraft(null)
 }

 return <Page title="Integraciones por SKU" subtitle="Vinculá artículos con sus publicaciones en Mercado Libre y Tiendanube." actions={<>
  {configured&&session?.role==='Administrador General'&&<button type="button" className="button secondary" disabled={active||starting||!ready} onClick={()=>void synchronize()}>{active||starting?'Sincronizando…':'Sincronizar ahora'}</button>}
  <button className="button" type="button" disabled={busy} onClick={()=>setDraft({id:uid()})}>Nuevo vínculo</button>
 </>}>
  <Panel><div className="agenda-views" aria-label="Plataforma">{platforms.map(option=><button type="button" key={option} className="agenda-view" aria-pressed={platform===option} onClick={()=>setPlatform(option)}>{option}</button>)}</div></Panel>
  {connectionError&&<Hint>{connectionError}</Hint>}
  {platform!=='Otra'&&!platformSync?.configured&&!connectionError&&<Hint>La sincronización queda disponible al configurar la cuenta de la tienda en el servidor.</Hint>}
  {!!platformSync?.configurationIssues?.length&&<Panel title="Configuración de la tienda">
   <ul>{platformSync.configurationIssues.map(issue=><li key={issue}>{issue}</li>)}</ul>
  </Panel>}
  {platformSync?.last&&<Panel title="Última sincronización">
   <p>{dateTimeLabel(platformSync.last.at)} · {platformSync.last.imported} pedidos incorporados · {platformSync.last.cancelled} cancelados</p>
   {platformSync.last.issues.length>0&&<ul>{platformSync.last.issues.map((issue,index)=><li key={index}>{issue}</li>)}</ul>}
  </Panel>}
  <DataTable title={platform} rows={rows} columns={[{key:'sku',label:'SKU local'},{key:'detail',label:'Artículo'},{key:'externalSku',label:'SKU externo'},
   {key:'externalId',label:'Publicación',render:row=>{const publication=row.publication as typeof rows[number]['publication'];const url=publication?.url||httpsUrl(String(row.url||''));const label=publication?.name||String(row.externalId);return url?<a href={url} target="_blank" rel="noreferrer">{label}</a>:label}},
   {key:'externalVariantId',label:'Variante'},
   {key:'price',label:'Precio en tienda',render:row=>{const value=(row.publication as typeof rows[number]['publication'])?.price;return typeof value==='number'&&Number.isFinite(value)?money(Math.round(value*100)):'—'}},
   {key:'stock',label:'Stock en tienda',render:row=>(row.publication as typeof rows[number]['publication'])?.stock??'—'},
   {key:'status',label:'Estado'},{key:'actions',label:'Acciones',render:row=><button className="button secondary small" type="button" disabled={busy} onClick={()=>setDraft(links.find(link=>link.id===row.id)??null)}>Editar</button>}]}/>
  {draft&&<Modal title={`Vínculo con ${platform}`} onClose={()=>setDraft(null)}><form onSubmit={save}>
   <div className="form-grid">
    <Field label="SKU de SICA"><select name="productId" required defaultValue={String(draft.productId||'')}><option value="">Seleccionar artículo</option>{data.products.map(product=><option key={product.id} value={product.id}>{product.sku} · {product.name}</option>)}</select></Field>
    <Field label="SKU externo"><input name="externalSku" defaultValue={String(draft.externalSku||'')}/></Field>
    <Field label="ID de publicación"><input name="externalId" required defaultValue={String(draft.externalId||'')}/></Field>
    {platform!=='Otra'&&<Field label="ID de variante externa" hint="Completalo si la publicación tiene más de una variante."><input name="externalVariantId" inputMode="numeric" pattern="[0-9]{1,24}" defaultValue={String(draft.externalVariantId||'')}/></Field>}
    <Field label="URL de publicación"><input name="url" type="url" defaultValue={String(draft.url||'')}/></Field>
   </div><div className="form-footer"><button className="button" disabled={busy}>Guardar vínculo</button></div>
  </form></Modal>}
 </Page>
}
