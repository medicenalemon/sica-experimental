import { Link, useSearchParams } from 'react-router-dom'
import { DataTable, Metric, Modal, Page, Panel } from '@/components/gestion/UI'
import { agendaPointsFor, agendaRewardTotals, agendaRewardsPath, defaultAgendaReward, inactiveAgendaRewardHistory, participatesInRewards } from '@/domain/agenda'
import type { OperationReward } from '@/domain/agenda'
import { dateLabel, dateTimeLabel } from '@/domain/constants'
import { useStore } from '@/state/context'

function RewardOperations({operations}:{operations:OperationReward[]}) {
 return operations.length?<DataTable title="Puntos por ventas y cobros" search={false} exportable={false}
  rows={operations.map(entry=>({id:entry.documentId,reference:entry.reference,kind:entry.kind==='factura'?'Venta':'Cobro',date:dateTimeLabel(entry.recordedAt),points:entry.points,status:entry.voided?'Baja':'Vigente'}))}
  columns={[{key:'date',label:'Fecha'},{key:'reference',label:'Comprobante'},{key:'kind',label:'Operación'},{key:'points',label:'Puntos'},{key:'status',label:'Estado'}]}/>
  :<p className="muted">Todavía no hay puntos por ventas o cobros.</p>
}

export default function AgendaRewardsPage() {
 const {data,session} = useStore()
 const [params,setParams] = useSearchParams()
 const admin = session?.role==='Administrador General'
 const inactive = admin && params.get('vista')==='inactivos'
 const userId = params.get('usuario') ?? ''
 const goal = data.settings.agendaReward ?? defaultAgendaReward
 const totals = agendaRewardTotals(data,session)
 const currentUser = data.masters.users.find(user=>user.id===session?.userId)
 const myOperations = (data.operationRewards??[]).filter(entry=>entry.userId===session?.userId).sort((a,b)=>b.recordedAt.localeCompare(a.recordedAt))
 const inactiveTotals = inactive ? agendaRewardTotals(data,session,'inactive') : []
 const history = inactive && userId ? inactiveAgendaRewardHistory(data,session,userId) : null
 const scoreColumns = [{key:'name',label:'Empleado'}, {key:'points',label:'Puntos acumulados'}]

 return <Page title="Sistema de recompensas" subtitle="Consultá los puntos de tareas, ventas y cobros.">
  <div className="metrics-grid">
   <Metric label="Mis puntos" value={currentUser?agendaPointsFor(data,currentUser.id):0} detail={currentUser&&!participatesInRewards(currentUser)?'Sin adhesión al sistema':undefined}/>
   <Metric label="Meta" value={`${goal.points} puntos`} detail={goal.prize}/>
  </div>
  {admin&&<>
   <nav className="agenda-views" aria-label="Vistas de recompensas">
    <Link className="agenda-view" to={agendaRewardsPath} aria-current={!inactive?'page':undefined}>Usuarios activos</Link>
    <Link className="agenda-view" to={`${agendaRewardsPath}?vista=inactivos`} aria-current={inactive?'page':undefined}>Historial de inactivos y sin adhesión</Link>
   </nav>
   {inactive ? (inactiveTotals.length ? <DataTable title="Usuarios inactivos y sin adhesión" rows={inactiveTotals} search={false} exportable={false} columns={[
    ...scoreColumns, {key:'history',label:'Historial',render:row=><Link className="button secondary small"
     to={{pathname:agendaRewardsPath,search:new URLSearchParams({vista:'inactivos',usuario:String(row.id)}).toString()}}
     aria-label={`Ver historial de ${row.name}`}>Ver historial</Link>},
   ]}/> : <Panel title="Usuarios inactivos y sin adhesión"><p className="muted">No hay usuarios inactivos ni sin adhesión.</p></Panel>)
   : <DataTable title="Puntaje por empleado" rows={totals} search={false} exportable={false} columns={scoreColumns}/>}
  </>}
  {!inactive&&<Panel title="Mis ventas y cobros"><RewardOperations operations={myOperations}/></Panel>}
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
   <h3>Puntos por ventas y cobros</h3>
   <RewardOperations operations={history.operations}/>
   <h3>Premios registrados</h3>
   {history.awards.length>0 ? <DataTable title="Premios registrados" search={false} exportable={false} rows={history.awards}
    columns={[{key:'prize',label:'Premio'},{key:'points',label:'Meta en puntos'}]}/>
    : <p className="muted">Este usuario no tiene premios registrados.</p>}
  </Modal>}
 </Page>
}
