import { useEffect, useRef, useState } from 'react'
import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom'
import { Bell, LogOut, HelpCircle, Building2, Search } from 'lucide-react'
import { agendaRemindersPath } from '@/domain/agenda'
import { useMyAgendaCounts } from '@/hooks/useAgenda'
import { useStore } from '@/state/context'
import Sidebar from './Sidebar'
import UserMenu from './UserMenu'
import { useInvoiceAssets } from '@/components/gestion/SaleInvoiceDownload'
import ToolShortcuts from './ToolShortcuts'
import AgendaRewardCelebration from './AgendaRewardCelebration'
import { navigation } from '@/navigation'
import { modules } from '@/domain/modules'
import { canAccess } from '@/domain/permissions'

const searchDescriptions:Record<string,string>={
 '/clientes':'directorio de clientes, editar y consultar datos comerciales',
 '/clientes/alta':'registrar un nuevo cliente o editar CUIT y contacto',
 '/proveedores':'directorio de proveedores, editar y consultar datos comerciales',
 '/proveedores/alta':'registrar un proveedor nuevo y su información comercial',
 '/clientes/ventas':'emitir factura de venta y descargar estado de cuenta',
 '/clientes/cobros':'registrar un recibo de cobro o cancelar una deuda',
 '/clientes/pedidos':'registrar pedidos de clientes',
 '/clientes/remitos':'registrar entregas y descontar stock',
 '/importaciones':'subir archivos XLSX masivos y descargar plantillas',
 '/reportes/cuentas-corrientes-masivas':'exportar saldos y estados de cuenta de clientes por vendedor',
 '/administracion/agenda':'crear tareas, asignar responsables y programar recordatorios',
 '/administracion/ruleta-tareas':'sortear tareas pendientes por prioridad',
 '/integraciones':'vincular Mercado Libre y Tiendanube con el SKU de SICA',
}
const searchSections=navigation.flatMap(group=>[
 {path:group.path,label:group.label,group:''},
 ...group.items.map(([label,path])=>({path,label,group:group.label})),
]).filter(item=>item.group||!['/clientes','/proveedores','/configuracion'].includes(item.path))

function searchText(text:string) {
 return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
}

function SectionSearch(){
 const {session}=useStore(),navigate=useNavigate()
 const [query,setQuery]=useState(''),[open,setOpen]=useState(false)
 const words=searchText(query.trim()).split(/\s+/).filter(Boolean)
 const results=words.length?searchSections.filter(item=>{
  if(!canAccess(session,item.path))return false
  const description=searchDescriptions[item.path]??modules.find(module=>module.path===item.path)?.description??''
  const text=searchText(`${item.label} ${item.group} ${description}`)
  return words.every(word=>text.includes(word))
 }).slice(0,8):[]
 return <form className="section-search" role="search" onSubmit={event=>{
  event.preventDefault()
  if(results[0]){navigate(results[0].path);setQuery('');setOpen(false)}
 }} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false)}}>
  <Search size={16} aria-hidden="true"/><input type="search" aria-label="Buscar funciones y secciones" placeholder="Buscar en SICA" value={query}
   onFocus={()=>setOpen(true)} onChange={event=>{setQuery(event.target.value);setOpen(true)}} onKeyDown={event=>{if(event.key==='Escape')setOpen(false)}}/>
  {open&&words.length>0&&<div className="section-search-results">
   {results.length?results.map(item=><Link key={item.path} to={item.path} onClick={()=>{setQuery('');setOpen(false)}}>{item.label}{item.group&&<small>{item.group}</small>}</Link>):<p role="status">No se encontraron funciones.</p>}
  </div>}
 </form>
}

function AgendaBell() {
 const {reminders}=useMyAgendaCounts()
 const label=`Recordatorios de tareas (${reminders})`
 return <Link className="icon-button agenda-bell" to={agendaRemindersPath} title={label} aria-label={label}>
  <Bell size={19} aria-hidden="true"/>
  {reminders>0&&<span className="agenda-bell-count" aria-hidden="true">{reminders>99?'99+':reminders}</span>}
 </Link>
}

