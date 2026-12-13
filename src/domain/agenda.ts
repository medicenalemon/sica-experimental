import { uid } from './constants'
import type { Document, Master, Session, State } from './types'

export const agendaPath = '/administracion/agenda'
export const taskRoulettePath = '/administracion/ruleta-tareas'
export const agendaRewardsPath = '/administracion/recompensas'
export const productionTasksPath = '/produccion/tareas'
export const agendaRemindersPath = `${agendaPath}?vista=avisos`
export const agendaPriorities = [1, 2, 3, 4, 5] as const
export type AgendaPriority = typeof agendaPriorities[number]
const legacyPriorities = { Baja: 1, Media: 3, Alta: 5 } as const

export interface AgendaRewardConfig { points: number; prize: string }
export interface AgendaRewardNotice extends AgendaRewardConfig { id: string; userId: string; seen?: true }
export interface OperationReward {
  documentId: string
  reference: string
  kind: 'factura'|'cobro'
  userId: string
  recordedAt: string
  points: 5|7|10
  voided?: true
}
export const defaultAgendaReward: Readonly<AgendaRewardConfig> = { points: 50, prize: 'Chocolate' }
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
  assignedDate: string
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
  completedAt?: string
  rewardPoints?: number
}

// The first Agenda release sent only a name and a date.
export type AgendaSaveInput = Omit<AgendaTaskInput, 'title' | 'time' | 'priority' | 'color' | 'assignedDate'> &
  Partial<Pick<AgendaTaskInput, 'title' | 'time' | 'color' | 'assignedDate'>> & { priority?: AgendaPriority | keyof typeof legacyPriorities }

function readPriority(value: unknown): AgendaPriority | undefined {
  if (agendaPriorities.some(priority => priority === value)) return value as AgendaPriority
  if (typeof value === 'string' && Object.hasOwn(legacyPriorities, value)) return legacyPriorities[value as keyof typeof legacyPriorities]
}

const localAgendaTime = new Intl.DateTimeFormat('en-GB', {
  timeZone:'America/Argentina/Tucuman', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
})

