import { useEffect, useState } from 'react'
import { money } from '@/domain/constants'

export type Celebration = {kind:'customer'|'invoice'} | {kind:'collection';amount:number;points:number}

export default function OperationCelebration({celebration}:{celebration:Celebration}) {
 const [visible,setVisible]=useState(true)
 useEffect(()=>{
  const timer=window.setTimeout(()=>setVisible(false),5000)
  return ()=>window.clearTimeout(timer)
 },[])
 if(!visible)return null

 const customer=celebration.kind==='customer'
 const message=celebration.kind==='collection'?`Felicitaciones, has cobrado ${money(celebration.amount)}`:customer?'Felicitaciones, tienes un cliente nuevo':'Felicitaciones, tienes una nueva venta'
 return <div className="operation-celebration operation-celebration-centered" role="status">
  <div className="operation-celebration-art" aria-hidden="true">{customer?'🎉 🥳 🎊':'🎆 🎇 🎆'}</div>
  <strong>{message}</strong>
  {celebration.kind==='collection'&&<span>Puntos acumulados: {celebration.points}</span>}
 </div>
}
