import { Link, useSearchParams } from 'react-router-dom'
import { DataTable, Metric, Modal, Page, Panel } from '@/components/gestion/UI'
import { agendaRewardTotals, agendaRewardsPath, defaultAgendaReward, inactiveAgendaRewardHistory } from '@/domain/agenda'
import { dateLabel, dateTimeLabel } from '@/domain/constants'
import { useStore } from '@/state/context'

export default function AgendaRewardsPage() {
 const {data,session} = useStore()
 const [params,setParams] = useSearchParams()
 const admin = session?.role==='Administrador General'
 const inactive = admin && params.get('vista')==='inactivos'
 const userId = params.get('usuario') ?? ''
 const goal = data.settings.agendaReward ?? defaultAgendaReward
 const totals = agendaRewardTotals(data,session)
 const mine = totals.find(user=>user.id===session?.userId)
 const inactiveTotals = inactive ? agendaRewardTotals(data,session,'inactive') : []
 const history = inactive && userId ? inactiveAgendaRewardHistory(data,session,userId) : null
 const scoreColumns = [{key:'name',label:'Empleado'}, {key:'points',label:'Puntos acumulados'}]

 return <Page title="Sistema de recompensas" subtitle="Consultá los puntos acumulados por las tareas completadas.">
  <div className="metrics-grid">
   <Metric label="Mis puntos" value={mine?.points ?? 0}/>
   <Metric label="Meta" value={`${goal.points} puntos`} detail={goal.prize}/>
  </div>
  {admin&&<>
   <nav className="agenda-views" aria-label="Vistas de recompensas">
    <Link className="agenda-view" to={agendaRewardsPath} aria-current={!inactive?'page':undefined}>Usuarios activos</Link>
    <Link className="agenda-view" to={`${agendaRewardsPath}?vista=inactivos`} aria-current={inactive?'page':undefined}>Historial de inactivos</Link>
   </nav>
   {inactive ? (inactiveTotals.length ? <DataTable title="Usuarios inactivos" rows={inactiveTotals} search={false} exportable={false} columns={[
    ...scoreColumns, {key:'history',label:'Historial',render:row=><Link className="button secondary small"
     to={{pathname:agendaRewardsPath,search:new URLSearchParams({vista:'inactivos',usuario:String(row.id)}).toString()}}
     aria-label={`Ver historial de ${row.name}`}>Ver historial</Link>},
   ]}/> : <Panel title="Usuarios inactivos"><p className="muted">No hay usuarios inactivos.</p></Panel>)
   : <DataTable title="Puntaje por empleado" rows={totals} search={false} exportable={false} columns={scoreColumns}/>}
  </>}
  {history&&<Modal title={`Historial de ${history.name}`} onClose={()=>setParams({vista:'inactivos'},{replace:true})}>
   <p><strong>{history.points} puntos acumulados</strong></p>
   <h3>Tareas completadas</h3>
   {history.tasks.length>0 ? <DataTable title="Tareas completadas" search={false} exportable={false}
    rows={history.tasks.map(task=>({
     id:task.id,title:task.title,due:task.date?`${dateLabel(task.date)} a las ${task.time}`:'—',
     completedAt:task.completedAt?dateTimeLabel(task.completedAt):'—',points:task.rewardPoints??'—',
    }))}
    columns={[{key:'title',label:'Tarea'},{key:'due',label:'Vencimiento'},{key:'completedAt',label:'Finalización'},{key:'points',label:'Puntos'}]}/>
    : <p className="muted">Este usuario no tiene tareas completadas.</p>}
   <h3>Premios registrados</h3>
   {history.awards.length>0 ? <DataTable title="Premios registrados" search={false} exportable={false} rows={history.awards}
    columns={[{key:'prize',label:'Premio'},{key:'points',label:'Meta en puntos'}]}/>
    : <p className="muted">Este usuario no tiene premios registrados.</p>}
  </Modal>}
 </Page>
}