export function agendaDateTime(now: Date) {
  const parts = Object.fromEntries(localAgendaTime.formatToParts(now).map(({type,value}) => [type,value]))
  return {day:`${parts.year}-${parts.month}-${parts.day}`, time:`${parts.hour}:${parts.minute}`}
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
      assignedDate: isCalendarDate(item.assignedDate) ? item.assignedDate : '',
      date: isCalendarDate(item.date) ? item.date : '',
      time: isTime(item.time) ? item.time : '23:59',
      priority: readPriority(item.priority) ?? 3,
      color: isColor(item.color) ? item.color : agendaColors[0].value,
      reminderDays: Number(item.reminderDays || 0),
      responsible: String(item.responsible || ''),
      completed: item.status === 'Completada',
      completedAt: typeof item.completedAt === 'string' ? item.completedAt : undefined,
      rewardPoints: typeof item.rewardPoints === 'number' ? item.rewardPoints : undefined,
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
  const priority = input.priority === undefined ? readPriority(current?.priority) ?? 3 : readPriority(input.priority)
  const color = input.color ?? (isColor(current?.color) ? current.color : agendaColors[0].value)
  const assignedDate = input.assignedDate ?? (isCalendarDate(current?.assignedDate) ? current.assignedDate : '')
  if (typeof title !== 'string' || title.trim().length > 120) throw new Error('El título admite hasta 120 caracteres.')
  if (!isTime(time)) throw new Error('Ingresá una hora límite válida.')
  if (priority === undefined) throw new Error('Seleccioná una prioridad del 1 al 5.')
  if (!isColor(color)) throw new Error('Seleccioná un color válido.')
  if (!isCalendarDate(input.date) || !agendaReminderOptions.some(option => option.days === input.reminderDays)) {
    throw new Error('Ingresá un vencimiento válido y seleccioná cuándo mostrar el recordatorio.')
  }
  if (assignedDate !== '' && (!isCalendarDate(assignedDate) || assignedDate > input.date)) {
    throw new Error('La fecha de asignación debe ser válida y anterior o igual al vencimiento.')
  }
  if (current?.status === 'Completada' && (current.responsible !== input.responsible ||
    current.rewardPoints!==undefined && (current.date!==input.date || current.time!==time))) {
    throw new Error('Reabrí la tarea antes de cambiar su responsable o el vencimiento evaluado.')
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
    assignedDate,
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

export function participatesInRewards(user:Master|undefined) {
  return Boolean(user?.active && user.rewardsEnabled!==false)
}

export function agendaPointsFor(state:State,userId:string) {
  const taskPoints=state.masters.agenda.reduce((total,task) => total + (task.responsible===userId && task.status==='Completada' ? Number(task.rewardPoints ?? 0) : 0),0)
  return (state.operationRewards??[]).reduce((total,entry)=>total+(entry.userId===userId&&!entry.voided?entry.points:0),taskPoints)
}

function checkRewardMilestone(state:State,userId:string) {
  const goal=state.settings.agendaReward??defaultAgendaReward
  if(participatesInRewards(state.masters.users.find(user=>user.id===userId))&&agendaPointsFor(state,userId)>=goal.points&&
    !state.agendaRewardNotices?.some(notice=>notice.userId===userId&&notice.points===goal.points&&notice.prize===goal.prize)){
    ;(state.agendaRewardNotices??=[]).push({id:uid(),userId,...goal})
  }
}

function salesRewardPoints(kind:OperationReward['kind'],total:number):OperationReward['points']|0 {
  if(kind==='factura')return 5
  if(total>100_000_000)return 10
  if(total>50_000_000)return 7
  if(total>25_000_000)return 5
  return 0
}

export function recordOperationReward(state:State,actor:Session,document:Document,now=new Date()) {
  if(document.side!=='cliente'||document.accountOnly||(document.kind!=='factura'&&document.kind!=='cobro')||
    !participatesInRewards(state.masters.users.find(user=>user.id===actor.userId))||
    state.operationRewards?.some(entry=>entry.documentId===document.id))return
  const points=salesRewardPoints(document.kind,document.total)
  if(!points)return
  ;(state.operationRewards??=[]).push({documentId:document.id,reference:document.number,kind:document.kind,userId:actor.userId,recordedAt:now.toISOString(),points})
  checkRewardMilestone(state,actor.userId)
}

export function setOperationRewardVoided(state:State,documentId:string,voided:boolean) {
  const entry=state.operationRewards?.find(item=>item.documentId===documentId)
  if(!entry)return
  if(voided)entry.voided=true
  else {delete entry.voided;checkRewardMilestone(state,entry.userId)}
}

export function agendaRewardTotals(state:State,actor:Session|null,scope:'active'|'inactive'='active') {
  if (!actor || (scope==='inactive'&&actor.role!=='Administrador General')) return []
  return state.masters.users.filter(user=>participatesInRewards(user)===(scope==='active') && (user.id===actor.userId||actor.role==='Administrador General'))
    .map(user=>({id:user.id,name:String(user.name),points:agendaPointsFor(state,user.id)}))
    .sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name,'es-AR'))
}

export function inactiveAgendaRewardHistory(state:State,actor:Session|null,userId:string) {
  if (actor?.role!=='Administrador General') return null
  if(participatesInRewards(state.masters.users.find(item=>item.id===userId)))return null
  return agendaRewardHistory(state,actor,userId)
}

export function agendaRewardHistory(state:State,actor:Session|null,userId:string) {
  if(!actor||(actor.role!=='Administrador General'&&actor.userId!==userId))return null
  const user=state.masters.users.find(item=>item.id===userId)
  if (!user) return null
  const tasks=agendaTasks(state,actor).filter(task=>task.responsible===userId&&task.completed)
    .sort((a,b)=>(b.completedAt??'').localeCompare(a.completedAt??'') || b.date.localeCompare(a.date) || a.title.localeCompare(b.title,'es-AR'))
  const awards=(state.agendaRewardNotices??[]).filter(notice=>notice.userId===userId)
  const operations=(state.operationRewards??[]).filter(item=>item.userId===userId).sort((a,b)=>b.recordedAt.localeCompare(a.recordedAt))
  return {name:String(user.name),points:agendaPointsFor(state,userId),tasks,awards,operations}
}

