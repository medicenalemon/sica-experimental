import {useState} from 'react'
import {Save} from 'lucide-react'
import {DynamicFields} from '@/components/gestion/DynamicFields'
import {Field} from '@/components/gestion/UI'
import {cents,uid} from '@/domain/constants'
import {productFields} from '@/domain/modules'
import {composeSku,isSkuType,skuTypes,validateProductSku} from '@/domain/product-sku'
import type {SkuType} from '@/domain/product-sku'
import type {Product,RecordData} from '@/domain/types'
import {useStore} from '@/state/context'

const componentFields=[['skuMother','Madre'],['skuChild','Hijo'],['skuGrandchild','Nieto']] as const

function initialSkuType(settingsType:string,product?:Product):SkuType {
 if(isSkuType(product?.skuType))return product.skuType
 if(!product)return isSkuType(settingsType)?settingsType:'Alfanumérico'
 if(/^\d+$/.test(product.sku))return 'Numérico'
 if(/^[A-Z]+$/i.test(product.sku))return 'Alfabético'
 return 'Alfanumérico'
}

export default function ProductEditor({initial,quick=false,service=false,onCancel,onSaved}:{
 initial?:Product;quick?:boolean;service?:boolean;onCancel:()=>void;onSaved:(product:Product)=>void
}) {
 const {data,busy,session,transact,currentData}=useStore()
 const [initialType]=useState(()=>initialSkuType(data.settings.skuMode,initial))
 const [type,setType]=useState<SkuType>(initialType)
 const [error,setError]=useState('')
 const [draft,setDraft]=useState<RecordData>(()=>initial?{
  ...initial,price:initial.price/100,cost:initial.cost/100,
 }:{...Object.fromEntries(productFields.map(field=>[field.key,field.default??''])),id:uid(),kind:service?'Servicio':'Producto'})
 const [mother,child,grandchild]=componentFields.map(([key])=>String(draft[key]??''))
 const sku=type==='Madre-Hijo-Nieto'?composeSku(mother,child,grandchild):String(draft.sku??'').trim()
 const fields=productFields.filter(field=>field.key!=='sku'&&(!quick||!['parent','variants'].includes(field.key)))

 async function save(event:React.FormEvent) {
  event.preventDefault()
  setError('')
  const product={...draft,id:String(draft.id),sku,price:cents(Number(draft.price)),cost:cents(Number(draft.cost))} as Product
  if(initial&&initial.skuType===undefined&&type===initialType&&sku===initial.sku)delete product.skuType
  else product.skuType=type
  if(type==='Madre-Hijo-Nieto'){
   product.skuMother=mother.trim()
   product.skuChild=child.trim()
   product.skuGrandchild=grandchild.trim()
  }else for(const [field] of componentFields)delete product[field]
  if(!sku){setError('Completá el SKU del artículo.');return}
  try{validateProductSku(product,data.settings.skuMode,initial)}catch(cause){setError((cause as Error).message);return}
  const path=product.kind==='Servicio'?'/productos/servicios':'/productos/articulos'
  if(await transact(path,'Guardar artículo',sku,{type:'product.save',product}))onSaved(currentData().products.find(item=>item.id===product.id)??product)
 }

 return <form onSubmit={save}>
  <div className="form-grid">
   <Field label="Tipo de SKU"><select value={type} onChange={event=>setType(event.target.value as SkuType)}>{skuTypes.map(option=><option key={option}>{option}</option>)}</select></Field>
   {type==='Madre-Hijo-Nieto'?<>
    {componentFields.map(([key,label])=><Field key={key} label={label}><input required value={String(draft[key]??'')} onChange={event=>setDraft({...draft,[key]:event.target.value})}/></Field>)}
    <Field label="SKU generado"><input readOnly value={sku} placeholder="Madre-Hijo-Nieto"/></Field>
   </>:<Field label="SKU *"><input required value={String(draft.sku??'')} inputMode={type==='Numérico'?'numeric':undefined} onChange={event=>setDraft({...draft,sku:event.target.value})}/></Field>}
  </div>
  <DynamicFields fields={fields} value={draft} setValue={setDraft}/>
  {error&&<p className="form-error" role="alert">{error}</p>}
  <div className="form-footer">
   <button type="button" className="button secondary" disabled={busy} onClick={onCancel}>Cancelar</button>
   <button className="button" disabled={busy||!session}><Save size={16}/>Guardar</button>
  </div>
 </form>
}
