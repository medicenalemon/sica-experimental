import { useEffect, useReducer, useRef, useState } from 'react'
import { Clock3, Menu, Trash2 } from 'lucide-react'
import { calculatorLabel, calculatorReducer, calculatorStart } from '@/domain/calculator'
import type { CalculatorKey, CalculatorRecord } from '@/domain/calculator'
import { useStore } from '@/state/context'

const keyboard:Record<string,CalculatorKey>={'+':'+','-':'−','*':'×','/':'÷','%':'%',',':'.','.':'.',Enter:'=','=':'=',Escape:'C',Delete:'CE',Backspace:'⌫',F9:'±'}
const digits:Record<string,CalculatorKey>={'0':'0','1':'1','2':'2','3':'3','4':'4','5':'5','6':'6','7':'7','8':'8','9':'9'}
const keyNames:Partial<Record<CalculatorKey,string>>={'√':'Raíz cuadrada','x²':'Cuadrado','1/x':'Recíproco','⌫':'Borrar último dígito',CE:'Borrar entrada',C:'Borrar cálculo','±':'Cambiar signo','.':'Coma decimal','=':'Igual','×':'Multiplicar','÷':'Dividir','+':'Sumar','−':'Restar','%':'Porcentaje'}
const keys:CalculatorKey[]=['CE','C','⌫','÷','7','8','9','×','4','5','6','−','1','2','3','+','±','0','.','=']
const functions:CalculatorKey[]=['%','√','x²','1/x']
const memoryKeys:CalculatorKey[]=['MC','MR','M+','M−','MS']

function readRecord(key:string):CalculatorRecord {
 const empty:CalculatorRecord={history:[],memory:[]}
 try{
  const raw=sessionStorage.getItem(key)
  if(!raw)return empty
  const data:Partial<CalculatorRecord>=JSON.parse(raw)
  return {
   history:Array.isArray(data.history)?data.history.filter(item=>item&&typeof item.expression==='string'&&typeof item.result==='string'&&Number.isFinite(Number(item.result))).slice(0,50):[],
   memory:Array.isArray(data.memory)?data.memory.filter(Number.isFinite).slice(0,20):[],
  }
 }catch{return empty}
}

function CalculatorPanel({storageKey}:{storageKey:string}) {
 const [state,dispatch]=useReducer(calculatorReducer,storageKey,key=>calculatorStart(readRecord(key)))
 const [drawer,setDrawer]=useState<'menu'|'history'|'memory'|null>(null)
 const panel=useRef<HTMLElement>(null)
 useEffect(()=>{
  try{sessionStorage.setItem(storageKey,JSON.stringify({memory:state.memory,history:state.history}))}catch{/* El cálculo sigue disponible en la pestaña. */}
 },[storageKey,state.memory,state.history])
 useEffect(()=>{
  function handleKey(event:KeyboardEvent){
   const target=event.target instanceof HTMLElement?event.target:null
   if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||
     target?.closest('input,textarea,select,[contenteditable=true],[role=dialog],a')||event.key==='Enter'&&target?.closest('button'))return
   const key=keyboard[event.key]??digits[event.key]
   if(!key)return
   event.preventDefault()
   dispatch(key)
  }
  window.addEventListener('keydown',handleKey)
  return ()=>window.removeEventListener('keydown',handleKey)
 },[])

 function keyButton(key:CalculatorKey){
  const numeric=Object.hasOwn(digits,key)||key==='.'
  const operator=['÷','×','−','+'].some(value=>value===key)
  return <button key={key} type="button" className={key==='='?'sica-calc-equals':numeric?'sica-calc-digit':operator?'sica-calc-operator':undefined}
   aria-label={keyNames[key]} disabled={(key==='MC'||key==='MR')&&!state.memory.length}
   onClick={event=>{dispatch(key);if(event.detail>0)panel.current?.focus({preventScroll:true})}}>{key==='.'?',':key}</button>
 }

 return <section className="sica-calculator" ref={panel} tabIndex={-1} aria-label="Calculadora estándar">
  <header className="sica-calc-display">
   <div className="sica-calc-top">
    <button type="button" aria-label="Menú de calculadora" aria-expanded={drawer==='menu'} onClick={()=>setDrawer(drawer==='menu'?null:'menu')}><Menu size={17} aria-hidden="true"/></button>
    <h2>Estándar</h2>
    <button type="button" className="sica-calc-history-toggle" aria-label="Historial" aria-pressed={drawer==='history'} onClick={()=>setDrawer(drawer==='history'?null:'history')}><Clock3 size={17} aria-hidden="true"/></button>
   </div>
   <div className="sica-calc-expression">{state.expression??(state.pending?`${calculatorLabel(String(state.pending.value))} ${state.pending.operator}`:'')}</div>
   <output aria-label="Resultado" className={state.error?'sica-calc-error':state.entry.length>11?'sica-calc-long':undefined}>{state.error??calculatorLabel(state.entry)}</output>
  </header>
  {drawer==='menu'&&<nav className="sica-calc-menu" aria-label="Herramientas de cálculo">
   <button type="button" aria-current="page" onClick={()=>setDrawer(null)}>Estándar</button>
   <a href="#calculadora-porcentajes" onClick={()=>setDrawer(null)}>Cálculo de porcentajes</a>
   <a href="#calculadora-iva" onClick={()=>setDrawer(null)}>Cálculo de IVA</a>
  </nav>}
  <div className="sica-calc-memory" aria-label="Memoria">
   {memoryKeys.map(keyButton)}
   <button type="button" aria-label="Valores guardados" aria-pressed={drawer==='memory'} onClick={()=>setDrawer(drawer==='memory'?null:'memory')}>M⌄</button>
  </div>
  {(drawer==='history'||drawer==='memory')&&<div className="sica-calc-drawer">
   {drawer==='history'?<>
    <div className="sica-calc-drawer-heading"><strong>Historial</strong>
     <button type="button" aria-label="Borrar historial" disabled={!state.history.length} onClick={()=>dispatch({type:'clear-history'})}><Trash2 size={16} aria-hidden="true"/></button>
    </div>
    {state.history.length?<ul>{state.history.map((item,index)=><li key={index}><button type="button" onClick={()=>dispatch({type:'recall',value:Number(item.result)})}><small>{item.expression}</small> {calculatorLabel(item.result)}</button></li>)}</ul>:<p>No hay cálculos guardados.</p>}
   </>:<><strong>Memoria</strong>
    {state.memory.length?<ul>{state.memory.map((value,index)=><li key={index}><button type="button" onClick={()=>dispatch({type:'recall',value})}>{calculatorLabel(String(value))}</button></li>)}</ul>:<p>No hay valores en memoria.</p>}
   </>}
  </div>}
  <div className="sica-calc-functions" aria-label="Funciones">{functions.map(keyButton)}</div>
  <div className="sica-calc-keys" aria-label="Teclado numérico">{keys.map(keyButton)}</div>
 </section>
}

export default function StandardCalculator() {
 const {companyId,session}=useStore()
 const storageKey=`sica.calculator.v1:${companyId}:${session?.userId??''}`
 return <CalculatorPanel key={storageKey} storageKey={storageKey}/>
}
