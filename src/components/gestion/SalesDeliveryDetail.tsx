import {dateLabel} from '@/domain/constants'
import {salesInvoiceReference, salesOrderDeliveries, salesOrderSellers} from '@/domain/engine'
import {exportPdf} from '@/domain/files'
import {deliveryProgress,unitSummary} from '@/domain/sales-lines'
import type {Document,State} from '@/domain/types'
import {useStore} from '@/state/context'
import {DataTable,Modal} from './UI'

export function SalesDeliveryDetail({state,document:d,onClose}:{state:State;document:Document;onClose:()=>void}){
 const {notify}=useStore()
 const order=d.kind==='pedido'
 const seller=salesOrderSellers(state).find(p=>p.id===d.seller)?.name||'Cliente directo'
 const customer=state.parties.find(p=>p.id===d.partyId)?.name||''
 const sku=(id:string)=>state.products.find(p=>p.id===id)?.sku||''
 const invoice=order?'':salesInvoiceReference(state,d)
 const deliveries=order?salesOrderDeliveries(state,d):[]
 const rows=deliveryProgress(state,d).map(line=>({
  Código:sku(line.productId),Descripción:line.description,Unidad:line.unit,
  ...(order?{Pedida:line.quantity,Remitida:line.delivered,Pendiente:line.pending}:{'Cantidad a remitir':line.quantity}),
 }))
 const linked=deliveries.map(delivery=>({Remito:delivery.number,Fecha:dateLabel(delivery.date),
  Artículos:delivery.lines.map(line=>sku(line.productId)+' × '+line.quantity).join(' · ')}))
 const title=(order?'Pedido de venta':'Remito de venta')+' · '+d.number
 const legend=[customer,dateLabel(d.date),order?'Vendedor: '+seller:'Cantidad: '+unitSummary(d.lines),
  invoice&&'Número de factura: '+invoice,d.observations].filter(Boolean).join(' · ')
 return <Modal title={title} onClose={onClose}>
  <p>{customer} · {dateLabel(d.date)}</p>
  {order?<p>Vendedor: {seller}</p>:<p>Cantidad: {unitSummary(d.lines)} · Número de factura: {invoice||'Pendiente de facturar'}</p>}
  {rows.length>0&&<DataTable search={false} exportable={false} rows={rows} columns={Object.keys(rows[0]).map(key=>({key,label:key}))}/>}
  {order&&<><h3>Remitos asociados</h3>{linked.length?<DataTable search={false} exportable={false} rows={linked}
   columns={Object.keys(linked[0]).map(key=>({key,label:key}))}/>:<p>Todavía no se registraron entregas.</p>}</>}
  <p>{d.observations}</p>
  <div className="form-footer"><button className="button secondary" onClick={()=>exportPdf(title,rows,d.number,{title,legend})
   .catch(()=>notify('Error: no se pudo generar el PDF del comprobante.'))}>Descargar PDF interno</button></div>
 </Modal>
}
