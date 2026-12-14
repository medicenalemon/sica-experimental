import {executeCommand} from './commands'
import {ivaConditions,taxRates,uid} from './constants'
import {validCuit} from './engine'
import {initialState} from './seed'
import type {State} from './types'

export interface LocalCompanyRegistration {
 name:string; iva:string; cuit:string; address:string; phone:string; email:string;
 transport:string; seller:string; commission:string;
 administrator:string; username:string; password:string;
}

export interface LocalRegistration {
 phone:string; email:string; transport:string; seller:string; commission:number|null;
 step:'industry'|'vat'|'users';
}

export type LocalSetupChange =
 | {step:'industry'; industry:string}
 | {step:'vat'; defaultVat:string}
 | {step:'users'}

export async function createLocalCompany(input:LocalCompanyRegistration) {
 const name=input.name.trim(),cuit=input.cuit.trim().replace(/[-\s]/g,'')
 if(!name||!ivaConditions.includes(input.iva))throw new Error('Completá la razón social y la condición frente al IVA.')
 if((input.iva!=='Consumidor Final'||cuit)&&!validCuit(cuit))throw new Error('Ingresá un CUIT válido.')
 const commission=input.commission.trim()?Number(input.commission):null
 if(commission!==null&&(!Number.isFinite(commission)||commission<0||commission>100))throw new Error('La comisión debe estar entre 0 y 100 %.')

 const state=initialState()
 state.settings={...state.settings,name,iva:input.iva,cuit,address:input.address.trim(),
  industry:'',defaultVat:input.iva==='Exento'?'Exento':'21',
  localRegistration:{phone:input.phone.trim(),email:input.email.trim(),transport:input.transport.trim(),
   seller:input.seller.trim(),commission,step:'industry'}}
 state.masters.branches[0].address=state.settings.address
 const administratorId=uid()
 await executeCommand(state,{userId:'admin',role:'Administrador General',name:input.administrator.trim(),permissions:[]},{
  type:'users.save',password:input.password,item:{
   id:administratorId,name:input.administrator,username:input.username,role:'Administrador General',active:true,rewardsEnabled:false,
  },
 })
 state.masters.users=state.masters.users.filter(user=>user.id===administratorId)
 return state
}

export function advanceLocalSetup(state:State,change:LocalSetupChange) {
 const settings=state.settings, registration=settings.localRegistration
 if(!registration||settings.onboarding||registration.step!==change.step)throw new Error('La configuración inicial cambió. Volvé a abrir el asistente.')
 if(change.step==='industry'){
  const industry=change.industry.trim()
  if(!industry||industry.length>120)throw new Error('Elegí un rubro o ingresá una actividad de hasta 120 caracteres.')
  settings.industry=industry
  registration.step='vat'
 }else if(change.step==='vat'){
  if(!taxRates.includes(change.defaultVat))throw new Error('Elegí una alícuota de IVA válida.')
  settings.defaultVat=change.defaultVat
  registration.step='users'
 }else settings.onboarding=true
}
