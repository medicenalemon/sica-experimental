import { Calculator, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { canAccess } from '@/domain/permissions'
import { recycleBinPath } from '@/domain/recycle-bin'
import { useRecycleBin } from '@/hooks/useRecycleBin'
import { useStore } from '@/state/context'
import SicaHelp from './SicaHelp'

export default function ToolShortcuts({inToolbar=false}:{inToolbar?:boolean}) {
 const { companyId, session } = useStore()
 const { entries } = useRecycleBin()
 if (!session) return null
 const count = entries.length
 const label = count ? `Papelera de reciclaje, ${count} ${count === 1 ? 'elemento' : 'elementos'}` : 'Papelera de reciclaje'
 return <nav className={inToolbar?'tool-shortcuts tool-shortcuts-toolbar':'tool-shortcuts'} aria-label="Accesos rápidos de Herramientas">
  <SicaHelp key={`${companyId}:${session.userId}`} session={session}/>
  {canAccess(session, '/herramientas/calculadora') && <Link to="/herramientas/calculadora" className="tool-shortcut" title="Calculadora" aria-label="Abrir calculadora">
   <Calculator aria-hidden="true"/>
  </Link>}
  {canAccess(session, recycleBinPath) && <Link to={recycleBinPath} className="tool-shortcut" title={label} aria-label={label}>
   <Trash2 aria-hidden="true"/>
   {count > 0 && <span className="tool-shortcut-count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
  </Link>}
 </nav>
}
