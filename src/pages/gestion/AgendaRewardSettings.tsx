import type { FormEvent } from 'react'
import { Field, Panel } from '@/components/gestion/UI'
import { defaultAgendaReward } from '@/domain/agenda'
import { useStore } from '@/state/context'

export default function AgendaRewardSettings() {
 const {data,transact,busy} = useStore()
 const goal = data.settings.agendaReward ?? defaultAgendaReward

 function save(event:FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const form=new FormData(event.currentTarget)
  const reward={points:Number(form.get('points')),prize:String(form.get('prize')??'').trim()}
  void transact('/administracion/parametros','Configurar recompensas','',{type:'agenda.reward-config',reward})
 }

 return <Panel title="Sistema de recompensas">
  <form key={JSON.stringify(goal)} onSubmit={save}>
   <div className="form-grid">
    <Field label="Puntos para obtener el premio"><input name="points" type="number" min={1} step={1} required defaultValue={goal.points}/></Field>
    <Field label="Premio"><input name="prize" required maxLength={100} defaultValue={goal.prize}/></Field>
   </div>
   <div className="form-footer"><button className="button" disabled={busy}>Guardar recompensa</button></div>
  </form>
 </Panel>
}
