import { uid } from './constants'
import type { Master, Session, State } from './types'

export const agendaPath = '/administracion/agenda'
export const taskRoulettePath = '/administracion/ruleta-tareas'
export const agendaRemindersPath = `${agendaPath}?vista=avisos`
export const agendaPriorities = ['Baja', 'Media', 'Alta'] as const
export type AgendaPriority = typeof agendaPriorities[number]
export const agendaColors = [
  { value:'#2563eb', label:'Azul' }, { value:'#7c3aed', label:'Violeta' },
  { value:'#db2777', label:'Rosa' }, { value:'#c2410c', label:'Naranja' },
  { value:'#047857', label:'Verde' }, { value:'#0e7490', label:'Turquesa' },
]
export const agendaReminderOptions = [
  { days: 0, label: 'El día del vencimiento' },
  { days: 1, label: '1 día antes' },
  { days: 3, label: '3 días antes' },
  { days: 7, label: '7 días antes' },
]

export interface AgendaTaskInput {
  name: string
  title: string
  description: string
  date: string
  time: string
  priority: AgendaPriority
  color: string
  reminderDays: number
  responsible: string
}

export interface AgendaTask extends AgendaTaskInput {
  id: string
  version: number
  completed: boolean
}

// The first Agenda release sent only a name and a date.
export type AgendaSaveInput = Omit<AgendaTaskInput, 'title' | 'time' | 'priority' | 'color'> &
  Partial<Pick<AgendaTaskInput, 'title' | 'time' | 'priority' | 'color'>>

function isPriority(value: unknown): value is AgendaPriority {
  return agendaPriorities.some(priority => priority === value)
}

function isColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function canManageAgendaTask(item: Master, actor: Session): boolean {
  return actor.role === 'Administrador General' || item.responsible === actor.userId
}

export function agendaTasks(state: State, actor: Session | null): AgendaTask[] {
  if (!actor) return []
  return state.masters.agenda
    .filter(item => canManageAgendaTask(item, actor))
    .map(item => ({
      id: item.id,
      version: Number(item.version || 0),
      name: String(item.name || ''),
      title: String(item.title || item.name || ''),
      description: String(item.description || ''),
      date: isCalendarDate(item.date) ? item.date : '',
      time: isTime(item.time) ? item.time : '23:59',
      priority: isPriority(item.priority) ? item.priority : 'Media',
      color: isColor(item.color) ? item.color : agendaColors[0].value,
      reminderDays: Number(item.reminderDays || 0),
      responsible: String(item.responsible || ''),
      completed: item.status === 'Completada',
    }))
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function agendaStatus(task: AgendaTask, day: string, time?: string) {
  if (task.completed) return 'Completada'
  if (isCalendarDate(task.date) && task.date < day) return 'Vencida'
  if (task.date === day) return time && task.time < time ? 'Vencida' : 'Vence hoy'
  return 'Pendiente'
}

export function hasAgendaReminder(task: AgendaTask, day: string): boolean {
  if (task.completed || !isCalendarDate(task.date)) return false
  const daysUntilDue = (Date.parse(task.date) - Date.parse(day)) / 86_400_000
  return daysUntilDue <= task.reminderDays
}

function editableTask(state: State, actor: Session, id: string, version: number): Master {
  const item = state.masters.agenda.find(task => task.id === id)
  if (!item || !canManageAgendaTask(item, actor)) {
    throw new Error('La tarea no está disponible para tu usuario.')
  }
  if (Number(item.version || 0) !== version) {
    throw new Error('La tarea cambió desde que la abriste. Volvé a abrirla para revisar los cambios.')
  }
  return item
}

export function saveAgendaTask(state: State, actor: Session, input: AgendaSaveInput, edit?: { id: string; version: number }): void {
  const current = edit === undefined ? null : editableTask(state, actor, edit.id, edit.version)
  if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 120) {
    throw new Error('Ingresá un título de hasta 120 caracteres.')
  }
  if (typeof input.description !== 'string' || input.description.length > 1000) {
    throw new Error('La descripción admite hasta 1000 caracteres.')
  }
  const title = input.title ?? String(current?.title || input.name)
  const time = input.time ?? (isTime(current?.time) ? current.time : '23:59')
  const priority = input.priority ?? (isPriority(current?.priority) ? current.priority : 'Media')
  const color = input.color ?? (isColor(current?.color) ? current.color : agendaColors[0].value)
  if (typeof title !== 'string' || title.trim().length > 120) throw new Error('El título admite hasta 120 caracteres.')
  if (!isTime(time)) throw new Error('Ingresá una hora límite válida.')
  if (!isPriority(priority)) throw new Error('Seleccioná una prioridad válida.')
  if (!isColor(color)) throw new Error('Seleccioná un color válido.')
  if (!isCalendarDate(input.date) || !agendaReminderOptions.some(option => option.days === input.reminderDays)) {
    throw new Error('Ingresá un vencimiento válido y seleccioná cuándo mostrar el recordatorio.')
  }
  if (actor.role !== 'Administrador General' && input.responsible !== actor.userId) {
    throw new Error('Tu perfil puede asignar tareas a tu propio usuario.')
  }
  if (!state.masters.users.some(user => user.id === input.responsible && (user.active || user.id === current?.responsible))) {
    throw new Error('Seleccioná un responsable activo.')
  }

  const fields = {
    name: input.name.trim(),
    title: title.trim() || input.name.trim(),
    description: input.description.trim(),
    date: input.date,
    time,
    priority,
    color,
    reminderDays: input.reminderDays,
    responsible: input.responsible,
  }
  if (current) Object.assign(current, fields, { version: Number(current.version || 0) + 1 })
  else state.masters.agenda.push({ ...fields, id: uid(), version: 1, status: 'Pendiente' })
}

export function setAgendaTaskStatus(state: State, actor: Session, id: string, version: number, completed: boolean): void {
  const task = editableTask(state, actor, id, version)
  if (typeof completed !== 'boolean') throw new Error('El estado de la tarea no es válido.')
  task.status = completed ? 'Completada' : 'Pendiente'
  task.version = version + 1
}
