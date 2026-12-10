import { useEffect, useState } from 'react'

export default function OperationCelebration({kind,animationId}:{kind:'customer'|'invoice';animationId?:string}) {
 const [visible,setVisible]=useState(true)
 const customer=kind==='customer'
 const [ready,setReady]=useState(customer)
 const [failed,setFailed]=useState(false)
 useEffect(()=>{
  if(!ready)return
  const timer=window.setTimeout(()=>setVisible(false),customer?5000:7000)
  return ()=>window.clearTimeout(timer)
 },[customer,ready])
 if(!visible)return null
 const poster='/animations/factura-registrada.webp'
 const animation=`/animations/factura-registrada.gif${animationId?`?factura=${encodeURIComponent(animationId)}`:''}`
 return <div className={`operation-celebration operation-celebration-${kind}`} role="status" hidden={!ready}>
  {customer?<div className="operation-celebration-art" aria-hidden="true">🎉 🥳 🎊</div>:<picture>
   <source media="(prefers-reduced-motion: reduce)" srcSet={poster}/>
   <img src={failed?poster:animation} width={160} height={160} alt="" onLoad={()=>setReady(true)} onError={()=>{setFailed(true);setReady(true)}}/>
  </picture>}
  <strong>{customer?'Felicitaciones, tienes un cliente nuevo':'Factura registrada'}</strong>
 </div>
}
