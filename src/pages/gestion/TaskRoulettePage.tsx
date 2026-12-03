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

export default function TaskRoulettePage() {
 const { data, session } = useStore()
 const pending = agendaTasks(data, session).filter(task => !task.completed)
 const [spin, setSpin] = useState<{segments:ReturnType<typeof rouletteSegments>; angle:number; result:AgendaTask; spinning:boolean} | null>(null)
 const timer = useRef<number>(undefined)
 useEffect(() => () => window.clearTimeout(timer.current), [])
 const segments = spin?.spinning ? spin.segments : rouletteSegments(pending)
 const background = segments.map(({task,start,end})=>`${task.color} ${start}deg ${end}deg`).join(', ')

 function turn() {
  if (spin?.spinning || !segments.length) return
  const picked = Math.random() * 360
  const chosen = segments.find(segment => picked < segment.end) ?? segments[segments.length - 1]
  const previous = spin?.angle ?? 0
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
      <div className="task-roulette-pointer" />
      <div className="task-roulette-wheel" style={{background:`conic-gradient(${background})`,transform:`rotate(${spin?.angle ?? 0}deg)`}}>
       {segments.length <= 12 && segments.map(({task,middle}) => <span key={task.id} style={{transform:`rotate(${middle}deg) translateY(-107px) rotate(${-middle}deg)`}}>{task.title}</span>)}
      </div>
     </div>
     <button className="button" type="button" disabled={spin?.spinning} onClick={turn}>{spin?.spinning ? 'Girando…' : 'Girar la ruleta'}</button>
     <div className="task-roulette-result" role="status">
      {spin && !spin.spinning && <><strong>{spin.result.title}</strong><p>Prioridad {spin.result.priority.toLowerCase()}{spin.result.date && ` · Vence el ${dateLabel(spin.result.date)} a las ${spin.result.time}`}</p></>}
     </div>
    </div>
    <div><h2>Tareas pendientes</h2><ul className="task-roulette-list">{segments.map(({task}) => <li key={task.id}><span style={{background:task.color}} aria-hidden="true"/><strong>{task.title}</strong><small>{task.priority}</small></li>)}</ul></div>
   </div> : <p className="muted">No hay tareas pendientes para sortear.</p>}
  </Panel>
 </Page>
}
