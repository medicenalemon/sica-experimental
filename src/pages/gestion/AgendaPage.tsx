import DateInput from '@/components/shared/DateInput'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bell, CalendarDays, Check, Pencil, Plus, RotateCcw } from 'lucide-react'
import { Field, Modal, Page, Panel } from '@/components/gestion/UI'
import { agendaColors, agendaPath, agendaPriorities, agendaReminderOptions, agendaStatus, agendaTasks, hasAgendaReminder } from '@/domain/agenda'
import type { AgendaTask, AgendaTaskInput } from '@/domain/agenda'
import { dateLabel } from '@/domain/constants'
import { useAgendaClock } from '@/hooks/useAgenda'
import { useStore } from '@/state/context'

export default function AgendaPage() {
  const { data, session, busy, transact } = useStore()
  const [params, setParams] = useSearchParams()
  const [editor, setEditor] = useState<{ defaults: AgendaTaskInput; edit?: Pick<AgendaTask, 'id' | 'version'> } | null>(null)
  const [completion, setCompletion] = useState<AgendaTask | null>(null)
  const [query, setQuery] = useState('')
  const [priority, setPriority] = useState('')
  const [from, setFrom] = useState('')
  const [through, setThrough] = useState('')
  const { day, time } = useAgendaClock()
  const userId = session?.userId ?? ''
  const admin = session?.role === 'Administrador General'
  const requestedScope = params.get('responsable')
  const users = data.masters.users
  const scope = admin && requestedScope && (requestedScope === 'todas' || requestedScope === 'sin-responsable' || users.some(user => user.id === requestedScope)) ? requestedScope : 'mias'
  const tasks = agendaTasks(data, session).filter(task => {
    if (scope === 'todas') return true
    if (scope === 'sin-responsable') return !task.responsible || !users.some(user => user.id === task.responsible)
    return task.responsible === (scope === 'mias' ? userId : scope)
  })
  const pending = tasks.filter(task => !task.completed)
  const views = [
    { id: 'pendientes', label: 'Pendientes', tasks: pending, empty: 'No hay tareas pendientes.' },
    { id: 'avisos', label: 'Recordatorios', tasks: pending.filter(task => hasAgendaReminder(task, day)), empty: 'No hay recordatorios activos.' },
    { id: 'completadas', label: 'Completadas', tasks: tasks.filter(task => task.completed), empty: 'Todavía no hay tareas completadas.' },
    { id: 'todas', label: 'Todas', tasks, empty: 'Todavía no hay tareas en esta vista.' },
  ]
  const view = views.find(item => item.id === params.get('vista')) ?? views[0]
  const search = query.trim().toLocaleLowerCase('es-AR')
  const visible = view.tasks.filter(task =>
    (!search || [task.name, task.title, task.description].some(value => value.toLocaleLowerCase('es-AR').includes(search))) &&
    (!priority || task.priority === Number(priority)) && (!from || task.date >= from) && (!through || !!task.date && task.date <= through),
  ).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.name.localeCompare(b.name, 'es-AR'))

  function viewParams(viewId: string, owner: string) {
    const next = new URLSearchParams()
    if (viewId !== 'pendientes') next.set('vista', viewId)
    if (owner !== 'mias') next.set('responsable', owner)
    return next
  }

  function open(task?: AgendaTask) {
    setEditor(task ? { defaults: task, edit: { id: task.id, version: task.version } } : {
      defaults: { name: '', title: '', description: '', assignedDate: day, date: day, time: '23:59', priority: 3, color: agendaColors[data.masters.agenda.length % agendaColors.length].value, responsible: userId, reminderDays: 0 },
    })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    const priority = agendaPriorities.find(value => String(value) === form.get('priority')) ?? 3
    const task = {
      name: editor.defaults.name !== editor.defaults.title ? editor.defaults.name || title : title,
      title,
      assignedDate: String(form.get('assignedDate') ?? ''),
      date: String(form.get('date') ?? ''),
      time: String(form.get('time') ?? ''),
      priority,
      color: String(form.get('color') ?? ''),
      reminderDays: Number(form.get('reminderDays')),
      responsible: admin ? String(form.get('responsible') ?? '') : userId,
      description: String(form.get('description') ?? ''),
    }
    const ok = await transact(agendaPath, 'Guardar tarea', '', { type: 'agenda.save', task, edit: editor.edit })
    if (ok) {
      if (!editor.edit) setParams(viewParams('pendientes', task.responsible === userId ? 'mias' : 'todas'))
      setEditor(null)
    }
  }

  async function completeTask(fulfilled:boolean) {
    if (!completion) return
    if (await transact(agendaPath, 'Completar tarea', '', {type:'agenda.status', id:completion.id, version:completion.version, completed:true, fulfilled})) {
      setCompletion(null)
    }
  }

  return <Page title="Asignación de tareas" subtitle="Asigná tareas, consultá pendientes y programá recordatorios dentro de SICA." actions={
    <button className="button" disabled={busy} onClick={() => open()}><Plus size={16} /> Nueva tarea</button>
  }>
    <Panel>
      <div className="agenda-toolbar">
        <nav className="agenda-views" aria-label="Vistas de la agenda">
          {views.map(item => <Link key={item.id} className="agenda-view" aria-current={view.id === item.id ? 'page' : undefined} to={{ pathname: agendaPath, search: viewParams(item.id, scope).toString() }}>
            {item.label} <span>{item.tasks.length}</span>
          </Link>)}
        </nav>
        {admin && <Field label="Mostrar tareas de"><select value={scope} onChange={event => setParams(viewParams(view.id, event.target.value))}>
          <option value="mias">Mi usuario</option>
          <option value="todas">Todos los responsables</option>
          <option value="sin-responsable">Sin responsable</option>
          {users.filter(user => user.id !== userId).map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
        </select></Field>}
      </div>
      <div className="agenda-filters">
        <Field label="Buscar tareas"><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></Field>
        <Field label="Prioridad"><select value={priority} onChange={event => setPriority(event.target.value)}>
          <option value="">Todas</option>{agendaPriorities.map(value => <option key={value}>{value}</option>)}
        </select></Field>
        <Field label="Vence desde"><DateInput value={from} onChange={event => setFrom(event.target.value)} /></Field>
        <Field label="Vence hasta"><DateInput value={through} onChange={event => setThrough(event.target.value)} /></Field>
      </div>
      {visible.length ? <ul className="agenda-list">{visible.map(task => {
        const status = agendaStatus(task, day, time)
        const reminder = agendaReminderOptions.find(option => option.days === task.reminderDays)
        const owner = users.find(user => user.id === task.responsible)
        return <li key={task.id} className="agenda-task" style={{borderInlineStart:`4px solid ${task.color}`}}>
          <div className="agenda-task-content">
            <div className="agenda-task-heading"><h2>{task.title}</h2><span className="agenda-status" data-status={status}>{status}</span></div>
            {task.name !== task.title && <div className="muted">{task.name}</div>}
            {task.description && <p className="agenda-description">{task.description}</p>}
            <div className="agenda-task-meta">
              {task.assignedDate && <span>Asignada el <time dateTime={task.assignedDate}>{dateLabel(task.assignedDate)}</time></span>}
              <span><CalendarDays size={15} aria-hidden="true" /> {task.date ? <>Vence el <time dateTime={`${task.date}T${task.time}`}>{dateLabel(task.date)} a las {task.time}</time></> : 'Sin vencimiento'}</span>
              <span>Prioridad {task.priority}</span>
              {!task.completed && reminder && <span><Bell size={15} aria-hidden="true" /> {reminder.label}</span>}
              <span>{owner ? `${owner.name}${owner.active ? '' : ' (inactivo)'}` : 'Sin responsable'}</span>
              {task.rewardPoints!==undefined&&<span>{task.rewardPoints} puntos</span>}
            </div>
          </div>
          <div className="actions">
            <button className="button secondary small" type="button" disabled={busy} onClick={() => open(task)} aria-label={`Editar ${task.name}`}><Pencil size={14} /> Editar</button>
            <button className="button secondary small" type="button" disabled={busy} aria-label={`${task.completed ? 'Reabrir' : 'Completar'} ${task.title}`} onClick={() => {
              if (task.completed) void transact(agendaPath, 'Reabrir tarea', '', { type: 'agenda.status', id: task.id, version: task.version, completed: false })
              else setCompletion(task)
            }}>
              {task.completed ? <><RotateCcw size={14} /> Reabrir</> : <><Check size={14} /> Completar</>}
            </button>
          </div>
        </li>
      })}</ul> : <p className="agenda-empty muted">{view.tasks.length ? 'No hay tareas que coincidan con los filtros.' : view.empty}</p>}
    </Panel>
    {editor && <Modal title={editor.edit ? 'Editar tarea' : 'Nueva tarea'} onClose={() => { if (!busy) setEditor(null) }}>
      <form onSubmit={save}>
        <div className="form-grid">
          <Field label="Título"><input name="title" required maxLength={120} defaultValue={editor.defaults.title} /></Field>
          <Field label="Fecha de asignación"><DateInput name="assignedDate" required={!editor.edit||!!editor.defaults.assignedDate} defaultValue={editor.defaults.assignedDate} /></Field>
          <Field label="Fecha de vencimiento"><DateInput name="date" required defaultValue={editor.defaults.date} /></Field>
          <Field label="Hora de vencimiento"><input name="time" type="time" required defaultValue={editor.defaults.time} /></Field>
          <Field label="Prioridad"><select name="priority" defaultValue={editor.defaults.priority}>{agendaPriorities.map(value => <option key={value}>{value}</option>)}</select></Field>
          <Field label="Color"><input name="color" type="color" defaultValue={editor.defaults.color} /></Field>
          <Field label="Recordatorio"><select name="reminderDays" defaultValue={editor.defaults.reminderDays}>
            {agendaReminderOptions.map(option => <option key={option.days} value={option.days}>{option.label}</option>)}
          </select></Field>
          {admin ? <div className="agenda-field-full"><Field label="Responsable"><select name="responsible" required defaultValue={editor.defaults.responsible}>
            <option value="">Seleccioná un usuario</option>
            {users.filter(user => user.active || user.id === editor.defaults.responsible).map(user => <option key={user.id} value={user.id}>{user.name}{!user.active && ' (inactivo)'}</option>)}
          </select></Field></div> : <Field label="Responsable"><input value={session?.name ?? ''} readOnly /></Field>}
          <div className="agenda-field-full"><Field label="Descripción de tarea"><textarea name="description" rows={3} maxLength={1000} defaultValue={editor.defaults.description} /></Field></div>
          <div className="agenda-field-full"><strong>Sistema de recompensas</strong><p className="muted">Si el responsable está adherido, completar la tarea suma 10 puntos en plazo y 5 fuera de plazo. Si no se cumple la consigna, el puntaje es 0.</p></div>
        </div>
        <div className="form-footer">
          <button type="button" className="button secondary" disabled={busy} onClick={() => setEditor(null)}>Cancelar</button>
          <button className="button" disabled={busy}>Guardar tarea</button>
        </div>
      </form>
    </Modal>}
    {completion&&<Modal title="Confirmar cumplimiento" onClose={()=>{if(!busy)setCompletion(null)}}>
      <p>¿Se cumplió la consigna de «{completion.title}»?</p>
      <div className="form-footer">
        <button type="button" className="button secondary" disabled={busy} onClick={()=>setCompletion(null)}>Cancelar</button>
        <button type="button" className="button secondary" disabled={busy} onClick={()=>void completeTask(false)}>No se cumplió</button>
        <button type="button" className="button" disabled={busy} onClick={()=>void completeTask(true)}>Sí, se cumplió</button>
      </div>
    </Modal>}
  </Page>
}
