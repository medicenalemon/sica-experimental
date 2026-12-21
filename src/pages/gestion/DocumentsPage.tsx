import type {StatementDeliveryResult} from '@/domain/statement-delivery'
import {customerDocumentPath} from '@/domain/statement-delivery'
import {contactDestinations} from '@/domain/contact-drafts'
import {useStatementDelivery} from '@/hooks/useStatementDelivery'
import {DeliveryDialog,ProductLookup,VariantDialog} from '@/components/gestion/SalesPicking'
import {SalesDeliveryDetail} from '@/components/gestion/SalesDeliveryDetail'
import {SaleInvoiceDownload} from '@/components/gestion/SaleInvoiceDownload'
import {salesInvoiceLines,salesInvoiceReference,salesOrderSellers} from '@/domain/engine'
import {deliverySelection,productFamily,unitSummary} from '@/domain/sales-lines'
import {validateCombo} from '@/domain/combo-components'
import {nextDocumentNumber} from '@/domain/document-numbering'
import DateInput from '@/components/shared/DateInput'
import ProductEditor from '@/components/gestion/ProductEditor'
import InvoicePartySelect from '@/components/gestion/InvoicePartySelect'
import {PartyEditor} from './PartiesPage'
import RecycleOperationButton from '@/components/gestion/RecycleOperationButton'
import { fiscalDocumentProtected, recyclableDocumentKind } from '@/domain/recycle-operations'
import {fiscalRecordLabel} from '@/domain/fiscal'
import SupplierOriginalModal from './SupplierOriginalModal'
import CommercialDocumentPreview from './CommercialDocumentPreview'
import {formatSupplierNumber,parseSupplierNumber,supplierOriginal} from '@/domain/supplier-originals'
import {serviceAccrualActive} from '@/domain/service-accruals'
import BankSelect from '@/components/gestion/BankSelect'
import FiscalModal from './FiscalModal'
import { expandCombo,mergeComboLines,convertLinePrices } from '@/domain/combos'
import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import { Plus, Save, Trash2, Eye, ArrowRight } from 'lucide-react'
import type { Document, Kind, Letter, Line, Side, Payment, Cheque, Party, Product } from '@/domain/types'
import { canAccess } from '@/domain/permissions'
import { useStore } from '@/state/context'
import {totals, lineTotals, outstanding, remainingLines, suggestedLetter, isCardPayment} from '@/domain/engine'
import { cents, dateLabel, money, paymentMethods, taxRates, taxTypes, today, uid, units, provinces } from '@/domain/constants'
import { Page, Panel, Field, Hint, DataTable, Back, Modal } from '@/components/gestion/UI'
import { exportPdf } from '@/domain/files'
import { downloadAccountStatement } from '@/domain/account-statements'
import { agendaPointsFor, participatesInRewards } from '@/domain/agenda'
import OperationCelebration from '@/components/gestion/OperationCelebration'
import RegisteredInvoice from '@/components/gestion/RegisteredInvoice'

type SavedOperation={kind:'note';documentId:string;delivery?:StatementDeliveryResult[]}|{kind:'invoice';documentId:string;earned?:number;delivery?:StatementDeliveryResult[]}|{kind:'collection';amount:number;points?:number;earned?:number}
type SalePdfTab = { documentId: string; tab: Window | null }

export function SalesInvoiceOutlet() {
 const preview = useRef<SalePdfTab | null>(null)
 return <Outlet context={preview}/>
}

function reserveInvoicePdfTab() {
 // Reserve the tab while the submit event still has the browser's user activation.
 let tab:Window|null=null
 try {
  tab=window.open('about:blank','_blank')
  if(tab){
   tab.opener=null
   tab.document.title='Preparando factura'
   tab.document.body.textContent='Preparando el PDF de la factura…'
  }
  return tab
 } catch {
  tab?.close()
  return null
 }
}

