import InvoicePartySelect from '@/components/gestion/InvoicePartySelect'
import './AccountFilter.css'
import DateInput from '@/components/shared/DateInput'
import VatSalesPanel from './VatSalesPanel'
import {fiscalRecordLabel} from '@/domain/fiscal'
import VatPurchasesPanel from './VatPurchasesPanel'
import {supplierOriginal,supplierOriginalLabel} from '@/domain/supplier-originals'
import AccountsAgingPage from './AccountsAgingPage'
import {materialAvailable,reservedMaterialQuantity} from '@/domain/production-reservations'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {inventoryCostDate} from '@/domain/inventory-dates'
import {revenueTaxWork} from '@/domain/revenue-accruals'
import type { Side } from '@/domain/types'
import { accountStatement, accountReportTitle, accountReportFilename, accountStatementLegend } from '@/domain/account-statements'
import { canAccess } from '@/domain/permissions'
import { useStore } from '@/state/context'
import {documentSign, isCommercialDocument} from '@/domain/engine'
import { money, dateLabel, today } from '@/domain/constants'
import { Page, Panel, Field, Metric, DataTable, Hint } from '@/components/gestion/UI'

function accountExport(title:string,summary=false) {
 const reportTitle=summary?`Cuenta corriente ${title}`:accountReportTitle(title)
 return {filename:accountReportFilename(reportTitle),identity:{title:reportTitle,legend:accountStatementLegend}}
}

