export type BinaryOperator='+'|'−'|'×'|'÷'
type UnaryOperator='%'|'√'|'x²'|'1/x'
export type CalculatorKey=BinaryOperator|UnaryOperator|'='|'.'|'±'|'CE'|'C'|'⌫'|'MC'|'MR'|'M+'|'M−'|'MS'|'0'|'1'|'2'|'3'|'4'|'5'|'6'|'7'|'8'|'9'

export interface Calculation { expression:string; result:string }
export interface CalculatorRecord { memory:number[]; history:Calculation[] }
interface Operand { value:number; operator:BinaryOperator }
interface CalculatorState extends CalculatorRecord {
 entry:string
 mode:'entry'|'waiting'|'result'|'error'
 pending?:Operand
 repeat?:Operand
 expression?:string
 error?:string
}

export type CalculatorAction=CalculatorKey|{type:'recall';value:number}|{type:'clear-history'}
export const calculatorStart=(record:CalculatorRecord={memory:[],history:[]}):CalculatorState=>({...record,entry:'0',mode:'entry'})
const numberText=(value:number)=>String(Number(value.toPrecision(14)))
export const calculatorLabel=(value:string)=>value.replace('.',',')

function binaryValue(operator:BinaryOperator,left:number,right:number) {
 if(operator==='+')return left+right
 if(operator==='−')return left-right
 if(operator==='×')return left*right
 return left/right
}

function result(state:CalculatorState,value:number,expression:string,message='Resultado fuera de rango'):CalculatorState {
 if(!Number.isFinite(value))return {...state,mode:'error',error:message,expression,pending:undefined,repeat:undefined}
 const entry=numberText(value)
 return {...state,entry,mode:'result',expression,error:undefined,history:[{expression,result:entry},...state.history].slice(0,50)}
}

function calculate(state:CalculatorState,left:number,right:number,operator:BinaryOperator) {
 return result(state,binaryValue(operator,left,right),`${calculatorLabel(numberText(left))} ${operator} ${calculatorLabel(numberText(right))} =`,operator==='÷'&&right===0?'No se puede dividir por cero':undefined)
}

function enter(state:CalculatorState,entry:string):CalculatorState {
 return {...state,entry,mode:'entry',repeat:undefined,error:undefined,expression:undefined}
}

export function calculatorReducer(state:CalculatorState,action:CalculatorAction):CalculatorState {
 if(typeof action!=='string')return action.type==='clear-history'?{...state,history:[]}:enter(state,numberText(action.value))
 if(action==='C')return calculatorStart({memory:state.memory,history:state.history})
 if(action==='CE')return enter(state,'0')
 if(action==='MC')return {...state,memory:[]}
 if(action==='MR')return state.memory.length?enter(state,numberText(state.memory[0])):state
 if(action==='.'||/^\d$/.test(action)){
  const entry=state.mode==='entry'&&!/[eE]/.test(state.entry)?state.entry:'0'
  if(action==='.')return entry.includes('.')?state:enter(state,`${entry}.`)
  if(entry.replace(/\D/g,'').length>=14)return state
  return enter(state,entry==='0'||entry==='-0'?`${entry.startsWith('-')?'-':''}${action}`:`${entry}${action}`)
 }
 if(state.mode==='error')return state
 const value=Number(state.entry)
 switch(action){
  case '⌫':return state.mode==='entry'?enter(state,state.entry.slice(0,-1).replace(/^-$|^$/,'0')):state
  case '±':return enter(state,state.entry.startsWith('-')?state.entry.slice(1):`-${state.entry}`)
  case 'MS':return {...state,memory:[value,...state.memory].slice(0,20)}
  case 'M+':case 'M−':{
   const updated=(state.memory[0]??0)+(action==='M+'?value:-value)
   return Number.isFinite(updated)?{...state,memory:[Number(numberText(updated)),...state.memory.slice(1)]}:state
  }
  case '+':case '−':case '×':case '÷':{
   const next=state.pending&&state.mode!=='waiting'?calculate(state,state.pending.value,value,state.pending.operator):state
   if(next.mode==='error')return next
   const operand=Number(next.entry)
   return {...next,pending:{value:operand,operator:action},repeat:undefined,mode:'waiting',expression:`${calculatorLabel(next.entry)} ${action}`}
  }
  case '=':{
   const operator=state.pending?.operator??state.repeat?.operator
   if(!operator)return state
   const right=state.pending?value:state.repeat!.value
   const next=calculate(state,state.pending?.value??value,right,operator)
   return next.mode==='error'?next:{...next,pending:undefined,repeat:{value:right,operator}}
  }
  case '%':{
   const operator=state.pending?.operator
   const base=operator==='+'||operator==='−'?state.pending!.value:1
   const percentage=base*(value/100)
   return Number.isFinite(percentage)?{...enter(state,numberText(percentage)),mode:'result',expression:`${calculatorLabel(state.entry)}%`}:result(state,percentage,`${calculatorLabel(state.entry)}%`)
  }
  case '√':case 'x²':case '1/x':{
   const label=calculatorLabel(state.entry)
   const expression=action==='√'?`√(${label})`:action==='x²'?`(${label})²`:`1 / (${label})`
   return result(state,action==='√'?Math.sqrt(value):action==='x²'?value**2:1/value,expression,action==='√'&&value<0?'No se puede calcular la raíz de un número negativo':action==='1/x'&&value===0?'No se puede dividir por cero':undefined)
  }
  default:return state
 }
}
