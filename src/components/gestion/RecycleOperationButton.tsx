import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Modal } from '@/components/gestion/UI'
import { recycleBinPath } from '@/domain/recycle-bin'
import { useStore } from '@/state/context'

export default function RecycleOperationButton({ id, label, transfer = false, blocked }: {
 id: string; label: string; transfer?: boolean; blocked?: string
}) {
 const { busy, transact } = useStore()
 const [confirm, setConfirm] = useState(false)

 async function remove() {
  if (await transact(recycleBinPath, 'Enviar a la papelera', label, { type: transfer ? 'recycle.transfer' : 'recycle.document', id })) {
   setConfirm(false)
  }
 }

 return <>
  <button type="button" className="button secondary small" disabled={busy || !!blocked} title={blocked}
   onClick={() => setConfirm(true)}>
   <Trash2 size={15} aria-hidden="true"/>{transfer ? 'Dar de baja transferencia' : 'Dar de baja'}
  </button>
  {confirm && <Modal title="Enviar a la papelera" onClose={() => setConfirm(false)}>
   <p>¿Dar de baja <strong>{label}</strong>? Podés restaurar la operación con sus registros asociados durante 7 días.</p>
   <div className="form-footer">
    <button type="button" className="button secondary" onClick={() => setConfirm(false)}>Cancelar</button>
    <button type="button" className="button" disabled={busy} onClick={() => void remove()}>Enviar a la papelera</button>
   </div>
  </Modal>}
 </>
}
