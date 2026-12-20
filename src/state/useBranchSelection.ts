import { useMemo, useState } from 'react'
import type { Master } from '@/domain/types'

// A branch is a view preference for this tab, separate from company sign-in.
export function useBranchSelection(mode: string, company: string, user: string | undefined, branches: Master[]) {
 const key = user ? 'sica.branch.v1:' + JSON.stringify([mode, company, user]) : ''
 const cached = useMemo(() => {
  try { return key && sessionStorage.getItem(key) || 'all' }
  catch { return 'all' }
 }, [key])
 const [selection, select] = useState({ key: '', id: 'all' })
 const active = (id: string) => branches.some(item => item.active && item.id === id)
 const preferred = selection.key === key ? selection.id : cached
 const branch = active(preferred) ? preferred : 'all'
 function setBranch(id: string) {
  if (!key || (id !== 'all' && !active(id))) return
  select({ key, id })
  try { sessionStorage.setItem(key, id) }
  catch { /* The selection still works until this tab is reloaded. */ }
 }
 return { branch, setBranch }
}
