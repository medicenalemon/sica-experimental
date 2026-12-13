import { useEffect, useRef, useState } from 'react'
import { agendaRewardsPath, participatesInRewards } from '@/domain/agenda'
import type { AgendaRewardNotice } from '@/domain/agenda'
import { useStore } from '@/state/context'

function RewardNotice({notice}:{notice:AgendaRewardNotice}) {
 const {busy,revision,transact} = useStore()
 const [expired,setExpired] = useState(false)
 const attempted=useRef<number|null>(null)

 useEffect(()=>{
  const timer=window.setTimeout(()=>setExpired(true),5000)
  return ()=>window.clearTimeout(timer)
 },[])

 useEffect(()=>{
  if (!expired||busy||attempted.current===revision) return
  attempted.current=revision
  void transact(agendaRewardsPath,'Registrar aviso de recompensa','',{type:'agenda.reward-seen',id:notice.id})
 },[expired,busy,revision,notice.id,transact])

 if (expired) return null
 return <aside className="operation-celebration agenda-reward-celebration" role="status">
  <div className="operation-celebration-art" aria-hidden="true">🍫 🍫 🍫 🍫 🍫 🍫</div>
  <strong>Felicitaciones por tus tareas realizadas, te mereces un premio</strong>
  <span>{notice.prize} · {notice.points} puntos</span>
 </aside>
}

export default function AgendaRewardCelebration() {
 const {data,session} = useStore()
 if(!participatesInRewards(data.masters.users.find(user=>user.id===session?.userId)))return null
 const notice=data.agendaRewardNotices?.find(item=>item.userId===session?.userId&&!item.seen)
 return notice?<RewardNotice key={notice.id} notice={notice}/>:null
}
