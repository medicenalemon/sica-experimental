import { DataTable, Metric, Page } from '@/components/gestion/UI'
import { agendaRewardTotals, defaultAgendaReward } from '@/domain/agenda'
import { useStore } from '@/state/context'

export default function AgendaRewardsPage() {
 const {data,session} = useStore()
 const goal = data.settings.agendaReward ?? defaultAgendaReward
 const totals = agendaRewardTotals(data,session)
 const mine = totals.find(user=>user.id===session?.userId)

 return <Page title="Sistema de recompensas" subtitle="Consultá los puntos acumulados por las tareas completadas.">
  <div className="metrics-grid">
   <Metric label="Mis puntos" value={mine?.points ?? 0}/>
   <Metric label="Meta" value={`${goal.points} puntos`} detail={goal.prize}/>
  </div>
  {session?.role==='Administrador General'&&<DataTable title="Puntaje por empleado" rows={totals} search={false} exportable={false} columns={[
   {key:'name',label:'Empleado'}, {key:'points',label:'Puntos acumulados'},
  ]}/>}
 </Page>
}