export function CurrentAccount({side}:{side:Side}) {
 const {data,branch}=useStore()
 const [partyId,setPartyId]=useState(new URLSearchParams(window.location.search).get('party')||'')
 const [from,setFrom]=useState(''),[to,setTo]=useState(new URLSearchParams(window.location.search).get('to')||'')
 const party=data.parties.find(item=>item.id===partyId&&item.side===side)
 const {entries,balance:total}=accountStatement(data,side,partyId,branch,to)
 const rows=entries.filter(({document})=>!from||document.date>=from).map(({document:d,charge,payment,balance,applications})=>({
  ...d,client:data.parties.find(p=>p.id===d.partyId)?.name,dateLabel:dateLabel(d.date),net:money(d.net),vat:money(d.vat),
  charge:charge?money(charge):'—',payment:payment?money(payment):'—',balance:money(balance),applications,
 }))
 return <Page title={`Cuenta corriente de ${side==='cliente'?'clientes':'proveedores'}`} subtitle="Cargos, cancelaciones parciales, anticipos y saldos. Los filtros de fecha conservan el saldo acumulado anterior.">
 <Panel className="account-parties"><div className="form-grid three">
  {side==='cliente'?<div className="erp-field">
   <span>Contraparte</span>
   <div className="field-inline-action">
    <InvoicePartySelect label="Contraparte" parties={data.parties.filter(p=>p.side===side)} value={partyId} onChange={setPartyId}/>
    <button type="button" className="button secondary" onClick={()=>setPartyId('')}>Todas</button>
   </div>
  </div>:<Field label="Contraparte">
   <select value={partyId} onChange={e=>setPartyId(e.target.value)}>
    <option value="">Todas</option>
    {data.parties.filter(p=>p.side===side).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
   </select>
  </Field>}
  <Field label="Desde"><DateInput value={from} onChange={e=>setFrom(e.target.value)}/></Field><Field label="Hasta"><DateInput value={to} onChange={e=>setTo(e.target.value)}/></Field></div></Panel><div className="metrics-grid"><Metric label="Saldo total de la selección" value={money(total)} detail="Positivo: pendiente. Negativo: anticipo o saldo a favor."/><Metric label="Movimientos en el período" value={rows.length}/></div><DataTable title={`Cuenta corriente ${side}`} describeExport={(visible,query)=>{
  const ids=new Set(visible.map(row=>row.partyId))
  const selected=party??(query.trim()&&ids.size===1?data.parties.find(item=>item.id===ids.values().next().value):undefined)
  return accountExport(selected?.name??side,!selected)
 }} rows={rows} columns={[{key:'dateLabel',label:'Fecha'},{key:'number',label:'Comprobante'},{key:'client',label:'Contraparte'},{key:'net',label:'Neto'},{key:'vat',label:'IVA'},{key:'charge',label:'Cargo'},{key:'payment',label:'Cancelación'},{key:'balance',label:'Saldo acumulado'},{key:'applications',label:'Aplicación'},{key:'observations',label:'Observaciones'}]}/></Page>
}
export default function ReportsPage({type='overview'}:{type?:string}) {
 const {data,branch,session}=useStore()
 const [from,setFrom]=useState(data.settings.exerciseStart),[to,setTo]=useState(data.settings.exerciseEnd),[group,setGroup]=useState('cliente')
 const [includeInternal,setIncludeInternal]=useState(false)
 const docs=data.documents.filter(d=>(branch==='all'||d.branchId===branch)&&d.date>=from&&d.date<=to)
 const invoices=docs.filter(d=>['factura','credito','debito'].includes(d.kind)&&isCommercialDocument(d))
 const signed=(d:typeof invoices[number])=>d.kind==='credito'?-1:1
 const revenueTaxes=type==='impositivos'?revenueTaxWork(data,from,to,branch):[]
 const taxDocuments=invoices.filter(d=>d.side==='cliente'&&(d.letter!=='X'||includeInternal))
 const vatRecorded=taxDocuments.reduce((n,d)=>n+d.vat*signed(d),0)+revenueTaxes.reduce((n,r)=>n+r.vat,0)
 const pendingRevenueInvoice=(data.revenueAccruals||[]).some(a=>a.date<=to&&(branch==='all'||a.preview.source.branchId===branch)&&data.documents.some(d=>d.kind==='factura'&&d.sourceId===a.sourceId&&inventoryCostDate(d)<=to)&&!data.revenueSettlements?.some(s=>s.accrualId===a.id&&s.date<=to))
 const reportLinks=[['Ventas','ventas'],['Compras y centros de costos','compras'],['Financieros','financieros'],['IVA ventas y compras','impositivos'],['Retenciones y percepciones','retenciones-percepciones'],['Inventario','inventario'],['Saldos de cuentas corrientes','cuentas-corrientes'],['Cuentas Corrientes Masivas','cuentas-corrientes-masivas']]
 if(type==='overview')return <Page title="Centro de reportes" subtitle="Reportes calculados a partir de las operaciones registradas. Todos admiten exportación XLSX y PDF."><div className="module-grid">{reportLinks.filter(([,route])=>canAccess(session,`/reportes/${route}`)).map(([name,route])=><Link key={route} className="card module-link" to={`/reportes/${route}`}><h2>{name}</h2><p>Consultar y exportar →</p></Link>)}</div></Page>
 if(type==='cuentas-corrientes')return <Page title="Cuentas corrientes">
  <Panel><Field label="Saldo al"><DateInput value={to} onChange={event=>setTo(event.target.value)}/></Field></Panel>
  {(['cliente','proveedor'] as const).map(side=>{
   const clients=side==='cliente',path=clients?'/clientes/cuenta-corriente':'/proveedores/cuenta-corriente'
   const movements=data.documents.filter(document=>document.side===side&&(branch==='all'||document.branchId===branch)&&(!to||document.date<=to))
   const balances=new Map<string,number>()
   for(const document of movements)balances.set(document.partyId,(balances.get(document.partyId)??0)+document.total*documentSign(document.kind))
   const parties=data.parties.filter(party=>party.side===side).map(party=>({...party,balance:money(balances.get(party.id)??0)}))
   const title=clients?'Saldo clientes':'Saldo proveedores'
   return <Panel title={title} key={side}>
    <DataTable title={title} rows={parties} searchLabel={clients?'Buscar clientes':'Buscar proveedores'} searchKeys={['name','code','cuit']}
     describeExport={visible=>{
      if(visible.length!==1)return {filename:title,identity:{title,legend:accountStatementLegend}}
      const name=String(visible[0].name)
      return {filename:accountReportFilename(`Cuenta corriente ${name}`),identity:{title:accountReportTitle(name),legend:accountStatementLegend}}
     }}
     columns={[{key:'code',label:'Código'},{key:'name',label:'Razón social'},{key:'cuit',label:'CUIT'},{key:'balance',label:'Saldo al cierre'},
      ...(canAccess(session,path)?[{key:'actions',label:'Cuenta',render:(party:Record<string,unknown>)=><Link className="button secondary small" to={`${path}?${new URLSearchParams({party:String(party.id),to})}`}>Ver movimientos</Link>}]:[])]}/>
   </Panel>
  })}
 </Page>
 const titles:Record<string,string>={ventas:'Reporte de ventas',compras:'Compras y gastos por centro de costos',financieros:'Reporte financiero',impositivos:'IVA ventas y compras',inventario:'Reporte de inventario','cuentas-corrientes':'Saldos de clientes y proveedores'}
 let rows:Record<string,unknown>[]=[],columns:{key:string;label:string}[]=[]
 if(type==='ventas'||type==='compras') {
   const relevant=invoices.filter(d=>d.side===(type==='ventas'?'cliente':'proveedor'))
   const groups=new Map<string,{name:string;net:number;vat:number;total:number;count:number}>()
   relevant.forEach(d=>{const name=type==='compras'?(data.masters.costCenters.find(c=>c.id===d.costCenter)?.name||'Sin centro de costos'):group==='cliente'?(data.parties.find(p=>p.id===d.partyId)?.name||'Sin cliente'):'Todos los rubros';const current=groups.get(String(name))||{name:String(name),net:0,vat:0,total:0,count:0};current.net+=d.net*signed(d);current.vat+=d.vat*signed(d);current.total+=d.total*signed(d);current.count++;groups.set(String(name),current)})
   if(type==='ventas'&&group==='rubro') {groups.clear();relevant.forEach(d=>d.lines.forEach(l=>{const p=data.products.find(p=>p.id===l.productId),name=p?.category||'Sin rubro',old=groups.get(name)||{name,net:0,vat:0,total:0,count:0};const lineNet=Math.round(l.price*l.quantity*(1-l.discount/100)/(d.letter==='B'?1+(Number(l.tax)||0)/100:1));const tax=d.letter==='A'||d.letter==='B'?Math.round(lineNet*(Number(l.tax)||0)/100):0;old.net+=lineNet*signed(d);old.vat+=tax*signed(d);old.total+=(lineNet+tax)*signed(d);old.count++;groups.set(name,old)}))}
   if(type==='compras') {const fees=(data.cardSettlements||[]).filter(s=>(branch==='all'||s.branchId===branch)&&s.date>=from&&s.date<=to&&s.fee>0);if(fees.length)groups.set('Cargos de tarjetas',{name:'Cargos de tarjetas',net:fees.reduce((n,s)=>n+s.fee,0),vat:0,total:fees.reduce((n,s)=>n+s.fee,0),count:fees.length})}
   rows=Array.from(groups.values()).map(r=>({...r,net:money(r.net),vat:money(r.vat),total:money(r.total)}));columns=[{key:'name',label:type==='ventas'?'Agrupación':'Centro de costos'},{key:'count',label:'Operaciones'},{key:'net',label:'Neto'},{key:'vat',label:'IVA'},{key:'total',label:'Total'}]
 } else if(type==='impositivos') {
   rows=invoices.filter(d=>d.letter!=='X'||includeInternal).map(d=>({id:d.id,date:dateLabel(d.date),side:d.side==='cliente'?'Ventas':'Compras',number:d.number,original:d.side==='proveedor'&&supplierOriginal(data,d.id)?supplierOriginalLabel(supplierOriginal(data,d.id)!):'—',cuit:d.side==='proveedor'&&supplierOriginal(data,d.id)?supplierOriginal(data,d.id)!.preview.input.issuerCuit:data.parties.find(p=>p.id===d.partyId)?.cuit,party:data.parties.find(p=>p.id===d.partyId)?.name,net:money(d.net*signed(d)),vat:money(d.vat*signed(d)),perceptions:money(d.perceptions*signed(d)),total:money(d.total*signed(d)),state:d.letter==='X'?'Interno X':d.side==='proveedor'?(supplierOriginal(data,d.id)?'Datos de original · sin constatación':'Falta identificar original'):fiscalRecordLabel(d.fiscal)}))
   columns=[{key:'date',label:'Fecha'},{key:'side',label:'Libro'},{key:'number',label:'Referencia'},{key:'original',label:'Original proveedor'},{key:'cuit',label:'CUIT'},{key:'party',label:'Contraparte'},{key:'net',label:'Neto'},{key:'vat',label:'IVA'},{key:'perceptions',label:'Percepciones'},{key:'total',label:'Total'},{key:'state',label:'Estado'}]
 } else if(type==='inventario') {
   rows=data.products.filter(p=>p.kind==='Producto').map(p=>{const moves=data.stockMoves.filter(m=>m.productId===p.id&&(branch==='all'||m.branchId===branch)&&m.date<=to),available=moves.reduce((n,m)=>n+m.quantity,0);return {id:p.id,sku:p.sku,name:p.name,category:p.category,quantity:available,minimum:p.minimum,state:available<p.minimum?'Bajo mínimo':'Disponible',value:money(Math.round(available*p.cost))}})
   columns=[{key:'sku',label:'SKU'},{key:'name',label:'Descripción'},{key:'category',label:'Rubro'},{key:'quantity',label:'Stock al cierre'},{key:'minimum',label:'Mínimo'},{key:'state',label:'Estado'},{key:'value',label:'Costo de referencia'}]
 } else {
   rows=data.masters.treasury.filter(t=>branch==='all'||t.branchId===branch).map(t=>{const movements=data.treasuryMoves.filter(m=>m.treasuryId===t.id&&m.date>=from&&m.date<=to);const opening=data.treasuryMoves.filter(m=>m.treasuryId===t.id&&m.date<from).reduce((n,m)=>n+m.amount,0);return {id:t.id,name:t.name,type:t.type,opening:money(opening),in:money(movements.filter(m=>m.amount>0).reduce((n,m)=>n+m.amount,0)),out:money(-movements.filter(m=>m.amount<0).reduce((n,m)=>n+m.amount,0)),balance:money(opening+movements.reduce((n,m)=>n+m.amount,0))}})
   columns=[{key:'name',label:'Caja / cuenta'},{key:'type',label:'Tipo'},{key:'opening',label:'Saldo inicial'},{key:'in',label:'Ingresos'},{key:'out',label:'Egresos'},{key:'balance',label:'Saldo final'}]
 }
 return <Page title={titles[type]||'Reporte'} subtitle="Filtrá el período y la sucursal desde el selector superior."><Panel><div className="form-grid three"><Field label="Desde"><DateInput value={from} onChange={e=>setFrom(e.target.value)}/></Field><Field label="Hasta"><DateInput value={to} onChange={e=>setTo(e.target.value)}/></Field>{type==='ventas'&&<Field label="Agrupar por"><select value={group} onChange={e=>setGroup(e.target.value)}><option value="cliente">Cliente</option><option value="rubro">Rubro</option></select></Field>}{type==='impositivos'&&<Field label="Incluir internos X"><input type="checkbox" checked={includeInternal} onChange={e=>setIncludeInternal(e.target.checked)}/></Field>}</div></Panel>{type==='impositivos'&&<Hint>Libro de trabajo: no constituye una presentación de IVA Simple. Las identificaciones de proveedores están sin constatación y las ventas pueden estar pendientes de CAE. Las notas de crédito restan. Los comprobantes C no discriminan IVA.</Hint>}{type==='inventario'&&<Hint>Existencias acumuladas hasta la fecha de cierre. El costo de referencia no representa la valuación conservada. El inventario valorizado y costo de ventas están disponibles en Contabilidad → Valuación de inventario. No incluye ajustes por inflación ni comparación con valor recuperable.</Hint>}<DataTable title={titles[type]} rows={rows} columns={columns}/>{type==='impositivos'&&<VatSalesPanel/>}{type==='impositivos'&&<VatPurchasesPanel/>}{type==='impositivos'&&<Panel title="Devengamientos y conciliaciones de ventas sin factura"><Hint>Estas constancias internas complementan el papel de trabajo. No son comprobantes fiscales ni filas para cargar directamente en IVA Simple. La conciliación descuenta el neto e IVA ya reconocidos para que la factura no los duplique. Una fecha contable distinta del nacimiento fiscal necesita revisar la imputación del impuesto.</Hint>{pendingRevenueInvoice&&<p role="alert">Hay ingresos con factura pendientes de conciliación al corte. El IVA registrado puede estar duplicado: conciliá antes de usar el papel de trabajo.</p>}<Metric label="IVA ventas registrado en el período" value={money(vatRecorded)} detail="Comprobantes seleccionados más devengamientos y descuentos; sujeto a revisión fiscal."/><DataTable title="IVA de ventas devengadas y conciliadas" rows={revenueTaxes.map(r=>({...r,date:dateLabel(r.date),net:money(r.net),vat:money(r.vat),total:money(r.total)}))} columns={[{key:'date',label:'Fecha contable'},{key:'number',label:'Constancia interna'},{key:'source',label:'Remito / factura'},{key:'kind',label:'Tratamiento'},{key:'net',label:'Neto ARS'},{key:'vat',label:'IVA ARS'},{key:'total',label:'Total ARS'}]}/></Panel>}</Page>
}
export function AccountsSummary() { return <AccountsAgingPage/> }
export function InventoryPage({adjustment=false,movements=false}:{adjustment?:boolean;movements?:boolean}) {
 const {data,branch,transact}=useStore()
 const [productId,setProductId]=useState(''),[depositId,setDepositId]=useState('principal'),[quantity,setQuantity]=useState(0),[reason,setReason]=useState(''),[stockDate,setStockDate]=useState(today())
 // Import kept here to make adjustments use the same validation as imports and remits.
 return <Page title={adjustment?'Ajustes de stock':movements?'Movimientos de stock':'Inventario'} subtitle="Stock por artículo y depósito. Los ajustes manuales requieren Administrador General.">
 {!movements&&!adjustment&&<Panel title="Disponibilidad por fecha"><Field label="Stock a la fecha"><DateInput value={stockDate} onChange={e=>{if(e.target.value)setStockDate(e.target.value)}}/></Field><Hint>La reserva de producción mantiene la existencia física y reduce lo disponible para otras salidas. Las salidas también revisan las reservas y movimientos posteriores.</Hint></Panel>}
 {adjustment&&<Panel title="Registrar ajuste"><form onSubmit={async e=>{e.preventDefault();if(await transact('/stock/ajustes','Ajustar stock',reason,{type:'stock.adjust',productId:productId,depositId:depositId,quantity:quantity,reason:reason,date:today()})) {setQuantity(0);setReason('')}}}><div className="form-grid"><Field label="Producto"><select required value={productId} onChange={e=>setProductId(e.target.value)}><option value="">Seleccionar…</option>{data.products.filter(p=>p.kind==='Producto').map(p=><option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}</select></Field><Field label="Depósito"><select value={depositId} onChange={e=>setDepositId(e.target.value)}>{data.masters.deposits.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></Field><Field label="Cantidad (+ ingreso / − egreso)"><input required type="number" step="any" value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></Field><Field label="Motivo obligatorio"><input required value={reason} onChange={e=>setReason(e.target.value)}/></Field></div><div className="form-footer"><button className="button">Registrar ajuste</button></div></form></Panel>}
 {movements||adjustment?<DataTable title="Movimientos de stock" rows={data.stockMoves.filter(m=>branch==='all'||m.branchId===branch).map(m=>({...m,date:dateLabel(m.date),sku:data.products.find(p=>p.id===m.productId)?.sku,name:data.products.find(p=>p.id===m.productId)?.name,deposit:data.masters.deposits.find(d=>d.id===m.depositId)?.name}))} columns={[{key:'date',label:'Fecha'},{key:'sku',label:'SKU'},{key:'name',label:'Descripción'},{key:'deposit',label:'Depósito'},{key:'quantity',label:'Cantidad'},{key:'reason',label:'Motivo / documento'}]}/>:<DataTable title="Inventario" rows={data.products.filter(p=>p.kind==='Producto').flatMap(p=>data.masters.deposits.filter(d=>branch==='all'||d.branchId===branch).map(d=>({id:`${p.id}-${d.id}`,sku:p.sku,name:p.name,deposit:d.name,quantity:data.stockMoves.filter(m=>m.productId===p.id&&m.depositId===d.id&&m.date<=stockDate).reduce((n,m)=>n+m.quantity,0),reserved:reservedMaterialQuantity(data,p.id,String(d.id),stockDate),available:materialAvailable(data,p.id,String(d.id),stockDate),minimum:p.minimum,state:materialAvailable(data,p.id,String(d.id),stockDate)<p.minimum?'Bajo mínimo':'Disponible'})))} columns={[{key:'sku',label:'SKU'},{key:'name',label:'Descripción'},{key:'deposit',label:'Depósito'},{key:'quantity',label:'Existencia física'},{key:'reserved',label:'Reservado para producción'},{key:'available',label:'Disponible para otras salidas'},{key:'minimum',label:'Mínimo'},{key:'state',label:'Estado'}]}/>}
 </Page>
}
