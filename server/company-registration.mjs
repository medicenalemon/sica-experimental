import {createHmac,randomUUID} from 'node:crypto'
import {mkdir,rm} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {ApiError} from './api-error.mjs'
import {createRegisteredCompany} from '../.server/domain/local-company.js'

// The installation's private directory is independent of editable company settings.
// Only a generated id and a public label are sent to the login selector.
export const directoryPrefix='registration.v1:'
const generatedId=/^emp-[0-9a-f]{24}$/
const normalized=name=>name.trim().replace(/\s+/g,' ').normalize('NFKC').toLocaleLowerCase('es')
export function validateDirectory(entries){
 if(!Array.isArray(entries)||entries.length>50||new Set(entries.map(e=>e?.id)).size!==entries.length||
  entries.some(e=>!e||typeof e.id!=='string'||!generatedId.test(e.id)||typeof e.label!=='string'||!e.label.trim()||
   e.label.length>160||!(e.taxKey===null||typeof e.taxKey==='string'&&/^[0-9a-f]{64}$/.test(e.taxKey))))
  throw new ApiError(503,'El directorio de empresas requiere revisión.')
 return entries
}
const decode=rows=>validateDirectory(rows.map(row=>{
 const id=row.key.slice(directoryPrefix.length),{label,taxKey}=JSON.parse(row.value)
 return {id,label,taxKey}
}))
export function readDirectory(repository){
 const args=[repository.companyId,directoryPrefix+'%']
 if(repository.backend==='postgres')
  return repository.query('SELECT key,value FROM integration_records WHERE company_id=$1 AND key LIKE $2 ORDER BY key',args).then(result=>decode(result.rows))
 return decode(repository.db.prepare('SELECT key,value FROM integration_records WHERE company_id=? AND key LIKE ? ORDER BY key').all(...args))
}
const auditEntry=state=>({id:randomUUID(),at:new Date().toISOString(),user:state.masters.users[0].name,
 action:'Registro de empresa',detail:state.settings.name,revision:0})

export function companyDirectory({primary,configured,provider}){
 const postgres=primary.backend==='postgres',owner=primary.companyId
 const fingerprint=cuit=>cuit?createHmac('sha256',primary.key).update('registration:cuit:'+cuit.replace(/[-\s]/g,'')).digest('hex'):null
 const list=()=>postgres?readDirectory(primary):primary.exclusive(()=>readDirectory(primary))
 const filename=id=>join(primary.filename+'.companies',id,'data.sqlite')
 function check(entries,record){
  if(configured.length+entries.length>=50)throw new ApiError(409,'Se alcanzó el límite de empresas de esta instalación.')
  if([...configured,...entries].some(row=>row.id===record.id||normalized(row.label)===normalized(record.label)||record.taxKey&&row.taxKey===record.taxKey))
   throw new ApiError(409,'Ya existe una empresa con esos datos. Elegila desde el ingreso.')
 }
 async function open(id){
  if(!generatedId.test(id))return
  const entry=(await list()).find(row=>row.id===id)
  if(!entry)return
  let repository
  if(postgres){
   repository=await primary.registeredRepository(id,true,provider)
  }else{
   if(!existsSync(filename(id)))throw new ApiError(503,'La base de la empresa no está disponible.')
   const {Repository}=await import('./repository.mjs')
   repository=await Repository.open({filename:filename(id),companyId:id})
  }
  return {repository,label:entry.label}
 }
 async function register(input,ip){
  // Use a separate bucket so attempts here cannot lock out the administrator.
  const limit=()=>primary.limitLogin('registro','registro:'+ip)
  await (postgres?limit():primary.exclusive(limit))
  const state=await createRegisteredCompany(input)
  const id='emp-'+randomUUID().replaceAll('-','').slice(0,24),label=state.settings.name
  const record={id,label,taxKey:fingerprint(state.settings.cuit)}
  // Also check companies explicitly configured by the operator, in their own stores.
  if(record.taxKey)for(const company of configured){
   const repo=company.repository
   const cuit=repo.backend==='postgres'
    ?(await repo.query("SELECT state::json #>> '{settings,cuit}' AS cuit FROM companies WHERE id=$1",[company.id])).rows[0]?.cuit
    :await repo.exclusive(()=>repo.db.prepare("SELECT json_extract(state,'$.settings.cuit') AS cuit FROM companies WHERE id=?").get(company.id)?.cuit)
   if(fingerprint(cuit)===record.taxKey)throw new ApiError(409,'Ya existe una empresa con esos datos. Elegila desde el ingreso.')
  }
  const values=[owner,directoryPrefix+id,JSON.stringify({label,taxKey:record.taxKey})]
  const credentials=[state.masters.users[0].username,input.password,false,ip]
  if(postgres){
   const created=await primary.provisionCompany({companyId:id,state,provider,audit:auditEntry(state),
    credentials,directoryEntry:values,checkDirectory:async()=>check(await readDirectory(primary),record)})
   return {...created,label}
  }
  // A private SQLite file and audit key per company. Publish the directory entry
  // only after initialization succeeds. A failed registration never becomes routable.
  check(await list(),record)
  const {Repository}=await import('./repository.mjs')
  const path=filename(id)
  await mkdir(dirname(dirname(path)),{recursive:true,mode:0o700})
  await mkdir(dirname(path),{mode:0o700})
  let repository
  try{
   repository=new Repository(path,id)
   repository.db.prepare('INSERT INTO companies(id,revision,state) VALUES(?,0,?)').run(id,JSON.stringify(state))
   repository.audit(auditEntry(state))
   const auth=await repository.login(...credentials)
   await primary.exclusive(()=>{
    primary.db.exec('BEGIN IMMEDIATE')
    try{
     check(readDirectory(primary),record)
     primary.db.prepare('INSERT INTO integration_records(company_id,key,value) VALUES(?,?,?)').run(...values)
     primary.db.exec('COMMIT')
    }catch(error){if(primary.db.isTransaction)primary.db.exec('ROLLBACK');throw error}
   })
   return {repository,label,auth}
  }catch(error){
   await repository?.close()
   await rm(dirname(path),{recursive:true,force:true})
   throw error
  }
 }
 return {open,list,register}
}
