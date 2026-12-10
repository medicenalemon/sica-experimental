import {dateLabel,dateTimeLabel,money,parseCalendarDate} from '@/domain/constants'
import { useEffect, useRef, useState } from 'react'
import { Eye, Inbox, RotateCcw } from 'lucide-react'
import { Hint, Modal, Panel } from '@/components/gestion/UI'
import { recycleBinPath, recycleEntryExpiresAt } from '@/domain/recycle-bin'
import type {RecycleEntryDetails} from '@/domain/recycle-bin'
import { useRecycleBin } from '@/hooks/useRecycleBin'
import { useStore } from '@/state/context'

const entryTypes = { cliente: 'Cliente', proveedor: 'Proveedor', cheque: 'Cheque', 'factura-venta': 'Factura de venta', 'factura-compra': 'Factura de proveedor', cobro: 'Cobro', pago: 'Pago', transferencia: 'Transferencia de caja' }
const fieldLabels:Record<string,string>={id:'Identificador',name:'Nombre',number:'Número',code:'Código',kind:'Tipo',date:'Fecha',due:'Vencimiento',side:'Contraparte',branchId:'Sucursal',partyId:'Contraparte',tax:'IVA',net:'Neto',vat:'IVA',total:'Total',lines:'Renglones',payments:'Medios de pago',allocations:'Aplicaciones',observations:'Observaciones',responsible:'Responsable',productId:'Artículo',description:'Descripción',quantity:'Cantidad',unit:'Unidad',price:'Precio',discount:'Descuento',amount:'Importe',accountId:'Cuenta contable',debit:'Debe',credit:'Haber',treasuryId:'Cuenta de tesorería',documentId:'Comprobante',sourceId:'Origen',receiptId:'Cobro asociado',paymentId:'Pago asociado',reference:'Referencia',concept:'Concepto',method:'Medio',cuit:'CUIT',iva:'Condición IVA',address:'Domicilio',province:'Provincia',phone:'Teléfono',email:'Correo electrónico',paymentTerms:'Condición de pago',holder:'Titular',bank:'Banco',issued:'Fecha de emisión',reason:'Motivo',status:'Estado',before:'Estado anterior',after:'Estado registrado'}
const moneyFields=new Set(['net','vat','total','price','amount','debit','credit','perceptions'])

function valueLabel(key:string,value:unknown) {
 if(typeof value==='boolean')return value?'Sí':'No'
 if(typeof value==='number'&&moneyFields.has(key))return money(value)
 if(typeof value==='string'&&parseCalendarDate(value))return dateLabel(parseCalendarDate(value))
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value))return dateTimeLabel(value)
 return String(value??'')||'—'
}

function RecordDetails({record}:{record:object}) {
 return <dl className="recycle-detail-fields">{Object.entries(record).map(([key,value])=>{
  const grouped=Boolean(value&&typeof value==='object')
  return <div key={key} className={grouped?'recycle-detail-group':undefined}>
   <dt>{fieldLabels[key]??key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,letter=>letter.toUpperCase())}</dt>
   <dd>{Array.isArray(value)?(value.length?<ol>{value.map((item,index)=><li key={index}>{item&&typeof item==='object'?<RecordDetails record={item}/>:valueLabel(key,item)}</li>)}</ol>:'—')
    :value&&typeof value==='object'?<RecordDetails record={value}/>:valueLabel(key,value)}</dd>
  </div>
 })}</dl>
}

function EntryDetails({details}:{details:RecycleEntryDetails}) {
 const {entry,party}=details
 if(party)return <RecordDetails record={party}/>
 if('cheque' in entry)return <RecordDetails record={entry.cheque}/>
 if(!('operation' in entry)||!entry.operation)return null
 const {documents,entries,moves,commissions,chequeChanges}=entry.operation
 const groups=[
  ['Comprobantes',documents],['Asientos contables',entries],['Movimientos de tesorería',moves],
  ['Comisiones',commissions],['Vínculos de cheques',chequeChanges],
 ] as const
 return <div className="recycle-detail-sections">{groups.map(([title,records])=>records.length>0&&<section key={title}>
  <h3>{title}</h3>{records.map((record,index)=><RecordDetails key={index} record={record}/>)}
 </section>)}</div>
}

