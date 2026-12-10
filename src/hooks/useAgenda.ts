import { useEffect, useState } from 'react'
import { agendaDateTime, agendaTasks, hasAgendaReminder } from '@/domain/agenda'
import { useStore } from '@/state/context'

export function useAgendaClock() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const updateDay = () => setNow(new Date())
    const timer = window.setInterval(updateDay, 30_000)
    document.addEventListener('visibilitychange', updateDay)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', updateDay)
    }
  }, [])

  return agendaDateTime(now)
}

export function useMyAgendaCounts() {
  const { data, session } = useStore()
  const { day } = useAgendaClock()
  const pending = agendaTasks(data, session).filter(task => task.responsible === session?.userId && !task.completed)
  return { pending: pending.length, reminders: pending.filter(task => hasAgendaReminder(task, day)).length }
}
