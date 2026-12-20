import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {createApplication} from '../server/http.mjs'
import {handleFetch} from '../server/fetch-adapter.mjs'

const origin='https://registro.sica.test'
const original={username:'admin',password:'Original-Only-QA-2026'}
const company={
 name:'Textil de prueba',iva:'Responsable Inscripto',cuit:'20-12345678-6',
 address:'Domicilio QA',phone:'123456',email:'textil@example.test',
 transport:'Transporte QA',seller:'Vendedor QA',commission:'7.5',
 administrator:'Responsable de prueba',username:'responsable',password:'Registro-Only-QA-2026',
}
const warehouse={type:'users.save',password:'Deposito-Only-QA-2026',item:{
 id:'warehouse',name:'Operador de prueba',username:'operador',role:'Depósito',active:true,
 permissions:'',rewardsEnabled:true,
}}
const note={type:'master.save',key:'notes',item:{id:'private-note',name:'Nota privada',text:'Solo para la empresa nueva.'}}
const advance=change=>({type:'onboarding.advance',change})
const finish=advance({step:'users'})
const blocked=result=>assert.ok([400,403,409].includes(result.status),`Operación pendiente devolvió ${result.status}`)

// Exercise the same routes and headers as a browser without requiring a listening port.
async function installation(t,options={}){
 const dir=await mkdtemp(join(tmpdir(),'sica-registration-'))
 const config={filename:join(dir,'principal.sqlite'),adminPassword:original.password,origins:[origin],fetchOnly:true,...options}
 let app
 t.after(async()=>{await app?.close();await rm(dir,{recursive:true,force:true})})
 async function restart(){
  await app?.close()
  app=await createApplication(config)
 }
 await restart()
 async function request(path,{id,auth,input,requestOrigin=origin}={}){
  const url=origin+'/api/'+(id?'company/'+id+'/':'')+path
  const headers={'Content-Type':'application/json','X-SICA-Client':'web',Origin:requestOrigin,...auth}
  const req=new Request(url,{method:input===undefined?'GET':'POST',headers,body:JSON.stringify(input)})
  const res=await handleFetch(app,req,{prefix:'',remoteAddress:'127.0.0.1'})
  return {status:res.status,json:await res.json(),cookie:res.headers.get('set-cookie')}
 }
 async function signIn(input,id){
  const registration=!id
  const result=await request(registration?'register':'login',{id,input})
  const {json,cookie,status}=result
  assert.equal(status,registration?201:200,json.error)
  if(registration)assert.equal(json.company.label,input.name)
  else assert.equal(json.company.id,id)
  assert.ok(json.company.id&&json.csrf)
  assert.ok(!JSON.stringify(json).includes(input.password))
  assert.ok(json.state.masters.users.every(user=>!user.passwordHash&&!user.salt&&!user.passwordIterations))
  const auth={'X-SICA-CSRF':json.csrf}
  if(options.bearerSessions){
   assert.equal(cookie,null)
   assert.ok(json.token)
   auth.Authorization='Bearer '+json.token
  }else{
   assert.equal(json.token,undefined)
   assert.match(cookie,/HttpOnly/)
   assert.match(cookie,/SameSite=Strict/)
   if(registration)assert.ok(cookie.includes('Path=/api/company/'+json.company.id))
   auth.Cookie=cookie.split(';')[0]
  }
  return {id:json.company.id,auth,snapshot:json}
 }
 async function send(client,command,{auth=client.auth,revision=client.snapshot.revision}={}){
  const result=await request('commands',{id:client.id,auth,input:{command,revision,requestId:crypto.randomUUID()}})
  if(result.status===200)client.snapshot=result.json
  return result
 }
 async function commit(client,command){
  const result=await send(client,command)
  assert.equal(result.status,200,result.json.error)
  return result.json.state
 }
 return {request,restart,signIn,send,commit,backupFiles:()=>app.backupFiles()}
}

test('registration validates the company, rejects foreign origins and reserves each normalized CUIT once',async t=>{
 const {request,restart}=await installation(t)
 const before=(await request('companies')).json
 assert.equal(before.registrationEnabled,true)
 assert.equal((await request('register',{input:company,requestOrigin:'https://untrusted.test'})).status,403)
 for(const changes of [{cuit:''},{name:' '},{password:'x'}]){
  const result=await request('register',{input:{...company,...changes}})
  assert.equal(result.status,400,result.json.error)
 }
 assert.deepEqual((await request('companies')).json.companies,before.companies)
 const results=await Promise.all([company,{...company,name:'Otra razón social',cuit:'20123456786'}].map(input=>request('register',{input})))
 assert.deepEqual(results.map(r=>r.status).sort(),[201,409])
 const created=results.find(r=>r.status===201).json.company
 await restart()
 const registry=(await request('companies')).json
 assert.equal(registry.defaultId,before.defaultId)
 assert.equal(registry.companies.length,before.companies.length+1)
 assert.deepEqual(registry.companies.find(row=>row.id===created.id),{id:created.id,label:created.label})
 assert.equal((await request('register',{input:company})).status,409)
})

