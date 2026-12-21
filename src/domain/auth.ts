import type {State} from './types'

export const newUserPasswordMin=8
export const existingUserPasswordMin=12

export async function derivePassword(password: string, salt: string, iterations = 600000) {
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits'])
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations,hash:'SHA-256'},key,256)
 return Array.from(new Uint8Array(bits)).map(n=>n.toString(16).padStart(2,'0')).join('')
}

export type RecycleApproval = {username:string; password:string}

export function needsRecycleApproval(type:unknown) {
 return type==='recycle.document'||type==='recycle.transfer'
}

export function readRecycleApproval(input:unknown):RecycleApproval|null {
 if(!input||typeof input!=='object')return null
 const {username,password}=input as Partial<RecycleApproval>
 if(typeof username!=='string'||!username.trim()||username.length>100||
    typeof password!=='string'||!password||password.length>1024)return null
 return {username:username.trim(),password}
}

export async function approveRecycle(state:State,credentials:RecycleApproval,legacyLocalCompany=false) {
 const administrator=state.masters.users.find(user=>user.active&&user.role==='Administrador General'&&
  String(user.username).toLowerCase()===credentials.username.toLowerCase())
 const expected=String(administrator?.passwordHash??'')
 if(legacyLocalCompany&&administrator?.id==='admin'&&!expected&&credentials.password==='admin123')return credentials.username
 const password=await derivePassword(credentials.password,String(administrator?.salt||'sica-invalid-user'),
  administrator?Number(administrator.passwordIterations||150000):600000)
 let difference=expected.length^password.length
 for(let index=0;index<password.length;index++)difference|=(expected.charCodeAt(index)||0)^password.charCodeAt(index)
 return difference===0&&administrator?String(administrator.username):null
}
