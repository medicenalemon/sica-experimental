import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Page, Panel } from '@/components/gestion/UI'
import { agendaPath, agendaTasks } from '@/domain/agenda'
import type { AgendaPriority, AgendaTask } from '@/domain/agenda'
import { dateLabel } from '@/domain/constants'
import { useStore } from '@/state/context'

const weights: Record<AgendaPriority, number> = { Baja: 1, Media: 2, Alta: 3 }
const duration = 2800

function rouletteSegments(tasks: AgendaTask[]) {
 const total = tasks.reduce((sum, task) => sum + weights[task.priority], 0)
 let offset = 0
 return tasks.map(task => {
  const start = offset / total * 360
  offset += weights[task.priority]
  const end = offset / total * 360
  return {task, start, end, middle: (start + end) / 2}
 })
}

function markerTextColor(color:string) {
 const [red,green,blue]=[1,3,5].map(index=>{
  const channel=parseInt(color.slice(index,index+2),16)/255
  return channel<=0.04045?channel/12.92:((channel+0.055)/1.055)**2.4
 })
 return red*0.2126+green*0.7152+blue*0.0722>0.179?'#000':'#fff'
}

export default function TaskRoulettePage() {
 const { data, session } = useStore()
 const pending = agendaTasks(data, session).filter(task => !task.completed)
 const [spin, setSpin] = useState<{segments:ReturnType<typeof rouletteSegments>; angle:number; result:AgendaTask; spinning:boolean} | null>(null)
 const timer = useRef<number>(undefined)
 useEffect(() => () => window.clearTimeout(timer.current), [])
 const sameTasks=spin?.segments.length===pending.length&&spin.segments.every(({task},index)=>task.id===pending[index].id&&task.version===pending[index].version)
 const displayedSpin=spin?.spinning||sameTasks?spin:null
 const selectedTask=displayedSpin&&!displayedSpin.spinning?displayedSpin.result:null
 const segments = displayedSpin?.segments ?? rouletteSegments(pending)
 const background = segments.map(({task,start,end})=>`${task.color} ${start}deg ${end}deg`).join(', ')

 function turn() {
  if (spin?.spinning || !segments.length) return
  const picked = Math.random() * 360
  const chosen = segments.find(segment => picked < segment.end) ?? segments[segments.length - 1]
  const previous = displayedSpin?.angle ?? 0
  const angle = previous - (previous % 360) + 360 * 5 + (360 - chosen.middle)
  const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  setSpin({segments, angle, result:chosen.task, spinning:motion})
  if (motion) timer.current = window.setTimeout(() => setSpin(current => current && {...current,spinning:false}), duration)
 }

 return <Page title="Ruleta de tareas" actions={<Link className="button secondary" to={agendaPath}>Abrir Agenda</Link>}>
  <Panel>
   {segments.length ? <div className="task-roulette">
    <div className="task-roulette-game">
     <div className="task-roulette-frame" aria-hidden="true">
      <div className="task-roulette-pointer" style={{borderTopColor:selectedTask?.color}} />
      <div className="task-roulette-wheel" style={{background:`conic-gradient(${background})`,transform:`rotate(${displayedSpin?.angle ?? 0}deg)`}}>
       {segments.length <= 12 && segments.map(({task,middle},index) => <span key={task.id} style={{transform:`rotate(${middle}deg) translateY(-107px) rotate(${-middle}deg)`}}>{index+1}. {task.title}</span>)}
      </div>
     </div>
     <button className="button" type="button" disabled={spin?.spinning} onClick={turn}>{spin?.spinning ? 'Girando…' : 'Girar la ruleta'}</button>
     <div className="task-roulette-result" role="status">
      {selectedTask&&<><strong>{selectedTask.title}</strong><p>Prioridad {selectedTask.priority.toLowerCase()}{selectedTask.date&&` · Vence el ${dateLabel(selectedTask.date)} a las ${selectedTask.time}`}</p></>}
     </div>
    </div>
    <div><h2>Tareas pendientes</h2><ol className="task-roulette-list">{segments.map(({task},index)=><li key={task.id}>
     <span className="task-roulette-marker" style={{background:task.color,color:markerTextColor(task.color)}}>{index+1}</span>
     <strong>{task.title}</strong><small>{task.priority}</small>
    </li>)}</ol></div>
   </div> : <p className="muted">No hay tareas pendientes para sortear.</p>}
  </Panel>
 </Page>
}
