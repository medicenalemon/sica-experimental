import {useEffect, useId, useRef, useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowDown, ArrowUp, ArrowUpDown, Layers} from 'lucide-react'
import {stock} from '@/domain/engine'
import {deliveryProgress, productFamily} from '@/domain/sales-lines'
import type {Document, Line, Product, State} from '@/domain/types'
import {Modal} from './UI'
import './sales-picking.css'

const normalize=(s:string)=>s.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu,'').trim()
const format=new Intl.NumberFormat('es-AR',{maximumFractionDigits:6})

export function ProductLookup({field,index,items,selected,choose,locked}:{
 field:'sku'|'name';index:number;items:Product[];selected?:Product;choose:(product:Product)=>void;locked:boolean
}) {
 const ref=useRef<HTMLInputElement>(null),id=useId()
 const [query,setQuery]=useState<string|null>(null),[active,setActive]=useState(0)
 const [bounds,setBounds]=useState<DOMRect>()
 const label=field==='sku'?'Código':'Descripción'
 const normalized=normalize(query??'')
 const options=query===null?[]:items.filter(product=>normalize(product[field]).includes(normalized)).slice(0,100)
 const open=query!==null
 useEffect(()=>{
  if(!open)return
  const position=()=>setBounds(ref.current?.getBoundingClientRect())
  position()
  window.addEventListener('resize',position)
  window.addEventListener('scroll',position,true)
  return ()=>{window.removeEventListener('resize',position);window.removeEventListener('scroll',position,true)}
 },[open])
 useEffect(()=>{if(open)document.getElementById(id+'-'+active)?.scrollIntoView({block:'nearest'})},[active,id,open])
 function select(item:Product){setQuery(null);ref.current?.blur();choose(item)}
 const width=Math.min(460,window.innerWidth-24)
 const above=bounds&&window.innerHeight-bounds.bottom<220&&bounds.top>window.innerHeight/2
 return <>
  <input ref={ref} aria-label={label+' línea '+(index+1)} autoComplete="off" role="combobox" aria-autocomplete="list"
   aria-expanded={open} aria-controls={open?id:undefined} aria-activedescendant={open&&options[active]?id+'-'+active:undefined}
   placeholder={'Buscar por '+label.toLowerCase()} required readOnly={locked}
   value={query??selected?.[field]??''} onClick={()=>{if(!locked&&query===null){setQuery('');setActive(0)}}}
   onFocus={e=>e.currentTarget.select()} onBlur={()=>setQuery(null)}
   onChange={e=>{setQuery(e.target.value);setActive(0)}}
   onKeyDown={e=>{
    if(locked)return
    if(e.key==='Escape'&&open){e.preventDefault();setQuery(null)}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
     e.preventDefault()
     if(!open){setQuery('');setActive(0)}
     else if(options.length)setActive((active+(e.key==='ArrowDown'?1:-1)+options.length)%options.length)
    }
    if(e.key==='Enter'&&open){e.preventDefault();if(options[active])select(options[active])}
   }}/>
  {open&&bounds&&createPortal(<div role="listbox" id={id} aria-label={'Resultados por '+label.toLowerCase()} className="sales-lookup"
   style={{left:Math.max(12,Math.min(bounds.left,window.innerWidth-width-12)),width,...(above?{bottom:window.innerHeight-bounds.top+3}:{top:bounds.bottom+3})}}>
   {options.map((item,i)=><div key={item.id} id={id+'-'+i} role="option" aria-selected={active===i} onMouseDown={e=>e.preventDefault()} onClick={()=>select(item)}>
    <strong>{item.sku}</strong> · {item.name}
   </div>)}
   {!options.length&&<div>Sin coincidencias</div>}
  </div>,document.body)}
 </>
}