test('disabling public registration keeps existing login available',async t=>{
 const {request,signIn}=await installation(t,{registrationEnabled:false})
 const registry=(await request('companies')).json
 assert.ok(!registry.registrationEnabled)
 assert.ok([403,404].includes((await request('register',{input:company})).status))
 assert.deepEqual((await request('companies')).json.companies,registry.companies)
 await signIn(original,registry.defaultId)
})

for(const bearerSessions of [false,true])test(`onboarding resumes after restart, enforces privileges and isolates companies (${bearerSessions?'bearer':'cookie'})`,async t=>{
 const {request,restart,signIn,send,commit}=await installation(t,{bearerSessions})
 const originalId=(await request('companies')).json.defaultId
 const principal=await signIn(original,originalId)
 const first=await signIn(company)
 const second=await signIn({...company,name:'Segunda empresa',iva:'Consumidor Final',cuit:'',password:'Otra-Empresa-QA-2026'})
 assert.equal(new Set([first.id,second.id,originalId]).size,3)
 assert.equal(first.snapshot.session.role,'Administrador General')
 assert.deepEqual(first.snapshot.state.masters.users.map(user=>user.username),[company.username])
 assert.equal(first.snapshot.state.settings.localRegistration.step,'industry')
 assert.equal(first.snapshot.state.settings.localRegistration.commission,7.5)
 assert.equal(first.snapshot.state.settings.onboarding,false)
 assert.equal((await request('session',first)).json.company.id,first.id)
 for(const target of [second,principal]){
  // Use the destination's cookie name to ensure the server checks the credential itself.
  const auth={...first.auth}
  if(!bearerSessions)auth.Cookie=target.auth.Cookie.split('=')[0]+'='+first.auth.Cookie.split('=')[1]
  assert.equal((await request('state',{id:target.id,auth})).status,401)
 }
 assert.equal((await send(first,note,{auth:{...first.auth,'X-SICA-CSRF':second.snapshot.csrf}})).status,403)
 blocked(await send(first,note))
 blocked(await send(first,warehouse))
 blocked(await send(first,finish))
 blocked(await send(first,{type:'settings.save',settings:{...first.snapshot.state.settings,onboarding:true}}))
 const step=await commit(first,advance({step:'industry',industry:'Actividad a medida'}))
 assert.equal(step.settings.localRegistration.step,'vat')
 assert.equal((await request('logout',{...first,input:{}})).status,200)
 assert.equal((await request('state',first)).status,401)

 await restart()
 const credentials={username:company.username,password:company.password}
 const resumed=await signIn(credentials,first.id)
 assert.equal(resumed.snapshot.state.settings.industry,'Actividad a medida')
 assert.equal(resumed.snapshot.state.settings.localRegistration.step,'vat')
 const vat=await commit(resumed,advance({step:'vat',defaultVat:'Exento'}))
 assert.equal(vat.settings.localRegistration.step,'users')
 assert.equal(vat.settings.defaultVat,'Exento')
 const saved=await commit(resumed,warehouse)
 assert.ok(saved.masters.users.some(user=>user.username===warehouse.item.username&&user.rewardsEnabled))
 const operatorLogin={username:warehouse.item.username,password:warehouse.password}
 const pending=await request('login',{id:resumed.id,input:operatorLogin})
 if(pending.status===200){
  const auth={'X-SICA-CSRF':pending.json.csrf,...(bearerSessions?{Authorization:'Bearer '+pending.json.token}:{Cookie:pending.cookie.split(';')[0]})}
  blocked(await send(resumed,finish,{auth}))
 }else assert.ok([401,403,409].includes(pending.status))
 blocked(await send(resumed,note))
 assert.equal((await commit(resumed,finish)).settings.onboarding,true)
 blocked(await send(resumed,finish))
 await commit(resumed,note)
 const operator=await signIn(operatorLogin,resumed.id)
 assert.equal(operator.snapshot.session.role,'Depósito')
 blocked(await send(operator,{...warehouse,item:{...warehouse.item,id:'another',username:'otro'}}))
 const reopened=await signIn(credentials,resumed.id)
 assert.equal(reopened.snapshot.state.settings.onboarding,true)
 assert.ok(reopened.snapshot.state.masters.notes.some(item=>item.id===note.item.id))
 for(const other of [principal,second]){
  const result=await request('state',other)
  assert.equal(result.status,200)
  assert.equal(result.json.revision,other.snapshot.revision)
  assert.equal(result.json.state.settings.name,other.snapshot.state.settings.name)
  assert.ok(!result.json.state.masters.notes.some(item=>item.id===note.item.id))
  assert.ok(!result.json.state.masters.users.some(user=>user.username===operatorLogin.username))
 }
 assert.equal((await request('state',second)).json.state.settings.localRegistration.step,'industry')
})

