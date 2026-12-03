import { useState } from 'react'
import { Download } from 'lucide-react'
import { Page, Panel, Field, DataTable } from '@/components/gestion/UI'
import StatementActions from '@/components/gestion/StatementActions'
import { downloadAccountStatement } from '@/domain/account-statements'
import { partyBalance } from '@/domain/engine'
import { money } from '@/domain/constants'
import { useStore } from '@/state/context'

export default function BulkAccountsPage() {
 const { data, branch } = useStore()
 const [seller,setSeller] = useState(''),[busy,setBusy] = useState(false),[summary,setSummary] = useState('')
 const clients = data.parties.filter(party => party.side === 'cliente' && !party.archived && party.seller).map(party=>({
  party, balance:partyBalance(data,party.id,branch==='all'?undefined:branch),
 }))
 const debtorSellers = new Set(clients.filter(row=>row.balance>0).map(row=>row.party.seller))
 const sellers = data.parties.filter(party=>party.side==='proveedor' && debtorSellers.has(party.id)).sort((a,b)=>a.name.localeCompare(b.name,'es-AR'))
 const selected = sellers.some(item=>item.id===seller) ? seller : sellers[0]?.id ?? ''
 const rows = clients.filter(row=>row.party.seller===selected).map(({party,balance})=>({id:party.id,party,name:party.name,code:party.code,balance:money(balance)}))

 async function downloadAll() {
  setBusy(true)
  setSummary('')
  let count = 0
  for(const {party} of rows) {
   try { await downloadAccountStatement(data,party,branch); count++ }
   catch { continue }
  }
  const failed = rows.length - count
  setSummary(`Se generaron ${count} archivos XLSX.${failed ? ` Fallaron ${failed}; podés reintentar la descarga desde cada fila.` : ''}`)
  setBusy(false)
 }

 return <Page title="Cuentas Corrientes Masivas" subtitle="Descargá un estado de cuenta por cliente y prepará su envío por los canales disponibles.">
  <Panel><div className="form-grid">
   <Field label="Vendedores con clientes con deuda"><select value={selected} disabled={busy||!sellers.length} onChange={event=>{setSeller(event.target.value);setSummary('')}}>
    {!sellers.length&&<option value="">No hay vendedores con deuda de clientes</option>}
    {sellers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
   </select></Field>
   <div className="actions"><button type="button" className="button" disabled={busy||!rows.length} onClick={()=>void downloadAll()}><Download size={16}/>{busy?'Descargando…':'Descargar y Enviar'}</button></div>
  </div>
  {rows.length>0&&<p className="muted">Para enviar un estado, abrí Email o WhatsApp en la fila del cliente y adjuntá su archivo XLSX.</p>}
  {summary&&<p role="status">{summary}</p>}
  </Panel>
  <DataTable title="Clientes asignados" rows={rows} columns={[{key:'code',label:'Código'},{key:'name',label:'Cliente'},{key:'balance',label:'Saldo'},
   {key:'send',label:'Descarga y envío',render:row=><StatementActions party={row.party as typeof rows[number]['party']} branch={branch}/>}]}/>
 </Page>
}
