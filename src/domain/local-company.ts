import {executeCommand} from './commands'
import {ivaConditions,uid} from './constants'
import {validCuit} from './engine'
import {singleLine} from './onboarding'
import {initialState} from './seed'
import {validateState} from './validation'

export type {LocalRegistration,LocalSetupChange} from './onboarding'
export {advanceLocalSetup} from './onboarding'

export interface LocalCompanyRegistration {
 name:string; iva:string; cuit:string; address:string; phone:string; email:string;
 transport:string; seller:string; commission:string;
 administrator:string; username:string; password:string;
}

const limits:Record<keyof LocalCompanyRegistration,number>={
 name:160,iva:60,cuit:16,address:200,phone:40,email:254,transport:120,seller:120,
 commission:16,administrator:120,username:100,password:1024,
}

function registrationInput(value:unknown) {
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!Object.hasOwn(limits,key)))
  throw new Error('Datos de registro de empresa inválidos.')
 const fields={} as LocalCompanyRegistration
 for(const key of Object.keys(limits) as (keyof LocalCompanyRegistration)[]){
  const raw=Object.hasOwn(value,key)?(value as Record<string,unknown>)[key]:''
  if(!singleLine(raw,limits[key]))throw new Error('Revisá el formato y la extensión de los campos de registro.')
  fields[key]=key==='password'?raw:raw.trim()
 }
 if(!fields.name||!ivaConditions.includes(fields.iva))throw new Error('Completá la razón social y la condición frente al IVA.')
 if((fields.iva!=='Consumidor Final'||fields.cuit)&&!validCuit(fields.cuit))throw new Error('Ingresá un CUIT válido.')
 if(fields.email&&!/^[^\s@]+@[^\s@]+$/.test(fields.email))throw new Error('Ingresá un email válido.')
 if(!fields.administrator||!fields.username||!fields.password.trim())throw new Error('Completá los datos del administrador.')
 const commission=fields.commission?Number(fields.commission):null
 if(commission!==null&&(!/^\d+(?:\.\d{1,2})?$/.test(fields.commission)||commission>100))
  throw new Error('La comisión debe estar entre 0 y 100 % y tener hasta dos decimales.')
 return {...fields,cuit:fields.cuit.replace(/[-\s]/g,''),commission}
}

export async function createRegisteredCompany(value:unknown) {
 const input=registrationInput(value)
 const state=initialState()
 // The bootstrap account must never be saved or reserve the username "admin".
 state.masters.users=[]
 const administratorId=uid()
 await executeCommand(state,{userId:administratorId,role:'Administrador General',name:input.administrator,permissions:[]},{
  type:'users.save',password:input.password,item:{
   id:administratorId,name:input.administrator,username:input.username,role:'Administrador General',active:true,rewardsEnabled:false,
  },
 })
 state.settings={...state.settings,name:input.name,iva:input.iva,cuit:input.cuit,address:input.address,
  industry:'',defaultVat:input.iva==='Exento'?'Exento':'21',
  localRegistration:{phone:input.phone,email:input.email,transport:input.transport,
   seller:input.seller,commission:input.commission,step:'industry'}}
 state.masters.branches[0].address=input.address
 validateState(state)
 return state
}

export const createLocalCompany=createRegisteredCompany