test('PostgreSQL: two workers share the directory, keep separate credentials and resume after restart',async t=>{
 const {startTestPostgres}=await import('./postgres-test-cluster.mjs')
 const cluster=await startTestPostgres()
 t.after(()=>cluster.stop())
 const options={backend:'postgres',databaseUrl:cluster.databaseUrl,poolSize:1,bearerSessions:true,
  auditKeyFile:join(cluster.directory,'principal.audit-key')}
 const a=await installation(t,options),b=await installation(t,options)
 const pair=await Promise.all([a,b].map(worker=>worker.request('register',{input:company})))
 assert.deepEqual(pair.map(r=>r.status).sort(),[201,409],JSON.stringify(pair.map(r=>r.json.error)))
 const first=pair.find(r=>r.status===201).json
 const id=first.company.id
 const admin={username:company.username,password:company.password}
 const other=await b.signIn({...company,name:'Otra empresa',iva:'Consumidor Final',cuit:'',password:'Registro-Only-QA-2027'})
 const saved=await a.signIn(admin,id)
 assert.equal((await b.request('session',{id:other.id,auth:saved.auth})).status,401)
 assert.equal((await b.request('companies')).json.companies.length,3)
 await a.commit(saved,advance({step:'industry',industry:'Industria'}))
 await b.restart()
 const resumed=await b.signIn(admin,id)
 assert.equal(resumed.snapshot.state.settings.localRegistration.step,'vat')
 assert.equal(resumed.snapshot.state.settings.industry,'Industria')
 blocked(await b.request('restore',{...resumed,input:{requestId:crypto.randomUUID(),revision:1,command:{state:resumed.snapshot.state}}}))
 await b.commit(resumed,advance({step:'vat',defaultVat:'0'}))
 await b.commit(resumed,warehouse)
 await b.commit(resumed,finish)
 await b.commit(resumed,note)
 const fresh=(await a.request('state',saved)).json
 assert.equal(fresh.state.settings.onboarding,true)
 assert.equal(fresh.state.settings.defaultVat,'0')
 assert.ok(fresh.state.masters.notes.some(row=>row.id===note.item.id))
 const untouched=(await a.request('state',other)).json
 assert.equal(untouched.state.settings.localRegistration.step,'industry')
 assert.equal(untouched.state.masters.notes.length,0)

 // Recover all three sealed backups to a new database without copying any sessions.
 const {readPostgresBackup,recoverPostgresBackup}=await import('../server/postgres-backup.mjs')
 const {default:pg}=await import('pg')
 const db=new pg.Client({connectionString:cluster.databaseUrl})
 await db.connect()
 try{await db.query('CREATE DATABASE registration_recovery')}finally{await db.end()}
 const destination=cluster.databaseUrl.replace('/sica_test?', '/registration_recovery?')
 const copies=await a.backupFiles()
 assert.equal(copies.length,3)
 const keyPath=id=>join(cluster.directory,'restored',id+'.audit-key')
 for(const {companyId,filename} of copies){
  const {bundle}=await readPostgresBackup({filename,expectedCompanyId:companyId})
  assert.equal(bundle.directory?.length??0,companyId==='sica'?2:0)
  await recoverPostgresBackup({filename,databaseUrl:destination,auditKeyFile:keyPath(companyId),reason:'Prueba de recuperación de registro'})
 }
 const restored=await installation(t,{...options,databaseUrl:destination,auditKeyFile:keyPath('sica')})
 assert.equal((await restored.request('companies')).json.companies.length,3)
 assert.equal((await restored.request('state',other)).status,401)
 const pending=await restored.signIn({username:company.username,password:'Registro-Only-QA-2027'},other.id)
 assert.equal(pending.snapshot.state.settings.localRegistration.step,'industry')
 assert.equal((await restored.signIn(admin,id)).snapshot.state.settings.onboarding,true)
})
