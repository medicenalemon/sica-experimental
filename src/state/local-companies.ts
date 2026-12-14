import {initialState} from '@/domain/seed'
import {validateState} from '@/domain/validation'
import type {State,Session} from '@/domain/types'
import type {CompanyChoice} from './context'

const storage='sica.data.v1'
const session='sica.session.v1'
const selectedCompany='sica.local.company.v1'
const prefix=`${storage}:`

export const localDataKey=(company:string)=>company?`${prefix}${company}`:storage
export const localSessionKey=(company:string)=>company?`${session}:${company}`:session

export function listLocalCompanies():CompanyChoice[] {
 const companies:CompanyChoice[]=[{id:'',label:'Empresa de prueba original'}]
 try{
  for(const key of Object.keys(localStorage)){
   if(!key.startsWith(prefix))continue
   const record=JSON.parse(localStorage.getItem(key)??'null')
   if(typeof record?.settings?.name==='string')companies.push({id:key.slice(prefix.length),label:record.settings.name})
  }
 }catch{/* The existing demo company can still display its recovery controls. */}
 return companies
}

export function savedLocalCompany(){
 try{
  const id=sessionStorage.getItem(selectedCompany)??localStorage.getItem(selectedCompany)??''
  return listLocalCompanies().some(company=>company.id===id)?id:''
 }catch{return ''}
}

export function saveLocalCompanySelection(id:string,remember=false){
 sessionStorage.setItem(selectedCompany,id)
 if(remember)localStorage.setItem(selectedCompany,id)
}

export function readLocalState(company:string):{data:State;error:string} {
 try{
  const raw=localStorage.getItem(localDataKey(company))
  if(!raw&&!company)return {data:initialState(),error:''}
  const data=JSON.parse(raw??'null')
  validateState(data)
  return {data,error:''}
 }catch{
  return {data:initialState(),error:'No se pudo leer la base local. Se bloquearon los cambios para preservar los datos existentes.'}
 }
}

export function readLocalSession(company:string):Session|null {
 try{
  const key=localSessionKey(company)
  return JSON.parse(sessionStorage.getItem(key)||localStorage.getItem(key)||'null')
 }catch{return null}
}

export function writeLocalSession(company:string,value:Session|null,remember=false){
 const key=localSessionKey(company)
 localStorage.removeItem(key)
 sessionStorage.removeItem(key)
 if(value)(remember?localStorage:sessionStorage).setItem(key,JSON.stringify(value))
}
