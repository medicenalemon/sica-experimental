import { useState } from 'react'
import type { FormEvent } from 'react'
import { Plus, Save } from 'lucide-react'
import { DynamicFields } from '@/components/gestion/DynamicFields'
import { Modal } from '@/components/gestion/UI'
import { uid } from '@/domain/constants'
import { modules } from '@/domain/modules'
import { canAccess } from '@/domain/permissions'
import type { RecordData, Session } from '@/domain/types'
import { useStore } from '@/state/context'

const spec = modules.find(item => item.key === 'branches')!

function canManageBranches(session: Session | null) {
 return canAccess(session, spec.path) && (!spec.admin || session?.role === 'Administrador General')
}

export function NewBranchButton() {
 const { session } = useStore()
 const [open, setOpen] = useState(false)
 if (!canManageBranches(session)) return null
 return <>
  <button type="button" className="button" onClick={() => setOpen(true)}><Plus size={16} aria-hidden="true"/>Nueva sucursal</button>
  {open && <BranchEditor onClose={() => setOpen(false)}/>}
 </>
}

export default function BranchEditor({ initial, onClose }: { initial?: RecordData; onClose: () => void }) {
 const { session, busy, transact } = useStore()
 const [draft, setDraft] = useState<RecordData>(() => initial ?? Object.fromEntries(
  spec.fields.map(field => [field.key, field.default ?? ''])
 ))
 if (!canManageBranches(session)) return null

 async function save(event: FormEvent) {
  event.preventDefault()
  const item = { ...draft, id: String(draft.id || uid()) }
  if (await transact(spec.path, 'Guardar sucursal', String(draft.name), { type: 'master.save', key: spec.key, item })) onClose()
 }

 return <Modal title={draft.id ? 'Editar sucursal' : 'Nueva sucursal'} onClose={() => { if (!busy) onClose() }}>
  <form onSubmit={save}>
   <DynamicFields fields={spec.fields} value={draft} setValue={setDraft}/>
   <div className="form-footer">
    <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancelar</button>
    <button className="button" disabled={busy}><Save size={16} aria-hidden="true"/>Guardar sucursal</button>
   </div>
  </form>
 </Modal>
}
