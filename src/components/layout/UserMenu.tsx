import { useEffect, useId, useRef, useState } from 'react'
import { Building2, Check, ChevronDown, UserRound } from 'lucide-react'
import { Modal } from '@/components/gestion/UI'
import { useStore } from '@/state/context'
import './UserMenu.css'

export default function UserMenu() {
 const { session, data, branch, setBranch, busy } = useStore()
 const [panel, setPanel] = useState<'menu' | 'branches' | 'selector' | 'profile' | null>(null)
 const root = useRef<HTMLDivElement>(null)
 const trigger = useRef<HTMLButtonElement>(null)
 const menuId = useId()
 const branches = data.masters.branches.filter(item => item.active)
 const current = branches.find(item => item.id === branch)
 const selection = String(current?.name ?? 'Todas las unidades')
 const expanded = panel === 'menu' || panel === 'branches'
 const modal = branches.length >= 3

 useEffect(() => {
  if (!expanded) return
  function outside(event: Event) {
   if (event.target instanceof Node && !root.current?.contains(event.target)) setPanel(null)
  }
  document.addEventListener('pointerdown', outside)
  document.addEventListener('focusin', outside)
  return () => {
   document.removeEventListener('pointerdown', outside)
   document.removeEventListener('focusin', outside)
  }
 }, [expanded])

 if (!session) return null

 function choose(id: string) {
  setBranch(id)
  setPanel(null)
  trigger.current?.focus()
 }

 function showDialog(dialog: 'profile' | 'selector') {
  trigger.current?.focus()
  setPanel(dialog)
 }

 const options = <div className="branch-choices" role="group" aria-label="Seleccionar sucursal">
  {[{ id: 'all', name: 'Todas las unidades', point: '' }, ...branches].map(item =>
   <button type="button" key={item.id} className="user-menu-action" aria-pressed={item.id === branch}
    disabled={busy} onClick={() => choose(item.id)}>
    <span>{item.name}{item.point && <small>Punto de venta {String(item.point).padStart(5, '0')}</small>}</span>
    {item.id === branch && <Check size={16} aria-hidden="true"/>}
   </button>)}
 </div>

 return <>
  <div ref={root} className="user-menu" onKeyDown={event => {
   if (event.key === 'Escape' && expanded) {
    event.stopPropagation()
    setPanel(null)
    trigger.current?.focus()
   }
  }}>
   <button ref={trigger} type="button" className="user-summary user-menu-toggle" aria-expanded={expanded}
    aria-controls={expanded ? menuId : undefined} aria-label={`Menú de ${session.name}`}
    title={`${session.name} · ${selection}`} onClick={() => setPanel(expanded ? null : 'menu')}>
    <span className="avatar" aria-hidden="true">{session.name.slice(0, 2).toUpperCase()}</span>
    <span className="user-menu-name"><strong>{session.name}</strong><small>{session.role}</small></span>
    <ChevronDown size={15} aria-hidden="true"/>
   </button>
   {expanded && <div id={menuId} className="user-menu-popup">
    <button type="button" className="user-menu-action" onClick={() => showDialog('profile')}>
     <UserRound size={16} aria-hidden="true"/>Perfil
    </button>
    {branches.length > 0 && <button type="button" className="user-menu-action" disabled={busy}
      aria-haspopup={modal ? 'dialog' : undefined} aria-expanded={modal ? undefined : panel === 'branches'}
      onClick={() => modal ? showDialog('selector') : setPanel(panel === 'branches' ? 'menu' : 'branches')}>
     <Building2 size={16} aria-hidden="true"/><span>Cambiar sucursal<small>{selection}</small></span>
     <ChevronDown size={15} aria-hidden="true"/>
    </button>}
    {panel === 'branches' && !modal && options}
   </div>}
  </div>
  {panel === 'profile' && <Modal title="Perfil" onClose={() => setPanel(null)}>
   <dl className="personal-profile">
    <dt>Usuario</dt><dd>{session.name}</dd>
    <dt>Perfil</dt><dd>{session.role}</dd>
    <dt>Empresa</dt><dd>{data.settings.name}</dd>
    <dt>Sucursal</dt><dd>{selection}</dd>
   </dl>
  </Modal>}
  {panel === 'selector' && <Modal title="Cambiar sucursal" onClose={() => setPanel(null)}>{options}</Modal>}
 </>
}
