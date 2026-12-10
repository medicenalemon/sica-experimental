import { useState } from 'react'
import { Download } from 'lucide-react'
import { Page, Panel, Field, DataTable } from '@/components/gestion/UI'
import StatementActions from '@/components/gestion/StatementActions'
import { downloadAccountStatement } from '@/domain/account-statements'
import { bulkAccountCustomers } from '@/domain/statement-delivery'
import type {StatementChannel} from '@/domain/statement-delivery'
import { contactDestinations } from '@/domain/contact-drafts'
import { useStatementDelivery } from '@/hooks/useStatementDelivery'
import { money } from '@/domain/constants'
import { useStore } from '@/state/context'

export default function BulkAccountsPage() {
 const { data, branch, sendStatement } = useStore()
 const delivery=useStatementDelivery()
 const [seller,setSeller] = useState(''),[busy,setBusy] = useState(false),[summary,setSummary] = useState('')
 const {clients,sellers}=bulkAccountCustomers(data,branch)
 const selected = sellers.some(item=>item.id===seller) ? seller : sellers[0]?.id ?? ''
 const rows = clients.filter(row=>row.party.seller===selected).map(({party,balance})=>({id:party.id,party,name:party.name,code:party.code,balance:money(balance)}))
 const channels:StatementChannel[]=['email','whatsapp']
 const enabled=channels.filter(channel=>delivery?.[channel])

 async function downloadAll() {
  setBusy(true)
  setSummary('')
  const requestId=crypto.randomUUID()
  let downloaded=0,accepted=0,skipped=0,uncertain=0
  const failed:string[]=[]
  try {
   for(const {party} of rows){
    try { await downloadAccountStatement(data,party,branch); downloaded++ }
    catch {failed.push(`${party.code} (XLSX)`)}
   }
   for(const {party} of rows){
    const contacts=contactDestinations(party)
    const available=enabled.filter(channel=>contacts[channel])
    if(!available.length)skipped++
    for(const channel of available){
     try {
      const result=await sendStatement({requestId,partyId:party.id,branch,channel,source:{sellerId:selected}})
      if(result.status==='accepted')accepted++
      else {
       if(result.status==='uncertain')uncertain++
       failed.push(`${party.code} (${channel==='email'?'Email':'WhatsApp'})`)
      }
     }catch{uncertain++;failed.push(`${party.code} (${channel==='email'?'Email':'WhatsApp'})`)}
    }
   }
   setSummary(`Se generaron ${downloaded} archivos XLSX. ${accepted} envíos aceptados por el proveedor. ${skipped} clientes sin un canal automático disponible.${failed.length?` Con incidencias: ${failed.join(', ')}.`:''}${uncertain?' Revisá el historial del proveedor antes de repetir los envíos sin confirmación.':''}`)
  }finally{
   setBusy(false)
  }
 }

 return <Page title="Cuentas Corrientes Masivas" subtitle="Descargá un estado de cuenta por cliente y envialo por los canales configurados.">
  <Panel><div className="form-grid">
   <Field label="Vendedores con clientes con deuda"><select value={selected} disabled={busy||!sellers.length} onChange={event=>{setSeller(event.target.value);setSummary('')}}>
    {!sellers.length&&<option value="">No hay vendedores con deuda de clientes</option>}
    {sellers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
   </select></Field>
   <div className="actions"><button type="button" className="button" disabled={busy||!rows.length||!delivery} onClick={()=>void downloadAll()}><Download size={16}/>{busy?'Procesando…':'Descargar y Enviar'}</button></div>
  </div>
  {rows.length>0&&delivery&&enabled.length===0&&<p className="muted">El envío automático requiere configurar Email o WhatsApp en el servidor. Podés abrir un mensaje desde cada fila y adjuntar su XLSX.</p>}
  {summary&&<p role="status">{summary}</p>}
  </Panel>
  <DataTable title="Clientes asignados" rows={rows} columns={[{key:'code',label:'Código'},{key:'name',label:'Cliente'},{key:'balance',label:'Saldo'},
   {key:'send',label:'Descarga y envío',render:row=><StatementActions party={row.party as typeof rows[number]['party']} branch={branch} source={{sellerId:selected}} delivery={delivery}/>}]}/>
 </Page>
}
