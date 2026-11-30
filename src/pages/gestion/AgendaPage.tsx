import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bell, CalendarDays, Check, Pencil, Plus, RotateCcw } from 'lucide-react'
import { Field, Modal, Page, Panel } from '@/components/gestion/UI'
import { agendaPath, agendaReminderOptions, agendaStatus, agendaTasks, hasAgendaReminder } from '@/domain/agenda'
import type { AgendaTask, AgendaTaskInput } from '@/domain/agenda'
import { dateLabel } from '@/domain/constants'
import { useAgendaDay } from '@/hooks/useAgenda'
import { useStore } from '@/state/context'

export default function AgendaPage() {
  const { data, session, busy, transact } = useStore()
  const [params, setParams] = useSearchParams()
  const [editor, setEditor] = useState<{ defaults: AgendaTaskInput; edit?: Pick<AgendaTask, 'id' | 'version'> } | null>(null)
  const day = useAgendaDay()
  const userId = session?.userId ?? ''
  const admin = session?.role === 'Administrador General'
  const requestedScope = params.get('responsable')
  const scope = admin && (requestedScope === 'todas' || requestedScope === 'sin-responsable') ? requestedScope : 'mias'
  const users = data.masters.users
  const tasks = agendaTasks(data, session).filter(task => {
    if (scope === 'todas') return true
    if (scope === 'sin-responsable') return !task.responsible || !users.some(user => user.id === task.responsible)
    return task.responsible === userId
  })
  const pending = tasks.filter(task => !task.completed)
  const views = [
    { id: 'pendientes', label: 'Pendientes', tasks: pending, empty: 'No hay tareas pendientes.' },
    { id: 'avisos', label: 'Recordatorios', tasks: pending.filter(task => hasAgendaReminder(task, day)), empty: 'No hay recordatorios activos.' },
    { id: 'completadas', label: 'Completadas', tasks: tasks.filter(task => task.completed), empty: 'Todavía no hay tareas completadas.' },
    { id: 'todas', label: 'Todas', tasks, empty: 'Todavía no hay tareas en esta vista.' },
  ]
  const view = views.find(item => item.id === params.get('vista')) ?? views[0]
  const visible = [...view.tasks].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'es-AR'))

  function viewParams(viewId: string, owner: string) {
    const next = new URLSearchParams()
    if (viewId !== 'pendientes') next.set('vista', viewId)
    if (owner !== 'mias') next.set('responsable', owner)
    return next
  }

  function open(task?: AgendaTask) {
    setEditor(task ? { defaults: task, edit: { id: task.id, version: task.version } } : {
      defaults: { name: '', description: '', date: day, responsible: userId, reminderDays: 0 },
    })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const form = new FormData(event.currentTarget)
    const task = {
      name: String(form.get('name') ?? ''),
      date: String(form.get('date') ?? ''),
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

  return <Page title="Agenda de tareas" subtitle="Consultá tus pendientes y programá recordatorios dentro de SICA." actions={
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
        </select></Field>}
      </div>
      {visible.length ? <ul className="agenda-list">{visible.map(task => {
        const status = agendaStatus(task, day)
        const reminder = agendaReminderOptions.find(option => option.days === task.reminderDays)
        const owner = users.find(user => user.id === task.responsible)
        return <li key={task.id} className="agenda-task">
          <div className="agenda-task-content">
            <div className="agenda-task-heading"><h2>{task.name}</h2><span className="agenda-status" data-status={status}>{status}</span></div>
            {task.description && <p className="agenda-description">{task.description}</p>}
            <div className="agenda-task-meta">
              <span><CalendarDays size={15} aria-hidden="true" /> {task.date ? <>Vence el <time dateTime={task.date}>{dateLabel(task.date)}</time></> : 'Sin vencimiento'}</span>
              {!task.completed && reminder && <span><Bell size={15} aria-hidden="true" /> {reminder.label}</span>}
              {admin && scope !== 'mias' && <span>{owner ? `${owner.name}${owner.active ? '' : ' (inactivo)'}` : 'Sin responsable'}</span>}
            </div>
          </div>
          <div className="actions">
            <button className="button secondary small" type="button" disabled={busy} onClick={() => open(task)} aria-label={`Editar ${task.name}`}><Pencil size={14} /> Editar</button>
            <button className="button secondary small" type="button" disabled={busy} aria-label={`${task.completed ? 'Reabrir' : 'Completar'} ${task.name}`} onClick={() => void transact(agendaPath, 'Cambiar estado de tarea', '', { type: 'agenda.status', id: task.id, version: task.version, completed: !task.completed })}>
              {task.completed ? <><RotateCcw size={14} /> Reabrir</> : <><Check size={14} /> Completar</>}
            </button>
          </div>
        </li>
      })}</ul> : <p className="agenda-empty muted">{view.empty}</p>}
    </Panel>
    {editor && <Modal title={editor.edit ? 'Editar tarea' : 'Nueva tarea'} onClose={() => { if (!busy) setEditor(null) }}>
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="agenda-field-full"><Field label="Título"><input name="name" required maxLength={120} defaultValue={editor.defaults.name} /></Field></div>
          <Field label="Vencimiento"><input name="date" type="date" required defaultValue={editor.defaults.date} /></Field>
          <Field label="Recordatorio"><select name="reminderDays" defaultValue={editor.defaults.reminderDays}>
            {agendaReminderOptions.map(option => <option key={option.days} value={option.days}>{option.label}</option>)}
          </select></Field>
          {admin && <div className="agenda-field-full"><Field label="Responsable"><select name="responsible" required defaultValue={editor.defaults.responsible}>
            <option value="">Seleccioná un usuario</option>
            {users.filter(user => user.active || user.id === editor.defaults.responsible).map(user => <option key={user.id} value={user.id}>{user.name}{!user.active && ' (inactivo)'}</option>)}
          </select></Field></div>}
          <div className="agenda-field-full"><Field label="Descripción (opcional)"><textarea name="description" rows={3} maxLength={1000} defaultValue={editor.defaults.description} /></Field></div>
        </div>
        <div className="form-footer">
          <button type="button" className="button secondary" disabled={busy} onClick={() => setEditor(null)}>Cancelar</button>
          <button className="button" disabled={busy}>Guardar tarea</button>
        </div>
      </form>
    </Modal>}
  </Page>
}
