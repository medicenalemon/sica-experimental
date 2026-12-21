if(Number(process.versions.node.split('.')[0])<24)throw new Error('El servidor SICA requiere Node.js 24 o superior.')
process.umask(0o077)
const {createApplication}=await import('./http.mjs')
const {loadCompanies}=await import('./companies.mjs')
const {serverConfig}=await import('./config.mjs')
const {edgeStorage}=await import('./edge-storage.mjs')
const companies=loadCompanies(process.env.SICA_COMPANIES_FILE)
const {host,port,secureCookie,origins,driver}=serverConfig()
const localPdfDirectory=['127.0.0.1','localhost','::1'].includes(host)?process.env.SICA_LOCAL_PDF_DIRECTORY:undefined
let storage
if(process.env.SICA_STORAGE_PROVIDER){
 if(process.env.SICA_STORAGE_PROVIDER!=='supabase')throw new Error('SICA_STORAGE_PROVIDER sólo admite supabase.')
 if(driver!=='postgres')throw new Error('El Storage privado de Supabase requiere el backend PostgreSQL.')
 storage=edgeStorage({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SECRET_KEY})
}
const companyId=process.env.SICA_COMPANY_ID||companies?.[0]?.id||'sica'
const application=await createApplication({localPdfDirectory,registrationEnabled:process.env.SICA_REGISTRATION_ENABLED!=='false',...(driver==='postgres'?{backend:'postgres',databaseUrl:process.env.SICA_DATABASE_URL,auditKeyFile:process.env.SICA_AUDIT_KEY_FILE,...(storage?{auditKeyProvider:input=>storage.auditKey(input),cloudBackup:repository=>storage.backup(repository),dailyCloudBackup:repository=>storage.backup(repository,{daily:true})}:{})}:{}),filename:process.env.SICA_DATABASE||'var/sica.sqlite',adminPassword:process.env.SICA_ADMIN_PASSWORD,companyId,companies,integrations:JSON.parse(process.env.SICA_INTEGRATIONS_JSON||'{}'),runMarketplaces:true,marketplaceCronSecret:process.env.SICA_MARKETPLACE_CRON_SECRET,secureCookie,bearerSessions:process.env.SICA_BEARER_SESSIONS==='true',arca:{mode:process.env.SICA_ARCA_MODE||'disabled',cuit:process.env.SICA_ARCA_CUIT?.replace(/[-\s]/g,''),certificate:process.env.SICA_ARCA_CERTIFICATE,key:process.env.SICA_ARCA_PRIVATE_KEY,password:process.env.SICA_ARCA_KEY_PASSWORD||''},origins})
application.server.listen(port,host,()=>console.log(`SICA servidor: http://${host}:${port}`))
let backupRunning=false,backupPromise=Promise.resolve()
const interval=storage?undefined:setInterval(async()=>{if(backupRunning)return;backupRunning=true;try{backupPromise=application.backupFiles();await backupPromise;console.log('Copia de seguridad del servidor creada.')}catch(error){console.error('Falló la copia de seguridad:',error.message)}finally{backupRunning=false}},24*60*60*1000)
interval?.unref()
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{if(interval)clearInterval(interval);application.server.close(async()=>{await backupPromise.catch(()=>{});await application.close();process.exit(0)})})