export function DeliveryDialog({state,order,initial,onClose,apply}:{
 state:State;order:Document;initial?:Line[];onClose:()=>void;apply:(quantities:Record<string,number>)=>void
}){
 const rows=deliveryProgress(state,order).filter(item=>item.pending>0)
 const [amounts,setAmounts]=useState<Record<string,number>>(()=>Object.fromEntries(rows.map(row=>[row.productId,initial?initial.find(line=>line.productId===row.productId)?.quantity??0:row.pending])))
 const [checked,setChecked]=useState(()=>new Set(Object.keys(amounts).filter(id=>amounts[id]>0)))
 const toSend=Object.fromEntries(Object.entries(amounts).filter(([id,qty])=>checked.has(id)&&qty>0))
 return <Modal title={'Remitir pedido · '+order.number} onClose={onClose}>
  <p>{state.parties.find(p=>p.id===order.partyId)?.name} · Los artículos sin marcar o con cantidad cero quedan pendientes.</p>
  <form onSubmit={e=>{e.preventDefault();apply(toSend)}}>
   <div className="table-scroll"><table className="erp-table sales-picking"><thead><tr>
    <th>Incluir</th><th>Código</th><th>Descripción</th><th>Pedida</th><th>Remitida</th><th>Pendiente</th><th>A remitir</th>
   </tr></thead><tbody>{rows.map(row=>{
    const id=row.productId,sku=state.products.find(p=>p.id===id)?.sku??id
    return <tr key={id}>
     <td><input type="checkbox" aria-label={'Incluir '+sku} checked={checked.has(id)} onChange={e=>{
      const next=new Set(checked)
      if(e.target.checked)next.add(id);else next.delete(id)
      setChecked(next)
     }}/></td><td>{sku}</td><td>{row.description} · {row.unit}</td>
     <td>{format.format(row.quantity)}</td><td>{format.format(row.delivered)}</td><td>{format.format(row.pending)}</td>
     <td><input aria-label={'Cantidad a remitir '+sku} type="number" min="0" max={row.pending} step="any" disabled={!checked.has(id)} value={amounts[id]||''} placeholder="0"
      onChange={e=>setAmounts({...amounts,[id]:Number(e.target.value)})}/></td>
    </tr>
   })}</tbody></table></div>
   <p className="muted">El stock se actualiza cuando guardás el remito.</p>
   <div className="form-footer"><button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
    <button className="button" disabled={!Object.keys(toSend).length}>Preparar remito</button></div>
  </form>
 </Modal>
}

export function VariantDialog({state,selected,lines,branchId,depositId,pending,onClose,apply}:{
 state:State;selected:Product;lines:Line[];branchId:string;depositId?:string;pending?:Line[];onClose:()=>void
 apply:(items:{product:Product;quantity:number}[],family:Set<string>)=>void
}){
 const family=productFamily(state,selected)
 const [sort,setSort]=useState<{field:'sku'|'label';asc:boolean}>({field:'sku',asc:true})
 const [amounts,setAmounts]=useState<Record<string,number>>(()=>Object.fromEntries(lines.map(line=>[line.productId,line.quantity])))
 const deposits=state.masters.deposits.filter(d=>d.branchId===branchId&&d.active!==false&&(depositId===undefined||d.id===depositId))
 const rows=family.members.map(member=>({...member,
  limit:pending?.find(line=>line.productId===member.product.id)?.quantity,
  balance:deposits.reduce((n,d)=>n+stock(state,member.product.id,d.id),0),
 })).filter(item=>!pending||item.limit).sort((a,b)=>{
  const value=(r:typeof a)=>sort.field==='sku'?r.product.sku:r.label
  return (sort.asc?1:-1)*value(a).localeCompare(value(b),'es',{numeric:true,sensitivity:'base'})
 })
 function column(field:'sku'|'label',title:string){
  const current=sort.field===field,Icon=!current?ArrowUpDown:sort.asc?ArrowUp:ArrowDown
  return <th aria-sort={current?(sort.asc?'ascending':'descending'):'none'}><button className="sales-sort" type="button" onClick={()=>setSort({field,asc:!current||!sort.asc})}>{title}<Icon size={14}/></button></th>
 }
 const chosen=rows.filter(({product})=>amounts[product.id]>0).map(({product})=>({product,quantity:amounts[product.id]}))
 return <Modal title={'Variantes · '+family.mother.name} onClose={onClose}>
  <p>Stock de {depositId===undefined?state.masters.branches.find(b=>b.id===branchId)?.name:deposits[0]?.name||'depósito sin seleccionar'}. Ingresá la cantidad total de cada variante.</p>
  <form onSubmit={e=>{e.preventDefault();apply(chosen,new Set(rows.map(r=>r.product.id)))}}>
   <div className="table-scroll"><table className="erp-table sales-picking"><thead><tr>
    {column('sku','Código')}{column('label','Variante')}<th>Unidad</th><th>Stock disponible</th>{pending&&<th>Pendiente</th>}<th>Cantidad</th>
   </tr></thead><tbody>{rows.map(({product,label,balance,limit})=><tr key={product.id}>
    <td>{product.sku}</td><td>{label}</td><td>{product.unit}</td><td>{format.format(balance)}</td>{pending&&<td>{format.format(limit!)}</td>}
    <td><input type="number" min="0" step="any" max={limit} aria-label={'Cantidad '+product.sku} placeholder="0" value={amounts[product.id]||''}
     onChange={e=>setAmounts({...amounts,[product.id]:Number(e.target.value)})}/></td>
   </tr>)}</tbody></table></div>
   <div className="form-footer"><button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
    <button className="button" disabled={!chosen.length}><Layers size={15}/>Aplicar cantidades</button></div>
  </form>
 </Modal>
}