export default function RecycleBinPage() {
 const { busy, revision, transact, readRecycleEntry } = useStore()
 const { entries, needsCleanup } = useRecycleBin()
 const attemptedRevision = useRef<number | null>(null)
 const detailRequest=useRef(0)
 const [detail,setDetail]=useState<{id:string;label:string;details?:RecycleEntryDetails;error?:string}|null>(null)

 useEffect(() => {
  if (!needsCleanup) {
   attemptedRevision.current = null
   return
  }
  if (busy || attemptedRevision.current === revision) return
  attemptedRevision.current = revision
  void transact(recycleBinPath, 'Limpiar papelera', '', { type: 'recycle.purge' })
 }, [busy, needsCleanup, revision, transact])

 async function openDetail(id:string,label:string) {
  const request=++detailRequest.current
  setDetail({id,label})
  try{
   const details=await readRecycleEntry(id)
   if(detailRequest.current===request)setDetail({id,label,details})
  }catch(cause){
   if(detailRequest.current===request)setDetail({id,label,error:cause instanceof Error?cause.message:'No se pudo consultar el detalle.'})
  }
 }
 function closeDetail(){detailRequest.current++;setDetail(null)}

 return <div className="page-container erp-page recycle-bin-page">
  <header className="page-heading">
   <div>
    <h1>Papelera de reciclaje</h1>
    <p>Elementos eliminados por tu usuario. Se conservan durante 7 días desde su eliminación.</p>
   </div>
  </header>
  <Hint>La papelera permite restaurar clientes, proveedores, cheques sin aplicación, facturas, cobros, pagos y transferencias de caja. Los elementos vencidos se quitan automáticamente al abrir esta sección.</Hint>
  <Panel title="Tus elementos eliminados">
   <p className="muted recycle-bin-count" aria-live="polite">{entries.length} {entries.length === 1 ? 'registro' : 'registros'}</p>
   {entries.length ? <div className="table-scroll">
    <table className="erp-table" aria-label="Tus elementos eliminados">
     <thead><tr><th>Elemento</th><th>Tipo</th><th>Fecha de eliminación</th><th>Disponible hasta</th><th>Acciones</th></tr></thead>
     <tbody>{entries.sort((a,b) => b.deletedAt - a.deletedAt).map(entry => <tr key={entry.id}>
      <td>{entry.label}</td>
      <td>{entryTypes[entry.kind]}</td>
      <td>{dateTimeLabel(entry.deletedAt)}</td>
      <td>{dateTimeLabel(recycleEntryExpiresAt(entry))}</td>
      <td><div className="actions recycle-bin-actions">
       <button type="button" className="button secondary small" aria-label={`Detalle de ${entry.label}`} onClick={()=>void openDetail(entry.id,entry.label)}>
        <Eye size={14} aria-hidden="true"/>Detalle
       </button>
       <button type="button" className="button secondary small" aria-label={`Restaurar ${entry.label}`} disabled={busy}
        onClick={() => void transact(recycleBinPath, 'Restaurar elemento', entry.label, { type: 'recycle.restore', id: entry.id })}>
        <RotateCcw size={14} aria-hidden="true"/>Restaurar
       </button>
      </div></td>
     </tr>)}</tbody>
    </table>
   </div> : <div className="empty-state"><Inbox size={36} aria-hidden="true"/><h3>Todavía no hay registros.</h3></div>}
  </Panel>
  {detail&&entries.some(entry=>entry.id===detail.id)&&<Modal title={`Detalle · ${detail.label}`} onClose={closeDetail}>
   {detail.error?<p className="form-error" role="alert">{detail.error}</p>:detail.details?<EntryDetails details={detail.details}/>:<p role="status">Consultando detalle…</p>}
   <div className="form-footer"><button type="button" className="button secondary" onClick={closeDetail}>Cerrar</button></div>
  </Modal>}
 </div>
}
