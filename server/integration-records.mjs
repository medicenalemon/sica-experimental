export function integrationSnapshot(repository) {
 return repository.backend==='postgres'?repository.read():repository.exclusive(()=>repository.read())
}

export function integrationRecords(repository) {
 const postgres=repository.backend==='postgres',company=repository.companyId
 async function run(sql,parameters,read=false) {
  if(postgres){
   let index=0
   const result=await repository.query(sql.replaceAll('?',()=>`$${++index}`),parameters)
   return read?result.rows[0]:result.rowCount
  }
  return repository.exclusive(()=>{
   const statement=repository.db.prepare(sql)
   return read?statement.get(...parameters):statement.run(...parameters).changes
  })
 }
 return {
  async get(key){
   const row=await run('SELECT value FROM integration_records WHERE company_id=? AND key=? AND (expires IS NULL OR expires>?)',[company,key,Date.now()],true)
   return row?JSON.parse(row.value):null
  },
  async add(key,value,expires=null){
   return Boolean(await run('INSERT INTO integration_records(company_id,key,value,expires) VALUES(?,?,?,?) ON CONFLICT(company_id,key) DO NOTHING',[company,key,JSON.stringify(value),expires]))
  },
  async acquire(key,value,expires){
   return Boolean(await run('INSERT INTO integration_records(company_id,key,value,expires) VALUES(?,?,?,?) ON CONFLICT(company_id,key) DO UPDATE SET value=excluded.value,expires=excluded.expires WHERE integration_records.expires<=?',[company,key,JSON.stringify(value),expires,Date.now()]))
  },
  async set(key,value,expires=null){
   await run('INSERT INTO integration_records(company_id,key,value,expires) VALUES(?,?,?,?) ON CONFLICT(company_id,key) DO UPDATE SET value=excluded.value,expires=excluded.expires',[company,key,JSON.stringify(value),expires])
  },
  async delete(key){await run('DELETE FROM integration_records WHERE company_id=? AND key=?',[company,key])},
  async release(key,value){await run('DELETE FROM integration_records WHERE company_id=? AND key=? AND value=?',[company,key,JSON.stringify(value)])},
  async prune(){await run('DELETE FROM integration_records WHERE company_id=? AND expires<=?',[company,Date.now()])},
 }
}
