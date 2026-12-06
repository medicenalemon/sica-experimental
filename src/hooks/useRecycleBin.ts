import { useEffect, useState } from 'react'
import { activeRecycleEntries, expiredRecycleEntriesForUser, recycleEntryExpiresAt } from '@/domain/recycle-bin'
import { useStore } from '@/state/context'

export function useRecycleBin() {
 const { data, session } = useStore()
 const [, setTick] = useState(0)
 const now = Date.now()
 const entries = activeRecycleEntries(data, session, now)
 const nextExpiration = entries.reduce((next, entry) => Math.min(next, recycleEntryExpiresAt(entry)), Infinity)

 useEffect(() => {
  if (!Number.isFinite(nextExpiration)) return
  const timer = window.setTimeout(() => setTick(tick => tick + 1), Math.max(0, nextExpiration - Date.now()))
  return () => window.clearTimeout(timer)
 }, [nextExpiration])

 return { entries, needsCleanup: data.recycleBinNeedsCleanup || expiredRecycleEntriesForUser(data, session, now) }
}
