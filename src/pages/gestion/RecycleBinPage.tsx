import { useEffect, useRef } from 'react'
import { Inbox, RotateCcw } from 'lucide-react'
import { Hint, Panel } from '@/components/gestion/UI'
import { recycleBinPath, recycleEntryExpiresAt } from '@/domain/recycle-bin'
import { useRecycleBin } from '@/hooks/useRecycleBin'
import { useStore } from '@/state/context'

const entryTypes = { cliente: 'Cliente', proveedor: 'Proveedor', cheque: 'Cheque', 'factura-venta': 'Factura de venta', 'factura-compra': 'Factura de proveedor', cobro: 'Cobro', pago: 'Pago', transferencia: 'Transferencia de caja' }
const dateTime = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' })

export default function RecycleBinPage() {
 const { busy, revision, transact } = useStore()
 const { entries, needsCleanup } = useRecycleBin()
 const attemptedRevision = useRef<number | null>(null)

 useEffect(() => {
  if (!needsCleanup) {
   attemptedRevision.current = null
   return
  }
  if (busy || attemptedRevision.current === revision) return
  attemptedRevision.current = revision
  void transact(recycleBinPath, 'Limpiar papelera', '', { type: 'recycle.purge' })
 }, [busy, needsCleanup, revision, transact])

 return <div className="page-container erp-page recycle-bin-page">
  <header className="page-heading">
   <div>
    <h1>Papelera de reciclaje</h1>
    <p>Elementos eliminados por tu usuario. Se conservan durante 7 días desde su eliminación.</p>
   </div>
  </header>
  <Hint>La papelera permite restaurar clientes, proveedores, cheques sin aplicación, facturas, cobros, pagos y transferencias de caja. Los elementos vencidos se quitan automáticamente al abrir esta sección.</Hint>
  <Panel title="Tus elementos eliminados">
   <p className="muted recycle-bin-count" aria-live="polite">{entries.length} {entries.length === 1 ? 'registro' : 'registros'}</p>
   {entries.length ? <div className="table-scroll">
    <table className="erp-table" aria-label="Tus elementos eliminados">
     <thead><tr><th>Elemento</th><th>Tipo</th><th>Fecha de eliminación</th><th>Disponible hasta</th><th>Acción</th></tr></thead>
     <tbody>{entries.sort((a,b) => b.deletedAt - a.deletedAt).map(entry => <tr key={entry.id}>
      <td>{entry.label}</td>
      <td>{entryTypes[entry.kind]}</td>
      <td>{dateTime.format(entry.deletedAt)}</td>
      <td>{dateTime.format(recycleEntryExpiresAt(entry))}</td>
      <td>
       <button type="button" className="button secondary small" aria-label={`Restaurar ${entry.label}`} disabled={busy}
        onClick={() => void transact(recycleBinPath, 'Restaurar elemento', entry.label, { type: 'recycle.restore', id: entry.id })}>
        <RotateCcw size={14} aria-hidden="true"/>Restaurar
       </button>
      </td>
     </tr>)}</tbody>
    </table>
   </div> : <div className="empty-state"><Inbox size={36} aria-hidden="true"/><h3>Todavía no hay registros.</h3></div>}
  </Panel>
 </div>
}
