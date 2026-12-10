import DateInput from '@/components/shared/DateInput'
import BankSelect from '@/components/gestion/BankSelect'
import {Field} from '@/components/gestion/UI'
import {useStore} from '@/state/context'
import type {InputSpec} from '@/domain/modules'
import type {RecordData} from '@/domain/types'

export function DynamicFields({fields,value,setValue}:{fields:InputSpec[];value:RecordData;setValue:(next:RecordData)=>void}) {
 const {data}=useStore()
 return <div className="form-grid">{fields.map(f=>{
  let options:{id:string;name:string}[]=[]
  if(f.source) { const source=f.source==='products'?data.products:f.source==='suppliers'||f.source==='sellers'?data.parties.filter(p=>p.side==='proveedor'&&!p.archived&&(f.source!=='sellers'||p.isSeller)):data.masters[f.source]||[];options=source.map(x=>({id:x.id,name:String(x.sku ? `${x.sku} · ${x.name}` : x.code ? `${x.code} · ${x.name}` : x.name)})) }
  if(f.source==='banks')return <BankSelect key={f.key} label={`${f.label}${f.required?' *':''}`} hint={f.hint} required={f.required} value={String(value[f.key]||'')} onChange={id=>setValue({...value,[f.key]:id})}/>
  return <Field key={f.key} label={`${f.label}${f.required?' *':''}`} hint={f.hint}>{f.type==='checkbox'?<input type="checkbox" checked={Boolean(value[f.key])} onChange={e=>setValue({...value,[f.key]:e.target.checked})}/>:f.type==='select'?<select required={f.required} value={String(f.source?options.find(o=>o.id===value[f.key]||o.name===value[f.key])?.id??value[f.key]??'':value[f.key]??'')} onChange={e=>setValue({...value,[f.key]:e.target.value})}><option value="">Seleccionar…</option>{f.source?options.map(o=><option key={o.id} value={o.id}>{o.name}</option>):f.options?.map(o=><option key={o}>{o}</option>)}</select>:f.type==='date'?<DateInput aria-label={f.label} required={f.required} value={String(value[f.key]??'')} onChange={e=>setValue({...value,[f.key]:e.target.value})}/>:<input type={f.type||'text'} required={f.required} step={f.type==='number'?'any':undefined} value={String(value[f.key]??'')} onChange={e=>setValue({...value,[f.key]:f.type==='number'?Number(e.target.value):e.target.value})}/>}</Field>
 })}</div>
}
