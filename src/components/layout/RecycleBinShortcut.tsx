import { Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { recycleBinPath } from '@/domain/recycle-bin'
import { useRecycleBin } from '@/hooks/useRecycleBin'

export default function RecycleBinShortcut() {
 const { entries } = useRecycleBin()
 const count = entries.length
 const label = count ? `Papelera de reciclaje, ${count} ${count === 1 ? 'elemento' : 'elementos'}` : 'Papelera de reciclaje'
 return <Link to={recycleBinPath} className="recycle-bin-shortcut" title={label} aria-label={label}>
  <Trash2 aria-hidden="true"/>
  {count > 0 && <span aria-hidden="true">{count > 99 ? '99+' : count}</span>}
 </Link>
}
