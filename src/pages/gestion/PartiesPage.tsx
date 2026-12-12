import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Save, Pencil, ArrowUpRight, Trash2 } from 'lucide-react'
import type { Party, Side } from '@/domain/types'
import { useStore } from '@/state/context'
import {partyBalance} from '@/domain/engine'
import { ivaConditions, provinces, legacyIva, uid, money } from '@/domain/constants'
import { Page, Panel, DataTable, Back, Add, Hint, Modal } from '@/components/gestion/UI'
import OperationCelebration from '@/components/gestion/OperationCelebration'
import { canAccess } from '@/domain/permissions'
import {DynamicFields} from '@/components/gestion/DynamicFields'
import type {ReactNode} from 'react'
import type { InputSpec } from '@/domain/modules'

export default function PartiesPage({side,form=false,sellers=false}:{side:Side;form?:boolean;sellers?:boolean}) {
 const {data,branch,session,busy,transact}=useStore(),navigate=useNavigate(),location=useLocation()
 const [archive,setArchive]=useState<Party|null>(null)
 const [celebration,setCelebration]=useState('')
 useEffect(()=>{
  if(!form&&side==='cliente'&&location.state?.newCustomer){
   setCelebration(location.key)
   void navigate(location.pathname,{replace:true,state:null})
  }
 },[form,side,location.key,location.pathname,location.state,navigate])
 const base=side==='cliente'?'/clientes':'/proveedores'
 const editId=new URLSearchParams(window.location.search).get('id')
 const current=data.parties.find(p=>p.id===editId&&p.side===side&&!p.archived)
 if(form&&editId&&!current)return <Page title="Contraparte no disponible" actions={<Back to={base}/>}><Hint>El registro ya no está disponible para editar.</Hint></Page>
 if(form)return <Page title={`${current?'Editar':'Alta de'} ${side==='cliente'?'cliente':'proveedor'}`} subtitle="Datos fiscales y condiciones comerciales compartidos por todos los comprobantes." actions={<Back to={base}/>}>
  <PartyEditor key={current?.id??side} side={side} initial={current} cancel={<Back to={base}/>} onSaved={()=>navigate(base,{state:{newCustomer:side==='cliente'&&!current}})}/>
 </Page>
 const rows=data.parties.filter(p=>p.side===side&&!p.archived&&(!sellers||p.isSeller)).map(p=>({...p,totalBalance:partyBalance(data,p.id),balance:money(partyBalance(data,p.id,branch==='all'?undefined:branch))}))
 return <Page title={sellers?'Vendedores':side==='cliente'?'ABM Clientes':'ABM Proveedores'} subtitle={sellers?'Cada vendedor es un proveedor. Las cobranzas de sus clientes generan comisiones en su cuenta corriente y los pagos registrados en Proveedores reducen ese saldo. Abrí Cuenta para consultar ambos movimientos.':'Consultá los datos fiscales, las condiciones comerciales y el saldo de cada cuenta.'} actions={<Add to={`${base}/alta`} label={side==='cliente'?'Nuevo cliente':'Nuevo proveedor'}/>}>{celebration&&side==='cliente'&&<OperationCelebration key={celebration} celebration={{kind:"customer"}}/>}<DataTable title={sellers?'Vendedores':side==='cliente'?'ABM Clientes':'ABM Proveedores'} rows={rows} columns={[{key:'code',label:'Código'},{key:'name',label:'Razón social'},{key:'cuit',label:'CUIT'},{key:'iva',label:'Condición IVA'},{key:'balance',label:'Saldo'},{key:'actions',label:'Acciones',render:r=><div className="actions"><Link className="button secondary small" to={`${base}/alta?id=${r.id}`}><Pencil size={14}/>Editar</Link><Link className="button secondary small" to={`${base}/cuenta-corriente?party=${r.id}`}><ArrowUpRight size={14}/>Cuenta</Link>{!sellers&&canAccess(session,`${base}/alta`)&&<button type="button" className="button secondary small" disabled={busy||r.totalBalance!==0} title={r.totalBalance!==0?'Saldo total distinto de cero':undefined} onClick={()=>setArchive(data.parties.find(p=>p.id===r.id)??null)}><Trash2 size={14}/>Eliminar</button>}</div>}]}/>{sellers&&<DataTable title="Comisiones de vendedores" rows={data.masters.commissions.filter(c=>branch==='all'||c.branchId===branch).map(c=>({...c,seller:data.parties.find(p=>p.id===c.sellerId)?.name,client:data.parties.find(p=>p.id===c.clientId)?.name,amount:money(Number(c.amount))}))} columns={[{key:'name',label:'Referencia'},{key:'seller',label:'Vendedor'},{key:'client',label:'Cliente'},{key:'amount',label:'Comisión'}]}/>}{archive&&<Modal title="Eliminar contraparte" onClose={()=>{if(!busy)setArchive(null)}}>
  <p>¿Dar de baja a {archive.name}? Su historial seguirá disponible en la cuenta corriente.</p>
  <div className="form-footer"><button type="button" className="button secondary" disabled={busy} onClick={()=>setArchive(null)}>Cancelar</button>
   <button type="button" className="button" disabled={busy} onClick={async()=>{if(await transact(base,'Dar de baja contraparte',archive.name,{type:'party.archive',id:archive.id,side}))setArchive(null)}}>Dar de baja</button>
  </div>
 </Modal>}</Page>
}

