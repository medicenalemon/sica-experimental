import { useEffect, useState } from 'react'
import { agendaTasks, hasAgendaReminder } from '@/domain/agenda'
import { today } from '@/domain/constants'
import { useStore } from '@/state/context'

export function useAgendaDay() {
  const [day, setDay] = useState(today)

  useEffect(() => {
    const updateDay = () => setDay(today())
    const timer = window.setInterval(updateDay, 30_000)
    document.addEventListener('visibilitychange', updateDay)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', updateDay)
    }
  }, [])

  return day
}

export function useMyAgendaCounts() {
  const { data, session } = useStore()
  const day = useAgendaDay()
  const pending = agendaTasks(data, session).filter(task => task.responsible === session?.userId && !task.completed)
  return { pending: pending.length, reminders: pending.filter(task => hasAgendaReminder(task, day)).length }
}
