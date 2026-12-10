import {dateLabel,dateTimeLabel,money,parseCalendarDate} from '@/domain/constants'
import { useEffect, useRef, useState } from 'react'
import { Eye, Inbox, RotateCcw } from 'lucide-react'
import { Hint, Modal, Panel } from '@/components/gestion/UI'
import { recycleBinPath, recycleEntryExpiresAt, recycleOperationSummary } from '@/domain/recycle-bin'
import type {RecycleEntry,RecycleEntryDetails} from '@/domain/recycle-bin'
import { useRecycleBin } from '@/hooks/useRecycleBin'
import { useStore } from '@/state/context'
import CommercialDocumentPreview from './CommercialDocumentPreview'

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
 const { busy, data, revision, transact, readRecycleEntry } = useStore()
 const { entries, needsCleanup } = useRecycleBin()
 const attemptedRevision = useRef<number | null>(null)
 const detailRequest=useRef(0)
 const [detail,setDetail]=useState<{id:string;label:string;details?:RecycleEntryDetails;error?:string;showDocument:boolean}|null>(null)

 useEffect(() => {
  if (!needsCleanup) {
   attemptedRevision.current = null
   return
  }
  if (busy || attemptedRevision.current === revision) return
  attemptedRevision.current = revision
  void transact(recycleBinPath, 'Limpiar papelera', '', { type: 'recycle.purge' })
 }, [busy, needsCleanup, revision, transact])

 async function openDetail(entry:RecycleEntry,showDocument=false) {
  const {id,label}=entry
  const request=++detailRequest.current
  setDetail({id,label,showDocument})
  try{
   const details=await readRecycleEntry(id)
   if(detailRequest.current===request)setDetail({id,label,details,showDocument})
  }catch(cause){
   if(detailRequest.current===request)setDetail({id,label,showDocument,error:cause instanceof Error?cause.message:'No se pudo consultar el detalle.'})
  }
 }
 function closeDetail(){detailRequest.current++;setDetail(null)}
 const activeDetail=detail&&entries.some(entry=>entry.id===detail.id)?detail:null
 const detailEntry=activeDetail?.details?.entry
 const document=detailEntry&&'operation' in detailEntry?detailEntry.operation?.documents[0]:undefined
 const preview=activeDetail?.details?.preview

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
   {entries.length ? <div className="table-scroll recycle-bin-table-scroll" tabIndex={0} role="region" aria-label="Elementos eliminados">
    <table className="erp-table recycle-bin-table" aria-label="Tus elementos eliminados">
     <thead><tr><th scope="col">Comprobante / elemento</th><th scope="col">Tipo</th><th scope="col">Cliente / proveedor</th><th scope="col">Monto original</th><th scope="col">Fecha de eliminación</th><th scope="col">Disponible hasta</th><th scope="col">Acciones</th></tr></thead>
     <tbody>{entries.sort((a,b) => b.deletedAt - a.deletedAt).map(entry => {
      const summary='partyId' in entry?{}:'cheque' in entry?{amount:entry.cheque.amount}:recycleOperationSummary(data,entry)
      return <tr key={entry.id}>
      <td className="recycle-bin-reference">{entry.label}</td>
      <td className="recycle-bin-kind">{entryTypes[entry.kind]}</td>
      <td className="recycle-bin-party">{summary.partyName||'—'}</td>
      <td className="numeric">{summary.amount===undefined?'—':money(summary.amount)}</td>
      <td className="recycle-bin-date">{dateTimeLabel(entry.deletedAt)}</td>
      <td className="recycle-bin-date">{dateTimeLabel(recycleEntryExpiresAt(entry))}</td>
      <td><div className="actions recycle-bin-actions">
       {summary.hasDocument&&<button type="button" className="button secondary small" aria-label={`Comprobante ${entry.label}`} onClick={()=>void openDetail(entry,true)}>
        <Eye size={14} aria-hidden="true"/>Comprobante
       </button>}
       <button type="button" className="button secondary small" aria-label={`Detalle de ${entry.label}`} onClick={()=>void openDetail(entry)}>
        <Eye size={14} aria-hidden="true"/>Detalle
       </button>
       <button type="button" className="button secondary small" aria-label={`Restaurar ${entry.label}`} disabled={busy}
        onClick={() => void transact(recycleBinPath, 'Restaurar elemento', entry.label, { type: 'recycle.restore', id: entry.id })}>
        <RotateCcw size={14} aria-hidden="true"/>Restaurar
       </button>
      </div></td>
     </tr>})}</tbody>
    </table>
   </div> : <div className="empty-state"><Inbox size={36} aria-hidden="true"/><h3>Todavía no hay registros.</h3></div>}
  </Panel>
  {activeDetail&&(activeDetail.showDocument&&document&&preview
   ?<CommercialDocumentPreview document={document} state={data} recycled={preview} onClose={()=>setDetail({...activeDetail,showDocument:false})}/>
   :<Modal title={`${activeDetail.showDocument?'Comprobante':'Detalle'} · ${activeDetail.label}`} onClose={closeDetail}>
    {document&&preview&&<div className="recycle-detail-actions">
     <button type="button" className="button secondary small" onClick={()=>setDetail({...activeDetail,showDocument:true})}>
      <Eye size={14} aria-hidden="true"/>Ver comprobante original
     </button>
    </div>}
    {activeDetail.error?<p className="form-error" role="alert">{activeDetail.error}</p>:activeDetail.details?<EntryDetails details={activeDetail.details}/>:<p role="status">Consultando comprobante y detalle…</p>}
    <div className="form-footer"><button type="button" className="button secondary" onClick={closeDetail}>Cerrar</button></div>
   </Modal>)}
 </div>
}
