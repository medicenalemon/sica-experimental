import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Field, Modal } from '@/components/gestion/UI'
import { recycleBinPath } from '@/domain/recycle-bin'
import { useStore } from '@/state/context'

export default function RecycleOperationButton({ id, label, transfer = false, blocked }: {
 id: string; label: string; transfer?: boolean; blocked?: string
}) {
 const { busy, transact } = useStore()
 const [confirm, setConfirm] = useState(false)
 const [username,setUsername]=useState('')
 const [password,setPassword]=useState('')

 function close() {
  setPassword('')
  setUsername('')
  setConfirm(false)
 }

 async function remove(event:React.FormEvent<HTMLFormElement>) {
  event.preventDefault()
  if(busy)return
  const approved=await transact(recycleBinPath,'Enviar a la papelera',label,
   {type:transfer?'recycle.transfer':'recycle.document',id},undefined,{username,password})
  setPassword('')
  if(approved)close()
 }

 return <>
  <button type="button" className="button secondary small" disabled={busy || !!blocked} title={blocked}
   onClick={() => setConfirm(true)}>
   <Trash2 size={15} aria-hidden="true"/>{transfer ? 'Dar de baja transferencia' : 'Dar de baja'}
  </button>
  {confirm && <Modal title="Enviar a la papelera" onClose={() => {if(!busy)close()}}>
   <p>¿Dar de baja <strong>{label}</strong>? Podés restaurar la operación con sus registros asociados durante 7 días.</p>
   <form onSubmit={remove}>
    <p>Un Administrador General activo debe autorizar la baja.</p>
    <div className="form-grid">
     <Field label="Usuario del Administrador General"><input autoComplete="off" required maxLength={100} disabled={busy} value={username} onChange={event=>setUsername(event.target.value)}/></Field>
     <Field label="Contraseña del Administrador General"><input type="password" autoComplete="off" required maxLength={1024} disabled={busy} value={password} onChange={event=>setPassword(event.target.value)}/></Field>
    </div>
   <div className="form-footer">
    <button type="button" className="button secondary" disabled={busy} onClick={close}>Cancelar</button>
    <button type="submit" className="button" disabled={busy||!username.trim()||!password}>Enviar a la papelera</button>
   </div>
   </form>
  </Modal>}
 </>
}