export function PartyEditor({side,initial,cancel,onSaved}:{side:Side;initial?:Party;cancel:ReactNode;onSaved:(party:Party)=>void}) {
 const {data,busy,transact,currentData}=useStore()
 const base=side==='cliente'?'/clientes':'/proveedores'
 const [value,setValue]=useState<Party>(()=>{
  if(initial)return initial
  const partners=data.parties.filter(party=>party.side===side)
  const usedCodes=new Set(partners.map(party=>party.code))
  const prefix=side==='cliente'?'CLI':'PRO'
  let next=partners.length+1
  let code=`${prefix}-${String(next).padStart(5,'0')}`
  while(usedCodes.has(code)){next++;code=`${prefix}-${String(next).padStart(5,'0')}`}
  return {id:uid(),side,code,name:'',cuit:'',iva:'Responsable Inscripto',address:'',province:data.settings.province,phone:'',email:'',paymentTerms:'Cuenta corriente 30 días',priceList:'general',discount:0,seller:'',commission:0,paymentMethod:'Transferencia',transport:'',category:''}
 })
 const fields:InputSpec[]=[{key:'code',label:'Código',required:true,hint:side==='cliente'?'Automático propuesto; podés reemplazarlo.':'Código automático propuesto.'},{key:'cuit',label:'CUIT',hint:'Opcional. Admite texto libre.'},{key:'name',label:'Razón social',required:true},{key:'iva',label:'Condición frente al IVA',type:'select',options:ivaConditions,required:true},{key:'paymentTerms',label:'Condición de pago',type:'select',options:['Contado','Cuenta Corriente','Cuenta corriente 30 días','Cuenta corriente 60 días','Cuenta corriente 90 días'],required:true},{key:'address',label:'Domicilio'},{key:'province',label:'Provincia',type:'select',options:provinces},{key:'phone',label:'Teléfono'},{key:'email',label:'Correo electrónico',type:'email'},{key:'paymentMethod',label:'Forma de pago',type:'select',source:'paymentMethods'},{key:'transport',label:'Transporte'},...(side==='cliente'?[{key:'priceList',label:'Lista de precios',type:'select',source:'priceLists'},{key:'discount',label:'Descuento (%)',type:'number'},{key:'seller',label:'Vendedor (proveedor)',type:'select',source:'sellers'},{key:'commission',label:'Comisión sobre cobranzas (%)',type:'number'}] as InputSpec[]:[{key:'category',label:'Rubro'},{key:'isSeller',label:'También es vendedor',type:'checkbox'}] as InputSpec[])]
 async function save(event:React.FormEvent) {
  event.preventDefault()
  if(await transact(`${base}/alta`,'Guardar contraparte',value.name,{type:'party.save',party:value}))onSaved(currentData().parties.find(party=>party.id===value.id)??value)
 }
 return <form onSubmit={save}>
  <Panel title="Datos generales y condiciones comerciales">
   <DynamicFields fields={fields} value={value} setValue={next=>setValue(next as Party)}/>
   {legacyIva.includes(value.iva)&&<Hint>Esta condición está en el PPTX como dato histórico. Actualizala para registrar comprobantes fiscales.</Hint>}
  </Panel>
  <div className="form-footer">{cancel}<button className="button" disabled={busy}><Save size={16}/>Guardar</button></div>
 </form>
}
