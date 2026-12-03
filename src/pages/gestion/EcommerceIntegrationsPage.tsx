import { useState } from 'react'
import type { FormEvent } from 'react'
import { Page, Panel, Field, DataTable, Modal } from '@/components/gestion/UI'
import { uid } from '@/domain/constants'
import { duplicateListing, ecommercePlatform, ecommercePlatforms, httpsUrl } from '@/domain/ecommerce'
import type { Master } from '@/domain/types'
import { useStore } from '@/state/context'

export default function EcommerceIntegrationsPage() {
 const { data, busy, transact } = useStore()
 const links = data.masters.ecommerce
 const platforms = links.some(link => link.platform === 'Otra') ? [...ecommercePlatforms,'Otra'] : ecommercePlatforms
 const [platform,setPlatform] = useState<string>(ecommercePlatforms[0])
 const [draft,setDraft] = useState<Master | null>(null)
 const rows = links.filter(link => ecommercePlatform(link.platform) === platform).map(link => {
  const product = data.products.find(item => item.id === link.productId)
  const different = link.externalSku && String(link.externalSku).trim().toLowerCase() !== product?.sku.trim().toLowerCase()
  return {...link, sku:product?.sku ?? '', detail:product?.name ?? '', status:duplicateListing(links,link) ? 'Publicación duplicada' : different ? 'SKU distinto' : 'Vinculada'}
 })

 async function save(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  if(!draft)return
  const values = new FormData(event.currentTarget)
  const productId = String(values.get('productId') ?? '')
  const externalId = String(values.get('externalId') ?? '').trim()
  const item = {...draft, platform, productId, externalId, name:`${platform} · ${externalId}`,
   externalSku:String(values.get('externalSku') ?? '').trim(),url:String(values.get('url') ?? '').trim()}
  if(await transact('/integraciones','Guardar vínculo',externalId,{type:'master.save',key:'ecommerce',item}))setDraft(null)
 }

 return <Page title="Integraciones por SKU" subtitle="Vinculá artículos con sus publicaciones en Mercado Libre y Tiendanube." actions={
  <button className="button" type="button" disabled={busy} onClick={()=>setDraft({id:uid()})}>Nuevo vínculo</button>
 }>
  <Panel><div className="agenda-views" aria-label="Plataforma">{platforms.map(option=><button type="button" key={option} className="agenda-view" aria-pressed={platform===option} onClick={()=>setPlatform(option)}>{option}</button>)}</div></Panel>
  <DataTable title={platform} rows={rows} columns={[{key:'sku',label:'SKU local'},{key:'detail',label:'Artículo'},{key:'externalSku',label:'SKU externo'},
   {key:'externalId',label:'Publicación',render:row=>{const url=httpsUrl(String(row.url||''));return url?<a href={url} target="_blank" rel="noreferrer">{String(row.externalId)}</a>:String(row.externalId)}},
   {key:'status',label:'Estado'},{key:'actions',label:'Acciones',render:row=><button className="button secondary small" type="button" disabled={busy} onClick={()=>setDraft(links.find(link=>link.id===row.id)??null)}>Editar</button>}]}/>
  {draft&&<Modal title={`Vínculo con ${platform}`} onClose={()=>setDraft(null)}><form onSubmit={save}>
   <div className="form-grid">
    <Field label="SKU de SICA"><select name="productId" required defaultValue={String(draft.productId||'')}><option value="">Seleccionar artículo</option>{data.products.map(product=><option key={product.id} value={product.id}>{product.sku} · {product.name}</option>)}</select></Field>
    <Field label="SKU externo"><input name="externalSku" defaultValue={String(draft.externalSku||'')}/></Field>
    <Field label="ID de publicación"><input name="externalId" required defaultValue={String(draft.externalId||'')}/></Field>
    <Field label="URL de publicación"><input name="url" type="url" defaultValue={String(draft.url||'')}/></Field>
   </div><div className="form-footer"><button className="button" disabled={busy}>Guardar vínculo</button></div>
  </form></Modal>}
 </Page>
}
