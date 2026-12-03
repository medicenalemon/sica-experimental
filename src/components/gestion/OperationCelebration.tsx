import { useEffect, useState } from 'react'

export default function OperationCelebration({kind}:{kind:'customer'|'invoice'}) {
 const [visible,setVisible]=useState(true)
 const customer=kind==='customer'
 useEffect(()=>{
  const timer=window.setTimeout(()=>setVisible(false),customer?5000:7000)
  return ()=>window.clearTimeout(timer)
 },[customer])
 if(!visible)return null
 return <div className={`operation-celebration operation-celebration-${kind}`} role="status">
  <div className="operation-celebration-art" aria-hidden="true">{customer?<span>🎉 🥳 🎊</span>:<><span>👷</span><span className="operation-pick">⛏️</span><span>🪨</span><span className="operation-victory">🏆</span></>}</div>
  <strong>{customer?'Felicitaciones, tienes un cliente nuevo':'Factura registrada'}</strong>
 </div>
}