const labels:Record<Kind,string>={factura:'Factura',credito:'Nota de crédito',debito:'Nota de débito',cobro:'Recibo de cobro',pago:'Orden de pago',pedido:'Nota de pedido',remito:'Remito','orden-compra':'Orden de compra',saldo:'Saldo inicial'}
export default function DocumentsPage({side,kind,form=false,notes=false}:{side:Side;kind:Kind;form?:boolean;notes?:boolean}) {
 const {data,branch,session,mode}=useStore(),[params]=useSearchParams()
 const location=useLocation(),navigate=useNavigate()
 const preview=useOutletContext<{current:SalePdfTab|null}|undefined>()
 const [saved,setSaved]=useState<{key:string;operation:SavedOperation}|null>(null)
 useEffect(()=>{
  const operation=location.state?.savedOperation as SavedOperation|undefined
  if(!form&&side==='cliente'&&((kind==='factura'&&operation?.kind==='invoice')||(kind==='cobro'&&operation?.kind==='collection')||(notes&&operation?.kind==='note'))){
   setSaved({key:location.key,operation})
   void navigate({pathname:location.pathname,search:location.search},{replace:true,state:null})
  }
 },[form,kind,notes,side,location.key,location.pathname,location.search,location.state,navigate])
 const savedOperation=saved?.operation
 const registeredId=savedOperation&&(savedOperation.kind==='invoice'||savedOperation.kind==='note')?savedOperation.documentId:undefined
 const registeredInvoice=registeredId&&data.documents.find(document=>document.id===registeredId)
 const [fiscalDocument,setFiscalDocument]=useState(''),[supplierDocument,setSupplierDocument]=useState('')
 const [remitOrder,setRemitOrder]=useState<Document|null>(null)
 const order=side==='cliente'&&kind==='pedido',delivery=side==='cliente'&&kind==='remito'
 const sellers=order?salesOrderSellers(data):[]
 const linkedInvoice=(d:Document)=>d.side==='cliente'?salesInvoiceReference(data,d):data.documents.find(x=>x.kind==='factura'&&x.sourceId===d.id)?.number
 const [detail,setDetail]=useState<Document|null>(null)
 const base=side==='cliente'?'/clientes':'/proveedores'
 const listPath=kind==='factura'?`${base}/${side==='cliente'?'ventas':'compras'}`:kind==='credito'||kind==='debito'?`${base}/notas`:kind==='cobro'?`${base}/cobros`:kind==='pago'?`${base}/pagos`:kind==='pedido'?`${base}/pedidos`:kind==='orden-compra'?`${base}/ordenes`:`${base}/remitos`
 const formPath=kind==='factura'?`${listPath}/factura`:kind==='credito'?`${listPath}/credito`:kind==='debito'?`${listPath}/debito`:`${listPath}/nuevo`
 if(form)return <DocumentForm key={`${side}-${kind}-${params.get('source')}`} side={side} kind={kind} listPath={listPath}/>
 const rows=data.documents.filter(d=>d.side===side&&(notes?['credito','debito'].includes(d.kind):d.kind===kind)&&(branch==='all'||d.branchId===branch))
 return <Page title={notes?'Notas de crédito y débito':({factura:side==='cliente'?'Facturas de venta':'Facturas de compra',credito:'Notas de crédito',debito:'Notas de débito',cobro:'Recibos de cobro',pago:'Órdenes de pago',pedido:'Notas de pedido',remito:side==='cliente'?'Remitos de venta':'Remitos de compra','orden-compra':'Órdenes de compra',saldo:'Saldos iniciales'} as Record<Kind,string>)[kind]} subtitle="Operaciones de gestión interna vinculadas a cuentas corrientes, tesorería y contabilidad." actions={notes?<><Link className="button" to={`${listPath}/credito`}><Plus size={16}/>Nota de crédito</Link><Link className="button secondary" to={`${listPath}/debito`}>Nota de débito</Link></>:<Link className="button" to={formPath}><Plus size={16}/>{labels[kind]}</Link>}>
  {saved&&savedOperation&&savedOperation.kind!=='note'&&<OperationCelebration key={saved.key} celebration={savedOperation}/>}
  {registeredInvoice&&side==='cliente'&&(kind==='factura'||notes)&&<RegisteredInvoice key={registeredInvoice.id} document={registeredInvoice} state={data}
   delivery={savedOperation?.kind==='invoice'||savedOperation?.kind==='note'?savedOperation.delivery:undefined}
   pdfTab={kind==='factura'?(preview?.current?.documentId===registeredInvoice.id?preview.current.tab:null):undefined}/>}
  {kind==='factura'&&side==='cliente'&&<Hint>Los comprobantes nuevos se registran con una referencia interna. Revisá su autorización y ambiente desde ARCA; los resultados de prueba no tienen validez fiscal.</Hint>}
  {side==='proveedor'&&['factura','credito','debito'].includes(kind)&&<Hint>Registrá el original del proveedor desde «Identificar original». SICA conserva su referencia interna; no emite ni autoriza ese documento por el proveedor.</Hint>}
  {side==='proveedor'&&kind==='factura'&&canAccess(session,'/contabilidad/servicios-devengados')&&data.serviceAccruals?.some(a=>rows.some(d=>d.sourceId===a.sourceId)&&serviceAccrualActive(data,a.id)&&!data.serviceSettlements?.some(s=>s.accrualId===a.id))&&<Hint>Hay facturas de servicios con estimaciones pendientes. Revisá la <Link to="/contabilidad/servicios-devengados">conciliación de servicios</Link> para evitar duplicar gasto y pasivo.</Hint>}
  {['pedido','remito','orden-compra'].includes(kind)&&<Hint>Pedido → entrega parcial o total mediante remito → factura. En este circuito, el stock se actualiza al guardar el remito.</Hint>}
  <DataTable title={labels[kind]} rows={rows.map(d=>{
   const original=supplierOriginal(data,d.id)?.preview.input
   return {...d,quantity:unitSummary(d.lines),invoiceNumber:delivery?linkedInvoice(d):'',sellerName:order?sellers.find(s=>s.id===d.seller)?.name||'Cliente directo':'',original:original?formatSupplierNumber(d.letter,original.point,original.number):d.supplierReference||(d.letter==='X'?d.number:'Sin identificar'),client:data.parties.find(p=>p.id===d.partyId)?.name,date:dateLabel(d.date),accountingDate:dateLabel(d.inventoryCostDate||d.date),total:money(d.total),status:d.side==='proveedor'&&['factura','credito','debito'].includes(d.kind)&&d.letter!=='X'?(original?'Recibido · sin constatación':'Falta identificar original'):d.kind==='pedido'||d.kind==='orden-compra'?remainingLines(data,d).length?'Pendiente de remitir':'Completado':d.kind==='remito'?linkedInvoice(d)?'Facturado':'Pendiente de facturar':mode==='server'&&d.fiscal?fiscalRecordLabel(d.fiscal):d.fiscalStatus==='pendiente'?'Sin CAE · interno':'Interno'}
  })} columns={[{key:'number',label:'Referencia interna'},...(side==='proveedor'&&['factura','credito','debito'].includes(kind)?[{key:'original',label:'Original proveedor'}]:[]),{key:'date',label:'Fecha'},...(delivery?[{key:'quantity',label:'Cantidad'},{key:'invoiceNumber',label:'Número de factura'}]:[{key:'accountingDate',label:'Registro contable'}]),{key:'client',label:side==='cliente'?'Cliente':'Proveedor'},...(order?[{key:'sellerName',label:'Vendedor'}]:delivery?[]:[{key:'total',label:'Total ARS'}]),{key:'status',label:'Estado'},{key:'actions',label:'Acciones',render:r=>{const d=rows.find(d=>d.id===r.id)!;return <div className="actions"><button className="button secondary small" onClick={()=>setDetail(d)}><Eye size={14}/>Ver</button>
   {d.side==='cliente'&&d.kind==='factura'&&<SaleInvoiceDownload invoice={d}/>}
   {recyclableDocumentKind(d)&&canAccess(session,listPath)&&<RecycleOperationButton id={d.id} label={d.number} blocked={fiscalDocumentProtected(d)?'El comprobante tiene una solicitud ARCA protegida.':undefined}/>}{d.side==='proveedor'&&['factura','credito','debito'].includes(d.kind)&&d.letter!=='X'&&canAccess(session,listPath)&&<button className="button secondary small" onClick={()=>setSupplierDocument(d.id)}>Identificar original</button>}{d.side==='cliente'&&['factura','credito','debito'].includes(d.kind)&&d.letter!=='X'&&canAccess(session,listPath)&&<button className="button secondary small" onClick={()=>setFiscalDocument(d.id)}>ARCA</button>}{d.kind==='pedido'&&canAccess(session,'/clientes/remitos')&&remainingLines(data,d).length>0&&<button type="button" className="button secondary small" onClick={()=>setRemitOrder(d)}><ArrowRight size={14}/>Remitir</button>}
   {d.kind==='orden-compra'&&remainingLines(data,d).length>0&&<Link className="button secondary small" to={`${base}/remitos/nuevo?source=${d.id}`}><ArrowRight size={14}/>Remitir</Link>}{canAccess(session,`${base}/${side==='cliente'?'ventas':'compras'}`)&&d.kind==='remito'&&!linkedInvoice(d)&&<Link className="button secondary small" to={`${base}/${side==='cliente'?'ventas':'compras'}/factura?source=${d.id}`}>Facturar</Link>}</div>}}]}/>
  {order&&remitOrder&&<DeliveryDialog state={data} order={remitOrder} onClose={()=>setRemitOrder(null)}
   apply={quantities=>{setRemitOrder(null);navigate('/clientes/remitos/nuevo?source='+encodeURIComponent(remitOrder.id),{state:{deliveryQuantities:quantities}})}}/>}
  {supplierDocument&&<SupplierOriginalModal documentId={supplierDocument} onClose={()=>setSupplierDocument('')}/>}
  {fiscalDocument&&<FiscalModal documentId={fiscalDocument} onClose={()=>setFiscalDocument('')}/>}
  {detail&&(order||delivery?<SalesDeliveryDetail state={data} document={detail} onClose={()=>setDetail(null)}/>:['factura','credito','debito','cobro','pago'].includes(detail.kind)
   ?<CommercialDocumentPreview key={detail.id} document={detail} state={data} onClose={()=>setDetail(null)}/>
   :<Modal title={detail.number} onClose={()=>setDetail(null)}>
    <p>{data.parties.find(p=>p.id===detail.partyId)?.name} · {dateLabel(detail.date)}</p>
    <p className="badge">Documento interno</p>
    {detail.lines.length>0&&<DataTable search={false} exportable={false} rows={detail.lines.map(line=>({...line,sku:data.products.find(p=>p.id===line.productId)?.sku,price:money(line.price),total:money(lineTotals(line,detail.letter).total)}))} columns={[{key:'sku',label:'SKU'},{key:'description',label:'Descripción'},{key:'quantity',label:'Cantidad'},{key:'price',label:'Precio'},{key:'discount',label:'Desc. %',render:r=>`${Number(Number(r.discount).toFixed(6))} %`},{key:'total',label:'Total'}]}/>}
    {detail.taxIdentity&&<Hint>Identidad impositiva conservada al registrar: empresa {detail.taxIdentity.company.name} · {detail.taxIdentity.company.cuit||'CUIT pendiente'}; contraparte {detail.taxIdentity.counterparty.name} · {detail.taxIdentity.counterparty.cuit||'CUIT pendiente'}. Datos declarados del catálogo, sin constatación externa.</Hint>}
    <div className="total-strip"><span>Neto {money(detail.net)}</span><span>IVA {money(detail.vat)}</span><strong>Total {money(detail.total)}</strong></div>
    <p>{detail.observations}</p>
    <div className="form-footer"><button className="button secondary" onClick={()=>exportPdf(detail.number,[{Referencia:detail.number,Contraparte:data.parties.find(p=>p.id===detail.partyId)?.name,Fecha:dateLabel(detail.date),Neto:money(detail.net),IVA:money(detail.vat),Total:money(detail.total),Estado:'INTERNO / SIN VALIDEZ FISCAL',Observaciones:detail.observations}])}>Descargar PDF interno</button></div>
   </Modal>)}
 </Page>
}
function DocumentForm({side,kind,listPath}:{side:Side;kind:Kind;listPath:string}) {
 const {data,session,branch,busy,transact,currentData,notify}=useStore(),navigate=useNavigate(),[params]=useSearchParams()
 const preview=useOutletContext<{current:SalePdfTab|null}|undefined>()
 const location=useLocation()
 const order=side==='cliente'&&kind==='pedido',delivery=side==='cliente'&&kind==='remito'
 const unvalued=order||delivery
 const source=data.documents.find(d=>d.id===params.get('source')&&d.side===side&&(kind==='remito'?d.kind===(delivery?'pedido':'orden-compra'):kind==='factura'?d.kind==='remito':d.kind==='factura'))
 const [deductStock,setDeductStock]=useState(false)
 const [seller,setSeller]=useState('')
 const [variants,setVariants]=useState<{product:Product;index:number}|null>(null)
 const [preparing,setPreparing]=useState(false)
 const sellers=order?salesOrderSellers(data):[]
 const [partyId,setPartyId]=useState(source?.partyId||'')
 const [branchId,setBranchId]=useState(source?.branchId||(branch==='all'?data.masters.branches.find(b=>b.active)?.id||'':branch))
 const [date,setDate]=useState(today()),[due,setDue]=useState(today())
 const sourceParty=data.parties.find(p=>p.id===source?.partyId)
 const defaultLetter:Letter=side==='cliente'?suggestedLetter(data.settings.iva,sourceParty?.iva||'Responsable Inscripto'):suggestedLetter(sourceParty?.iva||'Responsable Inscripto',data.settings.iva)
 const [letter,setLetter]=useState<Letter>(['cobro','pago'].includes(kind)?'X':defaultLetter)
 const [sourceId,setSourceId]=useState(source?.id||'')
 function listFor(id:string,requested?:string){
  const choices=data.masters.priceLists.filter(l=>l.branchId===id)
  return choices.find(l=>l.id===requested)?.id||choices[0]?.id||''
 }
 const [priceList,setPriceList]=useState(()=>listFor(branchId,source?.priceList||sourceParty?.priceList))
 const [lines,setLines]=useState<Line[]>(()=>{
  if(!source)return []
  if(kind==='remito'){
   const pending=remainingLines(data,source)
   const chosen=location.state?.deliveryQuantities
   if(delivery&&chosen){
    try{return deliverySelection(pending,chosen)}catch{return []}
   }
   return pending
  }
  if(kind==='factura')return side==='cliente'&&!source.valued?salesInvoiceLines(data,source,defaultLetter,priceList):convertLinePrices(source.lines,source.letter,defaultLetter)
  return source.lines.map(line=>({...line}))
 })
 const [payments,setPayments]=useState<Payment[]>([])
 const [perceptions,setPerceptions]=useState('0'),[jurisdiction,setJurisdiction]=useState(data.settings.province),[certificate,setCertificate]=useState('')
 const [observations,setObservations]=useState(''),[costCenter,setCostCenter]=useState('')
 const [identifyReceived,setIdentifyReceived]=useState(true),[receivedNumber,setReceivedNumber]=useState(''),[supplierReference,setSupplierReference]=useState(''),[receivedAuthorization,setReceivedAuthorization]=useState<'Sin consignar'|'CAE'|'CAEA'|'CAI'>('Sin consignar'),[receivedCode,setReceivedCode]=useState(''),[receivedExpires,setReceivedExpires]=useState('')
 const [depositId,setDepositId]=useState(()=>{const choices=data.masters.deposits.filter(d=>d.branchId===branchId&&d.active!==false);return choices.find(d=>d.id===source?.depositId)?.id||choices[0]?.id||''})
 const [official,setOfficial]=useState(false),[valued,setValued]=useState(true)

 const [allocations,setAllocations]=useState<Record<string,number>>({})
 const [chequeOpen,setChequeOpen]=useState(false)
 const [quickEditor,setQuickEditor]=useState<'party'|'product'|null>(null)
 const [newCustomer,setNewCustomer]=useState('')
 const saleInvoice=side==='cliente'&&kind==='factura'
 const purchaseInvoice=side==='proveedor'&&kind==='factura'
 const partyLabel=side==='cliente'?'Cliente':'Proveedor'
 const availableParties=data.parties.filter(p=>p.side===side&&!p.archived)
 const partyEditorTitle=side==='cliente'?'Alta de cliente':'Alta de proveedor'
 const [comboId,setComboId]=useState(''),[comboCount,setComboCount]=useState(1),[detailError,setDetailError]=useState('')
 const receipt=['cobro','pago'].includes(kind),invoice=['factura','credito','debito'].includes(kind)
 const party=data.parties.find(p=>p.id===partyId)
 const deliverySettings=useStatementDelivery(Boolean(party&&customerDocumentPath({side,kind})))
 const destinations=contactDestinations(party??{})
 const automaticChannels=deliverySettings?.autoSendInvoices?[
  ...(deliverySettings.email&&destinations.email?['Email']:[]),
  ...(deliverySettings.whatsapp&&destinations.whatsapp?['WhatsApp']:[]),
 ]:[]
 const issuer=side==='cliente'?data.settings.iva:party?.iva||'Responsable Inscripto'
 const receptor=side==='cliente'?party?.iva||'Responsable Inscripto':data.settings.iva
 const actualLetter=invoice||receipt?letter:'X'
 const identifyOriginal=side==='proveedor'&&invoice&&actualLetter!=='X'&&identifyReceived
 const purchaseBranch=data.masters.branches.find(branch=>branch.id===branchId)
 const proposedNumber=purchaseInvoice&&actualLetter==='X'&&purchaseBranch
  ?nextDocumentNumber(data,{kind,letter:actualLetter,branchId},purchaseBranch.point):''
 const sum=receipt?{net:0,vat:0,perceptions:0,total:payments.reduce((n,p)=>n+p.amount,0)}:totals(lines,actualLetter,cents(perceptions))
 const selectedSource=data.documents.find(d=>d.id===sourceId)
 const linkedOrder=delivery&&selectedSource?.kind==='pedido'?selectedSource:undefined
 const pendingLines=linkedOrder?remainingLines(data,linkedOrder):undefined
 const products=pendingLines?data.products.filter(p=>pendingLines.some(line=>line.productId===p.id)):data.products
 const locked=kind==='factura'&&Boolean(selectedSource)
 const sources=data.documents.filter(d=>d.side===side&&d.partyId===partyId&&d.branchId===branchId&&(kind==='remito'?d.kind===(side==='cliente'?'pedido':'orden-compra'):['credito','debito'].includes(kind)?d.kind==='factura':d.kind==='remito')&&(!saleInvoice||!salesInvoiceReference(data,d))&&(!delivery||remainingLines(data,d).length>0))
 const pending=data.documents.filter(d=>d.side===side&&d.partyId===partyId&&d.branchId===branchId&&['factura','debito','saldo'].includes(d.kind)&&d.total>0&&outstanding(data,d)>0)
 const futureApplications=pending.some(d=>d.date>date&&(allocations[d.id]||0)>0)
 function changeParty(id:string,selected?:Party){const p=selected??data.parties.find(p=>p.id===id),next=side==='cliente'?suggestedLetter(data.settings.iva,p?.iva||''):suggestedLetter(p?.iva||'',data.settings.iva);try{if(invoice)setLines(convertLinePrices(lines,actualLetter,next));if(selectedSource&&(saleInvoice||delivery))setLines([]);setPartyId(id);setSeller('');setSourceId('');setAllocations({});setPriceList(listFor(branchId,p?.priceList));setLetter(next);setDetailError('')}catch(e){setDetailError(e instanceof Error?e.message:'No se pudo convertir el precio.')}}

 function updateLine(i:number,field:keyof Line,value:string|number) {setLines(ls=>ls.map((l,n)=>n===i?{...l,[field]:value}:l))}
 function productLine(product:Product,quantity=1):Line {
  if(unvalued)return {productId:product.id,description:product.name,unit:product.unit,tax:product.tax,price:0,quantity,discount:0}
  const list=data.masters.priceLists.find(item=>item.id===priceList)
  const specific=data.masters.prices.find(item=>item.productId===product.id&&item.priceList===priceList)
  const base=side==='proveedor'?product.cost:Number(specific?.price??product.price*(1+Number(list?.adjustment||0)/100))
  const price=actualLetter==='B'?Math.round(base*(1+(Number(product.tax)||0)/100)):Math.round(base)
  return {productId:product.id,description:product.name,unit:product.unit,tax:product.tax,price,quantity,discount:side==='cliente'?party?.discount||0:0}
 }
 function chooseProduct(index:number,id:string) {
  const product=products.find(item=>item.id===id)
  if(!product)return
  if((unvalued||saleInvoice)&&productFamily(data,product).hasVariants){
   setVariants({product,index})
   return
  }
  setLines(current=>current.map((line,i)=>i===index?productLine(product,line.quantity):line))
 }
 function selectSource(id:string) {
  setSourceId(id)
  const d=sources.find(d=>d.id===id)
  if(saleInvoice)setDeductStock(false)
  if(!d){if(delivery||saleInvoice)setLines([]);return}
  if(kind==='remito'){
   setLines(remainingLines(data,d))
   if(delivery)setPreparing(true)
  }
  if(kind==='factura'){
   const list=listFor(branchId,d.priceList||party?.priceList)
   setPriceList(list)
   setLines(saleInvoice&&!d.valued?salesInvoiceLines(data,d,actualLetter,list):convertLinePrices(d.lines,d.letter,actualLetter))
  }
  if(['credito','debito'].includes(kind))setLetter(d.letter)
 }
 function changeBranch(id:string){
  if(selectedSource&&(saleInvoice||delivery))setLines([])
  setBranchId(id);setSourceId('');setAllocations({});setDeductStock(false)
  setDepositId(data.masters.deposits.find(d=>d.branchId===id&&d.active!==false)?.id||'')
  setPriceList(listFor(id,party?.priceList))
 }
 function changeList(id:string){
  setPriceList(id)
  if(saleInvoice&&selectedSource&&!selectedSource.valued)setLines(salesInvoiceLines(data,selectedSource,actualLetter,id))
  else if(saleInvoice&&!selectedSource)setLines(lines.map(line=>{
   const product=data.products.find(p=>p.id===line.productId)
   if(!product)return line
   const adjustment=Number(data.masters.priceLists.find(l=>l.id===id)?.adjustment||0)
   const net=Number(data.masters.prices.find(p=>p.productId===line.productId&&p.priceList===id)?.price??product.price*(1+adjustment/100))
   return {...line,price:Math.round(actualLetter==='B'?net*(1+(Number(line.tax)||0)/100):net)}
  }))
 }
 function changeLetter(next:Letter){try{setDetailError('');const converted=convertLinePrices(lines,actualLetter,next);setLines(converted);setLetter(next)}catch(e){setDetailError(e instanceof Error?e.message:'No se pudo convertir el precio.')}}
 function addCombo(){try{
  if(unvalued){
   const combo=data.masters.combos.find(c=>c.id===comboId)!
   if(!Number.isSafeInteger(comboCount)||comboCount<1||comboCount>1000000)throw new Error('Revisá la cantidad de combos.')
   const next=lines.map(line=>({...line}))
   for(const {product,quantity} of validateCombo(data,combo)){
    const existing=next.find(line=>line.productId===product.id)
    if(existing)existing.quantity+=quantity*comboCount
    else next.push(productLine(product,quantity*comboCount))
   }
   setLines(next);setComboId('');setComboCount(1);setDetailError('');return
  }
  const expanded=expandCombo(data,comboId,comboCount,actualLetter,party?.discount||0),combined=mergeComboLines(lines,expanded,actualLetter),combo=data.masters.combos.find(c=>c.id===comboId)!;setLines(combined);setObservations(o=>[o,`Combo ${combo.name} × ${comboCount} · Precio neto por combo ${money(cents(Number(combo.price)))} · Descuento cliente ${party?.discount||0}%`].filter(Boolean).join('\n'));setComboId('');setComboCount(1);setDetailError('')}catch(e){setDetailError(e instanceof Error?e.message:'No se pudo agregar el combo.')}}
 async function submit(e:React.FormEvent) {
  e.preventDefault()
  if(busy)return
  let originalNumber:ReturnType<typeof parseSupplierNumber>|undefined
  try{if(identifyOriginal)originalNumber=parseSupplierNumber(receivedNumber,actualLetter)}
  catch(error){notify(`Error: ${(error as Error).message}`);return}
  const freeNumber=purchaseInvoice&&actualLetter==='X'?supplierReference.trim():''
  const pdfTab=saleInvoice ? reserveInvoicePdfTab() : null
  let documentId:string|undefined
  let deliveryResults:StatementDeliveryResult[]|undefined
  const ok=await transact(listPath,`Registrar ${labels[kind].toLowerCase()}`,party?.name||'',{type:'document.create',document:{kind,side,letter:actualLetter,date,due:unvalued?date:due,branchId,partyId,lines:linkedOrder?lines.filter(line=>line.quantity!==0):lines,payments,...(freeNumber?{supplierReference:freeNumber}:{}),perceptions:invoice?cents(perceptions):0,sourceId,allocations:Object.entries(allocations).filter(([,a])=>a>0).map(([documentId,amount])=>({documentId,amount})),observations:invoice&&cents(perceptions)>0?`${observations}\nPercepción IIBB ${jurisdiction} · ${certificate}`:observations,responsible:session!.name,costCenter,depositId,official,valued:unvalued?false:valued,...(saleInvoice&&deductStock&&!sourceId?{deductStock:true}:{}),seller:party?.seller||(order?seller:''),priceList},perceptionReference:certificate,perceptionJurisdiction:jurisdiction,...(originalNumber?{supplierOriginal:{date,issuerCuit:party?.cuit||'',receiverCuit:data.settings.cuit,...originalNumber,authorization:receivedAuthorization,code:receivedCode,expires:receivedExpires,reference:'Alta conjunta del original',reason:'Identificación declarada al registrar el comprobante recibido.'}}:{})},(id,results)=>{documentId=id;deliveryResults=results})
  if(!ok){pdfTab?.close();return}
  let savedOperation:SavedOperation|undefined
  if(side==='cliente'&&(kind==='factura'||kind==='cobro')){
   const snapshot=currentData()
   const registered=snapshot.documents.find(document=>document.id===documentId)
   if(registered){
    const user=snapshot.masters.users.find(item=>item.id===session!.userId)
    const earned=snapshot.operationRewards?.find(entry=>entry.documentId===registered.id&&!entry.voided)?.points
    const points=user&&participatesInRewards(user)?agendaPointsFor(snapshot,user.id):undefined
    savedOperation=kind==='factura'?{kind:'invoice',documentId:registered.id,earned,delivery:deliveryResults}:{kind:'collection',amount:registered.total,points,earned}
    if(saleInvoice&&preview)preview.current={documentId:registered.id,tab:pdfTab}
   }else{
    pdfTab?.close()
    notify('La operación se guardó. Abrila desde el listado para ver el comprobante.')
   }
   if(kind==='cobro'&&canAccess(session,'/clientes/cuenta-corriente')){
    const statementParty=snapshot.parties.find(item=>item.id===partyId)
    if(statementParty)void downloadAccountStatement(snapshot,statementParty).catch(()=>notify('Error: la operación se guardó, pero el estado de cuenta no se pudo descargar.'))
   }
  }
  if(side==='cliente'&&(kind==='credito'||kind==='debito')&&documentId)savedOperation={kind:'note',documentId,delivery:deliveryResults}
  navigate(listPath,{state:{savedOperation}})
 }
 function addPayment() {setPayments(p=>[...p,{method:'Efectivo',amount:0,treasuryId:data.masters.treasury.find(t=>t.branchId===branchId)?.id||'',reference:''}])}
 function changePayment(i:number,field:string,value:string|number) {setPayments(ps=>ps.map((p,n)=>n===i?field==='method'?{method:String(value),amount:p.amount,treasuryId:data.masters.treasury.find(t=>t.branchId===branchId)?.id||'',reference:''}:{...p,[field]:value}:p))}
 return <Page title={`${labels[kind]} ${side==='cliente'?'de cliente':'de proveedor'}`} subtitle="Al guardar, SICA registra todos los movimientos relacionados en una sola operación." actions={<Back to={listPath}/>}>
  {newCustomer&&<OperationCelebration key={newCustomer} celebration={{kind:'customer'}}/>}
  {automaticChannels.length>0&&<Hint>Al guardar se enviará al contacto del cliente una copia interna del comprobante por {automaticChannels.join(' y ')}.</Hint>}
  {invoice&&<Hint>{side==='proveedor'?'Cargá los importes y fecha del comprobante recibido. Podés identificar el original junto con la compra.':'Registro interno de prueba. La autorización y numeración fiscal de ARCA están pendientes.'} {letter==='B'&&'El precio unitario es bruto e incluye el IVA de cada línea.'}{letter==='C'&&'La clase C no discrimina IVA.'}{letter==='X'&&'Clase X: documento exclusivamente interno.'}</Hint>}
  <form onSubmit={submit}><Panel title="Datos generales" className={kind==='factura'?'invoice-general-panel':undefined}><div className="form-grid three"><Field label="Fecha *"><DateInput required value={date} onChange={e=>setDate(e.target.value)}/></Field><Field label="Sucursal *"><select required value={branchId} onChange={e=>changeBranch(e.target.value)}>{data.masters.branches.filter(b=>b.active).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></Field><Field label={`${partyLabel} *`}><span className="field-inline-action">{kind==='factura'
   ?<InvoicePartySelect label={partyLabel} parties={availableParties} value={partyId} onChange={changeParty}/>
   :<select aria-label={partyLabel} required value={partyId} onChange={e=>changeParty(e.target.value)}><option value="">Seleccionar…</option>{availableParties.map(p=><option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select>}{(kind==='factura'||order)&&canAccess(session,`/${side==='cliente'?'clientes':'proveedores'}/alta`)&&<button type="button" className="button secondary" aria-label={partyEditorTitle} title={partyEditorTitle} disabled={busy} onClick={()=>setQuickEditor('party')}><Plus size={18} aria-hidden="true"/></button>}</span></Field>{party&&<><Field label="CUIT"><input readOnly value={party.cuit}/></Field>{!unvalued&&<Field label="Condición IVA"><input readOnly value={party.iva}/></Field>}<Field label="Domicilio"><input readOnly value={party.address}/></Field></>}{order&&<Field label="Vendedor">{party?.seller?<input readOnly value={sellers.find(s=>s.id===party.seller)?.name||'Vendedor asignado'}/>:<select value={seller} onChange={e=>setSeller(e.target.value)}>
   <option value="">Cliente directo</option>{sellers.filter(s=>!s.archived).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
  </select>}</Field>}{receipt&&<Field label="Tipo de recibo *"><select value={letter} onChange={e=>setLetter(e.target.value as Letter)}>{['A','B','C','X'].map(l=><option key={l}>{l}</option>)}</select></Field>}{invoice&&<><Field label="Clase *" hint={`Sugerida por condición fiscal: ${suggestedLetter(issuer,receptor)}`}><select value={letter} onChange={e=>changeLetter(e.target.value as Letter)}>{['A','B','C','X'].map(l=><option key={l}>{l}</option>)}</select></Field><Field label="Vencimiento"><DateInput required min={date} value={due} onChange={e=>setDue(e.target.value)}/></Field></>}{(invoice||kind==='remito')&&<Field label={kind==='remito'?'Pedido u orden de origen':'Comprobante asociado'}><select value={sourceId} onChange={e=>selectSource(e.target.value)}><option value="">Sin asociación</option>{sources.map(d=><option key={d.id} value={d.id}>{d.number}</option>)}</select></Field>}{side==='cliente'&&invoice&&<Field label="Lista de precios"><select value={priceList} onChange={e=>changeList(e.target.value)}>{!priceList&&<option value="">Precio de catálogo</option>}{data.masters.priceLists.filter(l=>l.branchId===branchId).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>}
  {saleInvoice&&<Field label="Descuenta Stock" hint={sourceId?'El remito asociado ya descontó las existencias.':'Marcá esta opción si entregás la mercadería con la factura.'}><input type="checkbox" checked={deductStock&&!sourceId} disabled={!!sourceId} onChange={e=>setDeductStock(e.target.checked)}/></Field>}
  {(kind==='remito'||(saleInvoice&&deductStock&&!sourceId))&&<Field label="Depósito *"><select required value={depositId} onChange={e=>setDepositId(e.target.value)}>{data.masters.deposits.filter(d=>d.branchId===branchId&&d.active!==false).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>}
  {kind==='remito'&&<>{!delivery&&<Field label="Remito valorizado"><input type="checkbox" checked={valued} onChange={e=>setValued(e.target.checked)}/></Field>}<Field label="Formato R (requiere autorización externa)"><input type="checkbox" checked={official} onChange={e=>setOfficial(e.target.checked)}/></Field></>}{side==='proveedor'&&invoice&&<Field label="Centro de costos"><select value={costCenter} onChange={e=>setCostCenter(e.target.value)}><option value="">Sin asignar</option>{data.masters.costCenters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}</div></Panel>
  {!receipt&&<Panel title="Detalle de productos y servicios" actions={saleInvoice&&!selectedSource&&canAccess(session,'/productos/articulos')&&<button type="button" className="button secondary small" disabled={busy} onClick={()=>setQuickEditor('product')}><Plus size={16} aria-hidden="true"/>Crear producto / SKU</button>}>{side==='cliente'&&['factura','pedido','remito'].includes(kind)&&!selectedSource&&data.masters.combos.length>0&&<div className="combo-picker"><div className="form-grid"><Field label="Combo de mercadería"><select value={comboId} onChange={e=>setComboId(e.target.value)}><option value="">Seleccionar combo…</option>{data.masters.combos.map(c=><option key={c.id} value={c.id}>{c.name}{!unvalued&&' · Neto '+money(cents(Number(c.price)))}</option>)}</select></Field><Field label="Cantidad de combos"><input type="number" min="1" max="1000000" step="1" value={comboCount} onChange={e=>setComboCount(Number(e.target.value))}/></Field></div><button type="button" className="button secondary" disabled={!comboId||!partyId} onClick={addCombo}><Plus size={16}/>Agregar combo</button>{!unvalued&&<p className="muted">El precio neto se distribuye según los precios de catálogo. Se aplica el descuento del cliente y el IVA de cada SKU; los artículos repetidos se agrupan. Revisá el desglose antes de guardar.</p>}</div>}
  {linkedOrder&&<button type="button" className="button secondary" onClick={()=>setPreparing(true)}>Elegir artículos pendientes</button>}{detailError&&<p className="form-error" role="alert">{detailError}</p>}<div className="table-scroll">
   <table className={'erp-table editable'+(unvalued||saleInvoice?' sales-detail':'')+(unvalued?' unvalued':'')}>
    <thead><tr>{unvalued||saleInvoice?<><th>Código</th><th>Descripción</th></>:<th>Artículo</th>}
     <th>{delivery?'Cantidad a remitir':'Cantidad'}</th><th>Unidad</th>
     {!unvalued&&<><th>Precio {actualLetter==='B'?'bruto':'neto'} ARS</th><th>{kind==='factura'?'IVA (%)':'IVA'}</th>
      {kind==='factura'&&<th>Monto IVA (ARS)</th>}<th>Desc. %</th><th>Total</th></>}<th></th>
    </tr></thead>
    <tbody>{lines.map((l,i)=>{
     const selected=data.products.find(p=>p.id===l.productId)
     return <tr key={i}>
      {unvalued||saleInvoice?(['sku','name'] as const).map(field=><td key={field}>
       <ProductLookup field={field} index={i} items={products} selected={selected} locked={locked} choose={p=>chooseProduct(i,p.id)}/>
      </td>):<td><select aria-label={`Artículo línea ${i+1}`} required value={l.productId} disabled={locked} onChange={e=>chooseProduct(i,e.target.value)}>
       <option value="">Seleccionar SKU…</option>{data.products.map(p=><option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}
      </select></td>}
      <td><input aria-label={`Cantidad línea ${i+1}`} type="number" min={linkedOrder?0:0.001} max={pendingLines?.find(line=>line.productId===l.productId)?.quantity}
       step="any" required value={l.quantity} readOnly={locked} onChange={e=>updateLine(i,'quantity',Number(e.target.value))}/></td>
      <td><select aria-label={`Unidad línea ${i+1}`} disabled={locked||!!linkedOrder} value={l.unit} onChange={e=>updateLine(i,'unit',e.target.value)}>{units.map(u=><option key={u}>{u}</option>)}</select></td>
      {!unvalued&&<>
       <td><input aria-label={`Precio línea ${i+1}`} type="number" min="0" step="0.01" required value={l.price/100} onChange={e=>updateLine(i,'price',cents(e.target.value))}/></td>
       <td><select aria-label={`IVA línea ${i+1}`} value={l.tax} disabled={actualLetter==='C'||actualLetter==='X'} onChange={e=>updateLine(i,'tax',e.target.value)}>{taxRates.map(t=><option key={t}>{t}</option>)}</select></td>
       {kind==='factura'&&<td className="numeric">{['Exento','No gravado'].includes(l.tax)?'':money(lineTotals(l,actualLetter).vat)}</td>}
       <td><input aria-label={`Descuento línea ${i+1}`} type="number" min="0" max="100" step="any" value={l.discount} onChange={e=>updateLine(i,'discount',Number(e.target.value))}/></td>
       <td className="numeric">{money(lineTotals(l,actualLetter).total)}</td>
      </>}
      <td><button className="icon-button" type="button" aria-label={`Quitar línea ${i+1}`} disabled={locked} onClick={()=>setLines(ls=>ls.filter((_,n)=>n!==i))}><Trash2 size={16}/></button></td>
     </tr>
    })}</tbody>
   </table>
  </div>{!locked&&<button type="button" className="button secondary" onClick={()=>setLines(ls=>[...ls,{productId:'',description:'',quantity:1,unit:'Unidad',price:0,tax:data.settings.defaultVat,discount:0}])}><Plus size={16}/>Agregar artículo</button>}</Panel>}
  {purchaseInvoice&&actualLetter==='X'&&<Panel title="Número del comprobante">
   <Field label="Número original del comprobante (opcional)" hint="Si lo dejás vacío, se usa el correlativo interno de SICA.">
    <input maxLength={200} value={supplierReference} placeholder={proposedNumber} onChange={event=>setSupplierReference(event.target.value)}/>
   </Field>
  </Panel>}
  {side==='proveedor'&&invoice&&actualLetter!=='X'&&<Panel title="Original recibido del proveedor"><label className="checkbox-container"><input type="checkbox" checked={identifyReceived} onChange={e=>setIdentifyReceived(e.target.checked)}/>Identificar original al guardar</label>{identifyReceived?<><Hint>La identificación y la compra se guardan juntas. Un número duplicado rechaza toda la operación. Copiá los datos del original; su autorización permanece sin constatación ARCA.</Hint><div className="form-grid"><Field label="CUIT emisor del original"><input readOnly value={party?.cuit||''}/></Field><Field label="CUIT receptor del original"><input readOnly value={data.settings.cuit}/></Field><Field label="Número original del comprobante *" hint="Letra, cinco dígitos de punto de venta, guion y ocho dígitos de número."><input required maxLength={15} placeholder={`${actualLetter}00001-00001234`} value={receivedNumber} onChange={e=>setReceivedNumber(e.target.value.toUpperCase())}/></Field><Field label="Autorización informada"><select value={receivedAuthorization} onChange={e=>{setReceivedAuthorization(e.target.value as typeof receivedAuthorization);setReceivedCode('');setReceivedExpires('')}}><option>Sin consignar</option><option>CAE</option><option>CAEA</option><option>CAI</option></select></Field>{receivedAuthorization!=='Sin consignar'&&<><Field label="Código de autorización *"><input required pattern="[0-9]{14}" maxLength={14} inputMode="numeric" value={receivedCode} onChange={e=>setReceivedCode(e.target.value)}/></Field><Field label="Vencimiento de autorización informado"><DateInput min={date} value={receivedExpires} onChange={e=>setReceivedExpires(e.target.value)}/></Field></>}</div></>:<Hint>El registro quedará pendiente de identificar en compras y en el papel de trabajo de IVA. Podés completar el original después desde el listado.</Hint>}</Panel>}
  {receipt&&<><Panel title="Formas de pago y retenciones"><div className="payment-list">{payments.map((p,i)=><div className="payment-row" key={i}><Field label="Medio"><select value={p.method} onChange={e=>changePayment(i,'method',e.target.value)}>{paymentMethods.map(m=><option key={m}>{m}</option>)}</select></Field><Field label="Importe ARS *"><input type="number" min="0.01" step="0.01" required value={p.amount/100} onChange={e=>changePayment(i,'amount',cents(e.target.value))}/></Field>{p.method==='Cheque'?<Field label="Cheque disponible"><select required value={p.chequeId||''} onChange={e=>{const c=data.cheques.find(c=>c.id===e.target.value);setPayments(ps=>ps.map((p,n)=>n===i?{...p,chequeId:c?.id,amount:c?.amount||0}:p))}}><option value="">Seleccionar…</option>{data.cheques.filter(c=>c.status==='En cartera'&&c.branchId===branchId&&(kind==='pago'?(c.type==='Propio'||!!c.receiptId):(c.type==='Terceros'&&!c.receiptId&&c.partyId===partyId))).map(c=><option key={c.id} value={c.id}>{c.number} · {money(c.amount)}</option>)}</select></Field>:kind==='cobro'&&isCardPayment(p.method)?<Field label="Tarjeta *"><select required value={p.cardId||''} onChange={e=>changePayment(i,'cardId',e.target.value)}><option value="">Seleccionar…</option>{data.masters.cards.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>:p.method==='Retención'?<><Field label="Impuesto"><select required value={p.tax||''} onChange={e=>changePayment(i,'tax',e.target.value)}><option value="">Seleccionar…</option>{taxTypes.map(t=><option key={t}>{t}</option>)}</select></Field><Field label="Jurisdicción"><select value={p.jurisdiction||''} onChange={e=>changePayment(i,'jurisdiction',e.target.value)}><option value="">Seleccionar…</option>{provinces.map(t=><option key={t}>{t}</option>)}</select></Field></>:<Field label="Caja / cuenta *"><select required value={p.treasuryId} onChange={e=>changePayment(i,'treasuryId',e.target.value)}><option value="">Seleccionar…</option>{data.masters.treasury.filter(t=>t.branchId===branchId).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}<Field label={p.method==='Retención'?'Certificado *':kind==='cobro'&&isCardPayment(p.method)?'Cupón / operación *':'Referencia'}><input required={p.method==='Retención'||(kind==='cobro'&&isCardPayment(p.method))} value={p.reference} onChange={e=>changePayment(i,'reference',e.target.value)}/></Field><button type="button" className="icon-button" aria-label="Quitar medio de pago" onClick={()=>setPayments(ps=>ps.filter((_,n)=>n!==i))}><Trash2 size={16}/></button></div>)}</div><div className="actions"><button type="button" className="button secondary" onClick={addPayment}><Plus size={16}/>Agregar medio</button><button type="button" className="button secondary" disabled={!partyId} onClick={()=>setChequeOpen(true)}>Registrar cheque</button></div><Hint>El total cancelado suma el dinero, los cheques y las retenciones. Las retenciones generan un crédito o deuda impositiva y no ingresan a caja. Se conservan los nombres y CUIT de empresa y contraparte del catálogo al guardar; revisá esos datos antes de registrar. Los cobros con tarjeta quedan como cupones pendientes hasta registrar su liquidación bancaria.</Hint></Panel><Panel title="Aplicación a comprobantes"><div className="table-scroll"><table className="erp-table"><thead><tr><th>Comprobante</th><th>Fecha del cargo</th><th>Saldo</th><th>Aplicar ARS</th></tr></thead><tbody>{pending.map(d=><tr key={d.id}><td>{d.number}{d.date>date&&<p className="muted">Cargo posterior: conservá el anticipo sin aplicar y vinculalo desde Cuentas por cobrar / pagar después de esa fecha.</p>}</td><td>{dateLabel(d.date)}</td><td>{money(outstanding(data,d))}</td><td><input disabled={d.date>date} aria-label={`Aplicar ${d.number}`} type="number" min="0" max={outstanding(data,d)/100} step="0.01" value={(allocations[d.id]||0)/100} onChange={e=>setAllocations(a=>({...a,[d.id]:cents(e.target.value)}))}/>{d.date>date&&(allocations[d.id]||0)>0&&<button type="button" className="button secondary small" onClick={()=>setAllocations(a=>({...a,[d.id]:0}))}>Quitar aplicación futura</button>}</td></tr>)}</tbody></table></div>{futureApplications&&<p role="alert">Hay cargos posteriores a la fecha del cobro o pago. Quitá esas aplicaciones para conservar el importe como anticipo.</p>}<p className="muted">El importe sin aplicación queda como anticipo en la cuenta corriente.</p></Panel></>}
  {invoice&&<Panel title="Percepciones y totales"><div className="form-grid three"><Field label="Percepción IIBB ARS"><input type="number" min="0" step="0.01" value={perceptions} onChange={e=>setPerceptions(e.target.value)}/></Field><Field label="Jurisdicción"><select value={jurisdiction} onChange={e=>setJurisdiction(e.target.value)}>{provinces.map(p=><option key={p}>{p}</option>)}</select></Field><Field label="Referencia / régimen"><input value={certificate} onChange={e=>setCertificate(e.target.value)}/></Field></div>{letter==='B'&&<p className="muted">IVA contenido {money(sum.vat)} · Régimen de Transparencia Fiscal al Consumidor (Ley 27.743).</p>}</Panel>}
  <Panel title="Información adicional"><div className="form-grid"><Field label="Responsable"><input readOnly value={session?.name||''}/></Field><Field label="Observaciones"><textarea value={observations} onChange={e=>setObservations(e.target.value)} rows={3}/></Field></div></Panel>{!unvalued&&<div className="total-strip"><span>Neto {money(sum.net)}</span><span>IVA {money(sum.vat)}</span><span>Percepciones {money(sum.perceptions)}</span><strong>Total {money(sum.total)}</strong></div>}<div className="form-footer"><Back to={listPath}/><button className="button" disabled={futureApplications}><Save size={16}/>Guardar operación</button></div></form>
  {preparing&&linkedOrder&&<DeliveryDialog state={data} order={linkedOrder} initial={lines} onClose={()=>setPreparing(false)}
   apply={quantities=>{setLines(deliverySelection(remainingLines(data,linkedOrder),quantities));setPreparing(false)}}/>}
  {variants&&<VariantDialog state={data} selected={variants.product} lines={lines} pending={pendingLines} branchId={branchId}
   depositId={delivery||deductStock?depositId:undefined} onClose={()=>setVariants(null)}
   apply={(chosen,family)=>{
    const items=chosen.map(({product,quantity})=>({...lines.find(l=>l.productId===product.id)??pendingLines?.find(l=>l.productId===product.id)??productLine(product),quantity}))
    setLines(lines.flatMap((line,index)=>index===variants.index?items:family.has(line.productId)?[]:[line]))
    setVariants(null)
   }}/>}
  {quickEditor==='party'&&<Modal title={partyEditorTitle} onClose={()=>{if(!busy)setQuickEditor(null)}}>
   <PartyEditor side={side} cancel={<button type="button" className="button secondary" disabled={busy} onClick={()=>setQuickEditor(null)}>Cancelar</button>}
    onSaved={savedParty=>{changeParty(savedParty.id,savedParty);setQuickEditor(null);if(side==='cliente')setNewCustomer(savedParty.id)}}/>
  </Modal>}
  {quickEditor==='product'&&<Modal title="Crear producto / SKU" onClose={()=>{if(!busy)setQuickEditor(null)}}>
   <ProductEditor quick onCancel={()=>setQuickEditor(null)} onSaved={product=>{setLines(current=>[...current,productLine(product)]);setQuickEditor(null)}}/>
  </Modal>}
  {chequeOpen&&<ChequeForm partyId={partyId} branchId={branchId} onClose={()=>setChequeOpen(false)}/>}
 </Page>
}
export function ChequeForm({partyId='',branchId='central',onClose,initial}:{partyId?:string;branchId?:string;onClose:()=>void;initial?:Cheque}) {
 const {data,transact}=useStore()
 const [cheque,setCheque]=useState<Cheque>(initial||{id:uid(),number:'',amount:0,issued:today(),due:today(),bank:'',holder:'',type:'Terceros',partyId,branchId,receiptId:'',status:'En cartera'})
 function update(field:string,value:string|number){setCheque(c=>({...c,[field]:value}))}
 return <Modal title="Registrar cheque" onClose={onClose}><form onSubmit={async e=>{e.preventDefault();if(await transact(partyId?'/clientes/cobros':'/finanzas/cheques','Registrar cheque',cheque.number,{type:'cheque.save',cheque:cheque}))onClose()}}><div className="form-grid"><Field label="Número *"><input required value={cheque.number} onChange={e=>update('number',e.target.value)}/></Field><Field label="Importe ARS *"><input required type="number" min="0.01" step="0.01" value={cheque.amount/100} onChange={e=>update('amount',cents(e.target.value))}/></Field><Field label="Emisión *"><DateInput required value={cheque.issued} onChange={e=>update('issued',e.target.value)}/></Field><Field label="Vencimiento *"><DateInput required min={cheque.issued} value={cheque.due} onChange={e=>update('due',e.target.value)}/></Field><BankSelect label="Banco *" required value={cheque.bank} onChange={id=>update('bank',id)}/><Field label="Titular *"><input required value={cheque.holder} onChange={e=>update('holder',e.target.value)}/></Field><Field label="Tipo"><select value={cheque.type} onChange={e=>update('type',e.target.value)}><option>Propio</option><option>Terceros</option></select></Field><Field label="Dador / cliente"><select value={cheque.partyId} onChange={e=>update('partyId',e.target.value)}><option value="">Sin asignar</option>{data.parties.filter(p=>p.side==='cliente'&&!p.archived).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field></div><div className="form-footer"><button className="button"><Save size={16}/>Guardar cheque</button></div></form></Modal>
}