export default function AppLayout() {
 const {pathname}=useLocation()
 const invoiceList=/^\/clientes\/ventas\/?$/i.test(pathname)
 useEffect(()=>{window.scrollTo({top:0,behavior:'instant'})},[pathname])
 const {data,session,branch,logout,notice,error,mode,busy,revision,companies,companyId,onboardingPending}=useStore(),navigate=useNavigate()
 useInvoiceAssets(!onboardingPending&&canAccess(session,'/clientes/ventas'))
 const selectedBranch=data.masters.branches.find(item=>item.id===branch&&item.active)
 const showBranch=selectedBranch||data.masters.branches.filter(item=>item.active).length>1
 const uneditedZeros=useRef(new WeakSet<HTMLInputElement>())
 function markInitialZero(target:EventTarget) {
  if(!(target instanceof HTMLInputElement)||target.type!=='number')return
  if(target.value==='0'&&!target.readOnly)uneditedZeros.current.add(target)
  else uneditedZeros.current.delete(target)
 }
 function selectInitialZero(target:EventTarget,input:string|null) {
  if(!input||!(target instanceof HTMLInputElement)||!uneditedZeros.current.delete(target))return
  if(/^\d/.test(input)&&target.value==='0')target.select()
 }
 // Registration has its own full-page navigation until the company is ready.
 if(onboardingPending)return <main aria-busy={busy}>
  <Outlet/>
  {error&&<div className="toast error" role="alert">{error}</div>}
  {notice.startsWith('Error:')&&<div className="toast error" role="alert">{notice}</div>}
 </main>
 return <div className="app-layout" onFocusCapture={event=>markInitialZero(event.target)}
  onKeyDownCapture={event=>{
   if(!event.ctrlKey&&!event.metaKey&&!event.altKey&&/^(?:[0-9.,+-]|Backspace|Delete|ArrowUp|ArrowDown)$/.test(event.key))selectInitialZero(event.target,event.key)
  }} onBeforeInputCapture={event=>selectInitialZero(event.target,(event.nativeEvent as InputEvent).data)}
  onPasteCapture={event=>selectInitialZero(event.target,event.clipboardData.getData('text'))}>
  <Sidebar/>
  <main className="main-content" aria-busy={busy}>
   <header className="app-topbar">
    <div className="company-name">
     <Building2 size={18}/>
     <div>
      <strong>{data.settings.name}</strong>
      <small>{data.settings.iva} · {data.settings.province}
       {showBranch&&<> · {selectedBranch?.name??'Todas las unidades'}</>}
       {mode==='server'&&companies.length>1?` · Empresa: ${companyId}`:''}
      </small>
     </div>
    </div>
    <div className="topbar-controls">
     <SectionSearch/>
     {mode==='server'&&companies.length>1&&<button className="button secondary small" disabled={busy} onClick={async()=>{if(await logout())navigate('/login')}}>Cambiar empresa</button>}
     <AgendaBell/>
     <Link className="icon-button" title="Acerca de y fuentes" aria-label="Acerca de y fuentes" to="/acerca-de"><HelpCircle size={19}/></Link>
     <UserMenu/>
     <button className="icon-button" title="Cerrar sesión" aria-label="Cerrar sesión" onClick={async()=>{if(await logout())navigate('/login')}}><LogOut size={18}/></button>
    </div>
    <ToolShortcuts inToolbar={invoiceList}/>
   </header>
   <div className="environment-banner"><span className="status-dot"/>{mode==='server'?`Base compartida · Versión ${revision} · ${busy?'Guardando operación…':'Datos en el servidor'}`:'Entorno local · Datos guardados en este navegador'} · Consultá el estado fiscal de cada comprobante</div>
   {error&&<div className="hint error-banner" role="alert">{error}</div>}
   <Outlet/>
   <AgendaRewardCelebration/>
   {notice&&<div className={`toast ${notice.startsWith('Error:')?'error':''}`} role="status" aria-live="polite">{notice}</div>}
  </main>
 </div>
}