export function setAgendaTaskStatus(state: State, actor: Session, id: string, version: number, completed: boolean, fulfilled?: boolean, now = new Date()): void {
  const task = editableTask(state, actor, id, version)
  if (typeof completed !== 'boolean' || (fulfilled !== undefined && (!completed || typeof fulfilled !== 'boolean'))) throw new Error('El estado de la tarea no es válido.')
  if ((task.status === 'Completada') === completed) throw new Error('La tarea ya tiene ese estado.')
  task.status = completed ? 'Completada' : 'Pendiente'
  task.version = version + 1
  if (!completed) {
    delete task.completedAt
    delete task.rewardPoints
    return
  }
  task.completedAt = now.toISOString()
  const userId = String(task.responsible || '')
  if (fulfilled === undefined||!participatesInRewards(state.masters.users.find(user=>user.id===userId))) return
  const {day,time} = agendaDateTime(now)
  const onTime = isCalendarDate(task.date) && (day < task.date || (day === task.date && time <= (isTime(task.time) ? task.time : '23:59')))
  task.rewardPoints = fulfilled ? (onTime ? 10 : 5) : 0
  if(task.rewardPoints>0)checkRewardMilestone(state,userId)
}

export function acknowledgeAgendaReward(state:State,actor:Session,id:string) {
  const notice=state.agendaRewardNotices?.find(item=>item.id===id&&item.userId===actor.userId&&!item.seen)
  if (!notice) throw new Error('El aviso de recompensa no está disponible para tu usuario.')
  notice.seen=true
}

export function validateAgendaRewardConfig(config:AgendaRewardConfig) {
  if (!config || !Number.isSafeInteger(config.points) || config.points<1 || typeof config.prize!=='string' ||
    !config.prize.trim() || config.prize.length>100) throw new Error('Ingresá una meta en puntos enteros y un premio de hasta 100 caracteres.')
}

export function validateAgendaRewards(state:State) {
  if(state.masters.users.some(user=>user.rewardsEnabled!==undefined&&typeof user.rewardsEnabled!=='boolean'))throw new Error('La adhesión a recompensas es inválida.')
  if(state.operationRewards!==undefined){
    if(!Array.isArray(state.operationRewards))throw new Error('El historial de puntos por operación es inválido.')
    const documents=new Map(state.documents.map(document=>[document.id,document]))
    const ids=new Set<string>()
    for(const entry of state.operationRewards){
      const document=documents.get(entry?.documentId)
      if(!entry||typeof entry.documentId!=='string'||!entry.documentId||ids.has(entry.documentId)||typeof entry.userId!=='string'||!entry.userId||
        typeof entry.reference!=='string'||!entry.reference||typeof entry.recordedAt!=='string'||!Number.isFinite(Date.parse(entry.recordedAt))||
        (entry.kind!=='factura'&&entry.kind!=='cobro')||![5,7,10].includes(entry.points)||entry.kind==='factura'&&entry.points!==5||
        (entry.voided===true?Boolean(document):entry.voided!==undefined||!document||document.side!=='cliente'||document.accountOnly||
          document.kind!==entry.kind||document.number!==entry.reference||salesRewardPoints(entry.kind,document.total)!==entry.points)){
        throw new Error('El historial de puntos por operación es inválido.')
      }
      ids.add(entry.documentId)
    }
  }
  if (state.settings.agendaReward!==undefined) validateAgendaRewardConfig(state.settings.agendaReward)
  if (state.agendaRewardNotices!==undefined) {
    if (!Array.isArray(state.agendaRewardNotices)) throw new Error('El historial de recompensas es inválido.')
    const ids=new Set<string>()
    for (const notice of state.agendaRewardNotices) {
      validateAgendaRewardConfig(notice)
      if (typeof notice.id!=='string'||!notice.id||ids.has(notice.id)||typeof notice.userId!=='string'||!notice.userId||
        (notice.seen!==undefined&&notice.seen!==true)) throw new Error('El historial de recompensas es inválido.')
      ids.add(notice.id)
    }
  }
  for (const task of state.masters.agenda) {
    if (task.assignedDate!==undefined&&task.assignedDate!==''&&(!isCalendarDate(task.assignedDate)||!isCalendarDate(task.date)||task.assignedDate>task.date)) {
      throw new Error('La fecha de asignación de una tarea es inválida.')
    }
    if (task.completedAt!==undefined&&(task.status!=='Completada'||typeof task.completedAt!=='string'||!Number.isFinite(Date.parse(task.completedAt))) ||
      task.rewardPoints!==undefined&&(![0,5,10].some(points=>points===task.rewardPoints)||!task.completedAt)) {
      throw new Error('El puntaje de una tarea es inválido.')
    }
  }
}
