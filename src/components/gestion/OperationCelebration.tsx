import { useEffect, useState } from 'react'
import { money } from '@/domain/constants'

export type Celebration = {kind:'customer'} | {kind:'invoice';earned?:number} | {kind:'collection';amount:number;points?:number;earned?:number}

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
  {celebration.kind!=='customer'&&Boolean(celebration.earned)&&<span>{celebration.kind==='invoice'?'Muy bien, has ganado':'Has ganado'} {celebration.earned} puntos</span>}
  {celebration.kind==='collection'&&celebration.points!==undefined&&<span>Puntos acumulados: {celebration.points}</span>}
 </div>
}
