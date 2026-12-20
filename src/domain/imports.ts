import type { State, Role, Party, Product, Kind, Side, Line } from './types'
import { saveParty, saveProduct, adjustStock, createDocument, saveMaster } from './engine'
import { uid, cents, today, taxRates, units, parseCalendarDate } from './constants'
import { requireAdmin } from './permissions'
import { httpsUrl } from './ecommerce'

export interface ImportSpec { id:string;name:string;required:string[];optional:string[];admin?:boolean }
interface CatalogTemplate { file:string; columns:readonly (readonly [field:string,header:string])[] }
const catalogTemplates:Partial<Record<string,CatalogTemplate>>={
 productos:{
  file:'Modelo SICA Artículos _ SKU.xlsx',
  columns:[
   ['SKU','SKU Base (O)'],['Descripcion','Descripcion (O)'],['IVA','IVA'],['Rubro','Rubro (O)'],
   ['Subrubro','Subrubro'],['Codigo de barras','Codigo de barras'],['Stock Minimo','Stock Minimo'],
   ['Stock Real','Stock Real'],['Proveedor','Proveedor'],['Acepta Stock Negativo','Acepta Stock Negativo (O)'],
   ['Marca','Marca'],['Modelo','Modelo'],['Utiliza variantes','Utiliza variantes Si/No (O)'],
   ['Unidad','Unidad'],['Precio','Precio'],['Costo','Costo'],['Deposito','Deposito'],
  ],
 },
 variantes:{
  file:'Modelo SICA Variantes.xlsx',
  columns:[
   ['SKU Madre','SKU Madre (O)'],['SKU Hijo','Hijo (O)'],['SKU Nieto','Nieto'],
   ['Descripcion','Descripcion (O)'],['Codigo de barras','Codigo de Barras'],
  ],
 },
}
const isMarked=(header:string)=>/\(O\)/i.test(header)
const catalogImportSpec=(id:'productos'|'variantes',name:string):ImportSpec=>{
 const {columns}=catalogTemplates[id]!
 return {
  id,name,
  required:columns.filter(([,header])=>isMarked(header)).map(([field])=>field),
  optional:columns.filter(([,header])=>!isMarked(header)).map(([field])=>field),
 }
}
export const importSpecs: ImportSpec[]=[
 {id:'clientes',name:'ABM Clientes',required:['Razon Social','Codigo','Condicion IVA','CUIT','Domicilio','Provincia','Vendedor','Comision'],optional:['Telefono','Mail','Condicion Pago','Lista Precios','Descuento','Forma Pago','Transporte']},
 {id:'proveedores',name:'ABM Proveedores',required:['Codigo','Razon Social'],optional:['Condicion IVA','CUIT','Rubro','Domicilio','Provincia','Telefono','Mail','Condicion Pago','Forma Pago','Transporte']},
 catalogImportSpec('productos','Artículos / SKU'),
 catalogImportSpec('variantes','Variantes'),
 {id:'stock',name:'Stock',required:['SKU','Deposito','Stock Real'],optional:['Motivo'],admin:true},
 {id:'depositos',name:'Depósitos',required:['Nombre','Sucursal'],optional:['Domicilio']},
 {id:'imagenes',name:'Imágenes',required:['SKU','URL'],optional:[]},
 {id:'saldos-clientes',name:'Saldos clientes',required:['Codigo','Saldo','Fecha','Sucursal','Referencia'],optional:['Observaciones']},
 {id:'saldos-proveedores',name:'Saldos proveedores',required:['Codigo','Saldo','Fecha','Sucursal','Referencia'],optional:['Observaciones']},
 {id:'precios',name:'Precios',required:['SKU','Lista Precios','Precio'],optional:[],admin:true},
 {id:'listas-precios',name:'Listas de precios',required:['Nombre','Sucursal','Ajuste'],optional:[],admin:true},
 {id:'combos',name:'Combos',required:['Nombre','Componentes','Precio'],optional:[]},
 {id:'pedidos',name:'Pedidos de venta',required:['Referencia','Codigo','SKU','Cantidad','Fecha','Sucursal'],optional:['Observaciones','Lista Precios']},
 {id:'ordenes',name:'Órdenes de compra',required:['Referencia','Codigo','SKU','Cantidad','Precio','Fecha','Sucursal'],optional:['Observaciones']},
 {id:'compras',name:'Compras',required:['Referencia','Codigo','SKU','Cantidad','Precio','Fecha','Sucursal','Clase'],optional:['IVA','Centro Costos','Observaciones']},
 {id:'pagos',name:'Pago a proveedores',required:['Referencia','Codigo','Importe','Fecha','Sucursal','Cuenta','Forma Pago'],optional:['Aplicacion','Observaciones']},
 {id:'ecommerce',name:'E-commerce (vínculos de SKU)',required:['SKU','Plataforma','ID Externo'],optional:['Nombre','ID Variante Externa']},
]
const customerHeaderLabels: Record<string,string> = {'Razon Social':'Razón Social',Codigo:'Código','Condicion IVA':'Condición IVA',Comision:'Comisión'}
const headerKey = (value:string) => value.trim().replace(/^\(O\)\s*|\s*\(O\)$/gi,'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const legacyFields:Record<string,string[]>={productos:['Tipo','Padre'],variantes:['SKU','Nombre','Atributo','Valor','Precio','Costo']}
const fieldsFor=(spec:ImportSpec)=>[...spec.required,...spec.optional,...(legacyFields[spec.id]??[])]
export interface ImportProfile { id:string; specId:string; name:string; priceListId?:string }
export type PriceTarget={branchId:string;listId:string}|{branchId:string;newListName:string}
export interface InvalidCell {row:number;index:number;kind:'formula'|'error'}
export interface ImportSource {sheet:string;headers:string[];invalidCells?:InvalidCell[]}
export function createImportProfile(s:State,specId:string,name:string,role:Role,target?:PriceTarget){
 const spec=importSpecs.find(item=>item.id===specId)
 if(!spec)throw new Error('Tipo de importación inválido.')
 if(spec.admin)requireAdmin(role)
 if(typeof name!=='string'||!name.trim()||name.trim().length>100)throw new Error('Ingresá un nombre de hasta 100 caracteres.')
 const profiles=s.importProfiles??[]
 if(profiles.some(item=>item.specId===specId&&headerKey(item.name)===headerKey(name)))throw new Error('Ya existe una importación con ese nombre para este tipo.')
 const record:ImportProfile={id:uid(),specId,name:name.trim()}
 if(specId==='precios'){
  if(!target||!s.masters.branches.some(b=>b.id===target.branchId&&b.active!==false))throw new Error('Elegí una sucursal activa para la lista de precios.')
  if('listId' in target){
   const list=s.masters.priceLists.find(list=>list.id===target.listId&&list.branchId===target.branchId)
   if(!list)throw new Error('La lista de precios no pertenece a la sucursal elegida.')
   record.priceListId=list.id
  }else{
   const listName=typeof target.newListName==='string'?target.newListName.trim():''
   if(!listName||listName.length>100)throw new Error('Ingresá el nombre de la nueva lista de precios.')
   if(s.masters.priceLists.some(l=>l.branchId===target.branchId&&headerKey(String(l.name))===headerKey(listName)))throw new Error('Ya existe una lista con ese nombre en la sucursal.')
   record.priceListId=uid()
   saveMaster(s,'priceLists',{id:record.priceListId,name:listName,branchId:target.branchId,adjustment:0},role)
  }
 }else if(target!==undefined)throw new Error('Solo se puede vincular una lista a una importación de precios.')
 s.importProfiles=[...profiles,record]
 return record
}
export function validateImportProfiles(s:State){
 if(s.importProfiles===undefined)return
 const fail=()=>{throw new Error('La configuración de importaciones es inválida.')}
 if(!Array.isArray(s.importProfiles))return fail()
 const ids=new Set<string>(),names=new Set<string>()
 for(const profile of s.importProfiles){
  if(!profile||typeof profile.id!=='string'||!profile.id||ids.has(profile.id)||!importSpecs.some(spec=>spec.id===profile.specId)||
   typeof profile.name!=='string'||!profile.name.trim()||profile.name.length>100)return fail()
  const key=profile.specId+'|'+headerKey(profile.name)
  if(names.has(key)||(profile.specId==='precios'?!s.masters.priceLists.some(list=>list.id===profile.priceListId):profile.priceListId!==undefined))return fail()
  ids.add(profile.id);names.add(key)
 }
}
export function importSpecForProfile(spec:ImportSpec,profile?:ImportProfile){
 if(spec.id==='precios'&&profile?.priceListId)return {...spec,required:['SKU','Precio']}
 return spec
}
export const importTemplateFile=(spec:ImportSpec)=>catalogTemplates[spec.id]?.file
export function importColumnLabel(spec:ImportSpec|undefined,field:string){
 const header=spec&&catalogTemplates[spec.id]?.columns.find(([key])=>key===field)?.[1]
 return header?.replace(/\s+\(O\)$/i,'')??field
}

export function importTemplateHeaders(spec: ImportSpec) {
 const template=catalogTemplates[spec.id]
 if(template)return template.columns.map(([,header])=>header)
 const columns = [...spec.required,...spec.optional]
 if(spec.id==='proveedores')return [...spec.required.map(header=>`${header} (O)`),...spec.optional]
 if(spec.id!=='clientes')return columns
 return [...spec.required.map(header=>`(O) ${customerHeaderLabels[header]??header}`),...spec.optional]
}

function canonicalHeaders(spec: ImportSpec, headers: string[]) {
 const template=catalogTemplates[spec.id]
 const canonical = new Map(fieldsFor(spec).map(header=>[headerKey(header),header]))
 for(const [field,header] of template?.columns??[])canonical.set(headerKey(header),field)
 if(spec.id==='variantes')for(const name of ['Madre','Hijo','Nieto'])canonical.set(name.toLowerCase(),`SKU ${name}`)
 return headers.map(header=>canonical.get(headerKey(header))??header)
}
export function normalizeImportHeaders(spec: ImportSpec, headers: string[]) {
 const normalized=canonicalHeaders(spec,headers)
 if(new Set(normalized).size!==normalized.length)throw new Error('Las columnas deben representar campos distintos.')
 return normalized
}
export function markedImportFields(spec:ImportSpec,headers:string[],normalized:string[]){
 if(!catalogTemplates[spec.id])return []
 return normalized.filter((field,index)=>isMarked(headers[index])&&fieldsFor(spec).includes(field))
}
export interface ImportError {row:number;field:string;message:string;sheet?:string;column?:string;sku?:string;product?:string}
function columnName(index:number){
 let column=''
 for(let n=index+1;n>0;n=Math.floor((n-1)/26))column=String.fromCharCode(65+(n-1)%26)+column
 return column
}
export function importErrorRows(errors:ImportError[],spec?:ImportSpec){
 return errors.map(e=>({
  Hoja:e.sheet??'',Fila:e.row||'',Columna:e.column??'',Celda:e.column&&e.row?e.column+e.row:'',
  Campo:importColumnLabel(spec,e.field),SKU:e.sku??'',Producto:e.product??'',Motivo:e.message,
 }))
}
export function prepareImport(spec:ImportSpec,book:ImportSource&{rows:Record<string,string>[]}){
 const {sheet,invalidCells}=book,headers=canonicalHeaders(spec,book.headers)
 const errors:ImportError[]=[]
 headers.forEach((field,index)=>{
  if(headers.indexOf(field)!==index)errors.push({sheet,row:1,column:columnName(index),field,message:'Encabezado duplicado. Las columnas deben representar campos distintos.'})
  if(field==='__row'||(isMarked(book.headers[index])&&!fieldsFor(spec).includes(field)))errors.push({sheet,row:1,column:columnName(index),field,message:'Encabezado obligatorio no reconocido. Revisá el modelo.'})
 })
 const mandatory=requiredFields(spec,Object.fromEntries(headers.map(key=>[key,''])))
 for(const field of mandatory)if(!headers.includes(field)){
  errors.push({sheet,row:1,field,message:'Falta la columna obligatoria «'+importColumnLabel(spec,field)+'» en la primera fila.'})
 }
 if(!errors.length&&!book.rows.length)errors.push({sheet,row:0,field:'Archivo',message:'La primera hoja no tiene filas de datos.'})
 const records=errors.length?[]:book.rows.map(row=>({...Object.fromEntries(headers.map((header,index)=>[header,row[book.headers[index]]])),__row:row.__row}))
 const source:ImportSource={sheet,headers,invalidCells}
 return {errors,records,source,markedFields:markedImportFields(spec,book.headers,headers)}
}

export interface ImportPreview { errors:ImportError[];validRows:number[];total:number }
function num(value:string,field:string,optional=false) {if(!value&&optional)return 0;const number=Number(value.replace(',','.'));if(!Number.isFinite(number)||value==='')throw new Error(`${field}: ingresá un número válido sin separador de miles.`);return number}
function findMaster(s:State,key:string,value:string) {
 const fields:Record<string,string>={branches:'Sucursal',priceLists:'Lista Precios',deposits:'Deposito',treasury:'Cuenta',costCenters:'Centro Costos'}
 const list=s.masters[key]??[],byId=list.find(m=>m.id===value)
 if(byId)return byId.id
 const matches=list.filter(m=>m.name===value||m.code===value)
 if(matches.length!==1)throw new Error(`${fields[key]??key}: «${value}» ${matches.length?'es ambiguo. Usá el ID.':'no existe.'}`)
 return matches[0].id
}
function party(s:State,code:string,side:Side,field='Codigo'){const p=s.parties.find(p=>p.code===code&&p.side===side&&!p.archived);if(!p)throw new Error(`${field}: no existe la contraparte con código ${code}.`);return p}
function product(s:State,sku:string,field='SKU'){const p=s.products.find(p=>p.sku===sku);if(!p)throw new Error(`${field}: no existe el artículo ${sku}.`);return p}
function requiredFields(spec:ImportSpec,row:Record<string,string>){
 if(spec.id==='variantes'&&Object.hasOwn(row,'SKU')&&!Object.hasOwn(row,'SKU Madre')&&!Object.hasOwn(row,'SKU Hijo'))return ['SKU','Atributo','Valor']
 return spec.required
}
function yesNo(value:string,field:string){
 if(['si','sí','true','1'].includes(value.toLowerCase()))return true
 if(['no','false','0'].includes(value.toLowerCase()))return false
 throw new Error(`${field}: ingresá Sí o No.`)
}
class RowError extends Error {
 row:number
 constructor(row:Record<string,string>,message:string){
  super(message)
  this.row=Number(row.__row)
 }
}
function applyRows(s:State,spec:ImportSpec,rows:Record<string,string>[],role:Role,priceListId?:string) {
 if(spec.admin)requireAdmin(role)
 if(spec.required.includes('Fecha'))rows=rows.map(row=>{
  const date=parseCalendarDate(row.Fecha)
  if(!date)throw new RowError(row,'Fecha: ingresá una fecha válida en formato dd/mm/aaaa.')
  return {...row,Fecha:date}
 })
 const r=rows[0]
 if(['pedidos','ordenes','compras','pagos','saldos-clientes','saldos-proveedores'].includes(spec.id)) {
  if(s.documents.some(d=>d.observations.includes(`[Importación:${r.Referencia}]`)))throw new Error('Referencia: la referencia ya fue importada. Se evitó duplicar el movimiento.')
  const side:Side=spec.id==='pedidos'||spec.id==='saldos-clientes'?'cliente':'proveedor'
  const p=party(s,r.Codigo,side),branchId=findMaster(s,'branches',r.Sucursal)
  for(const row of rows){
   const mismatch=['Codigo','Sucursal','Fecha','Clase'].find(field=>row[field]!==r[field])
   if(mismatch)throw new RowError(row,mismatch+': debe coincidir con la primera fila del comprobante.')
  }
  const kind:Kind=spec.id==='pedidos'?'pedido':spec.id==='ordenes'?'orden-compra':spec.id==='compras'?'factura':spec.id==='pagos'?'pago':'saldo'
  const lines:Line[]=['pago','saldo'].includes(kind)?[]:rows.map(row=>{
   try{
    const p=product(s,row.SKU),quantity=num(row.Cantidad,'Cantidad')
    if(quantity<=0)throw new Error('Cantidad: ingresá una cantidad mayor que cero.')
    const price=kind==='pedido'?0:cents(num(row.Precio,'Precio'))
    if(!Number.isSafeInteger(price)||price<0)throw new Error('Precio: el importe no puede ser negativo ni superar el rango admitido.')
    const tax=kind==='pedido'?p.tax:row.IVA||p.tax
    if(!taxRates.includes(tax))throw new Error('IVA: alícuota no reconocida.')
    return {productId:p.id,description:p.name,unit:p.unit,quantity,price,tax,discount:kind==='pedido'?0:num(row.Descuento||'0','Descuento',true)}
   }catch(error){throw new RowError(row,error instanceof Error?error.message:'Error de validación')}
  })
  const payment=kind==='pago'?{method:r['Forma Pago'],amount:cents(num(r.Importe,'Importe')),treasuryId:findMaster(s,'treasury',r.Cuenta),reference:r.Referencia}:null
  if(payment&&['Cheque','Retención'].includes(payment.method))throw new Error('Cheques y retenciones se registran desde Pagos con sus datos completos.')
  const applied=payment&&r.Aplicacion?s.documents.find(d=>d.number===r.Aplicacion):null
  if(r.Aplicacion&&!applied)throw new Error('El comprobante de aplicación no existe.')
  createDocument(s,{kind,side,letter:(r.Clase||'X') as 'A'|'B'|'C'|'X',date:r.Fecha,due:r.Fecha,branchId,partyId:p.id,lines,payments:payment?[payment]:[],perceptions:0,sourceId:'',allocations:applied?[{documentId:applied.id,amount:payment!.amount}]:[],observations:`${r.Observaciones||''} [Importación:${r.Referencia}]`,responsible:'Importación',costCenter:r['Centro Costos']?findMaster(s,'costCenters',r['Centro Costos']):'',depositId:'',official:false,valued:kind!=='pedido',seller:p.seller,priceList:r['Lista Precios']?findMaster(s,'priceLists',r['Lista Precios']):p.priceList,total:kind==='saldo'?cents(num(r.Saldo,'Saldo')):undefined},role)
  return
 }
 if(spec.id==='clientes'||spec.id==='proveedores') {
  const side=spec.id==='clientes'?'cliente':'proveedor'
  if(s.parties.some(p=>p.side===side&&p.code===r.Codigo))throw new Error('Codigo: el código ya existe. La importación de altas no modifica datos existentes.')
  const iva=side==='proveedor'&&(!r['Condicion IVA']?.trim()||!r.CUIT?.trim())?'Consumidor Final':r['Condicion IVA'].trim()
  const p:Party={id:uid(),side,code:r.Codigo,name:r['Razon Social'],cuit:r.CUIT?.trim()||'',iva,address:r.Domicilio||'',province:r.Provincia||s.settings.province,phone:r.Telefono||'',email:r.Mail||'',paymentTerms:r['Condicion Pago']||'Cuenta corriente 30 días',priceList:r['Lista Precios']?findMaster(s,'priceLists',r['Lista Precios']):'general',discount:num(r.Descuento||'0','Descuento'),seller:r.Vendedor?party(s,r.Vendedor,'proveedor','Vendedor').id:'',commission:num(r.Comision||'0','Comision'),paymentMethod:r['Forma Pago']||'',transport:r.Transporte||'',category:r.Rubro||''};saveParty(s,p)
 } else if(spec.id==='productos') {
  if(s.products.some(p=>p.sku.toLowerCase()===r.SKU.toLowerCase()))throw new Error('SKU: ya existe. Usá Stock o Precios para actualizarlo.')
  const tax=r.IVA?.trim().replace(/\s*%$/,'').replace(',','.')||s.settings.defaultVat
  if(!taxRates.includes(tax))throw new Error('IVA: alícuota no reconocida.')
  if(r.Unidad&&!units.includes(r.Unidad))throw new Error('Unidad: no reconocida.')
  const p:Product={
   id:uid(),sku:r.SKU,name:r.Descripcion,kind:r.Tipo||'Producto',category:r.Rubro,subcategory:r.Subrubro||'',tax,
   barcode:r['Codigo de barras']||'',minimum:num(r['Stock Minimo']||'0','Stock Minimo'),
   supplier:r.Proveedor?party(s,r.Proveedor,'proveedor','Proveedor').id:'',negative:yesNo(r['Acepta Stock Negativo'],'Acepta Stock Negativo'),
   brand:r.Marca||'',model:r.Modelo||'',variants:yesNo(r['Utiliza variantes'],'Utiliza variantes')?'Sí':'No',unit:r.Unidad||'Unidad',
   price:cents(num(r.Precio||'0','Precio')),cost:cents(num(r.Costo||'0','Costo')),parent:r.Padre?product(s,r.Padre,'Padre').id:'',
  }
  saveProduct(s,p)
  if(r['Stock Real']) {requireAdmin(role);const q=num(r['Stock Real'],'Stock Real');if(q!==0)adjustStock(s,role,p.id,r.Deposito?findMaster(s,'deposits',r.Deposito):'principal',q,'Stock inicial por importación',today())}
 } else if(spec.id==='stock') {
  const p=product(s,r.SKU),depositId=findMaster(s,'deposits',r.Deposito),current=s.stockMoves.filter(m=>m.productId===p.id&&m.depositId===depositId).reduce((n,m)=>n+m.quantity,0),target=num(r['Stock Real'],'Stock Real');if(target!==current)adjustStock(s,role,p.id,depositId,target-current,r.Motivo||'Actualización masiva de stock',today())
 } else if(spec.id==='depositos') {
  const branchId=findMaster(s,'branches',r.Sucursal)
  if(s.masters.deposits.some(d=>d.branchId===branchId&&String(d.name).toLowerCase()===r.Nombre.toLowerCase()))throw new Error('Ya existe un depósito con ese nombre en la sucursal.')
  saveMaster(s,'deposits',{id:uid(),name:r.Nombre,branchId,address:r.Domicilio||''},role)
 } else if(spec.id==='imagenes') {
  const item=product(s,r.SKU),imageUrl=httpsUrl(r.URL)
  if(!imageUrl)throw new Error('URL: ingresá una dirección HTTPS válida.')
  saveProduct(s,{...item,imageUrl})
 } else if(spec.id==='variantes') {
  const legacy=requiredFields(spec,r).includes('SKU')
  let target:Product
  if(legacy)target=product(s,r.SKU)
  else{
   const mother=s.products.find(item=>item.sku.toLowerCase()===r['SKU Madre'].toLowerCase())
   if(!mother||mother.parent||mother.kind!=='Producto')throw new Error('SKU Madre: debe existir como artículo sin padre.')
   if(Boolean(r.Atributo)!==Boolean(r.Valor))throw new Error(r.Atributo?'Valor: completá el valor del atributo.':'Atributo: completá el atributo del valor.')
   const child=importVariantProduct(s,mother,r['SKU Hijo'],'SKU Hijo',r['SKU Nieto']?undefined:r)
   target=r['SKU Nieto']?importVariantProduct(s,child,r['SKU Nieto'],'SKU Nieto',r):child
  }
  if(r.Atributo&&r.Valor){
   if(!legacy&&s.masters.variants.some(item=>item.productId===target.id&&item.attribute===r.Atributo&&item.value===r.Valor)){
    throw new Error('Valor: el atributo ya está registrado para este SKU.')
   }
   saveMaster(s,'variants',{id:uid(),name:r.Nombre||`${target.sku} ${r.Atributo} ${r.Valor}`,
    productId:target.id,attribute:r.Atributo,value:r.Valor},role)
  }
 }
 else if(spec.id==='ecommerce')saveMaster(s,'ecommerce',{id:uid(),name:r.Nombre||`${r.SKU} ${r.Plataforma}`,productId:product(s,r.SKU).id,platform:r.Plataforma,externalId:r['ID Externo'],...(r['ID Variante Externa']?{externalVariantId:r['ID Variante Externa'].trim()}:{})},role)
 else if(spec.id==='combos')saveMaster(s,'combos',{id:uid(),name:r.Nombre,components:r.Componentes,price:num(r.Precio,'Precio')},role)
 else if(spec.id==='listas-precios')saveMaster(s,'priceLists',{id:uid(),name:r.Nombre,branchId:findMaster(s,'branches',r.Sucursal),adjustment:num(r.Ajuste,'Ajuste')},role)
 else if(spec.id==='precios') {
  const productId=product(s,r.SKU).id,priceList=priceListId??findMaster(s,'priceLists',r['Lista Precios'])
  const list=s.masters.priceLists.find(item=>item.id===priceList)
  if(!list||!s.masters.branches.some(b=>b.id===list.branchId&&b.active!==false))throw new Error('Lista Precios: elegí una lista de una sucursal activa.')
  if(priceListId&&r['Lista Precios']&&![list.id,list.name].includes(r['Lista Precios']))throw new Error('Lista Precios: la fila indica otra lista de precios.')
  const existing=s.masters.prices.find(x=>x.productId===productId&&x.priceList===priceList),price=cents(num(r.Precio,'Precio'))
  if(!Number.isSafeInteger(price)||price<0)throw new Error('Precio: el importe no puede ser negativo ni superar el rango admitido.')
  saveMaster(s,'prices',{id:existing?.id||uid(),name:`${r.SKU} ${list.name}`,productId,priceList,price},role)
 }
}
function importVariantProduct(state:State,parent:Product,sku:string,field:string,row?:Record<string,string>){
 const existing=state.products.find(item=>item.sku.toLowerCase()===sku.toLowerCase())
 if(existing&&(existing.parent!==parent.id||existing.kind!=='Producto'))throw new Error(`${field}: el SKU ya está asociado a otro artículo.`)
 if(existing&&!row)return existing
 const item:Product=existing?{...existing}:{...parent,id:uid(),sku,name:`${parent.name} · ${sku}`,parent:parent.id,barcode:''}
 if(!existing){delete item.skuType;delete item.skuMother;delete item.skuChild;delete item.skuGrandchild}
 if(row){
  item.name=row.Descripcion||item.name
  item.barcode=row['Codigo de barras']||item.barcode
  if(row.Precio)item.price=cents(num(row.Precio,'Precio'))
  if(row.Costo)item.cost=cents(num(row.Costo,'Costo'))
 }
 saveProduct(state,item)
 return item
}

export function processImport(state:State,spec:ImportSpec,rows:Record<string,string>[],role:Role,commit=false,markedFields:string[]=[],profileId?:string,source?:ImportSource):ImportPreview {
 const profile=state.importProfiles?.find(item=>item.id===profileId&&item.specId===spec.id)
 if(profileId&&!profile)throw new Error('La importación seleccionada no corresponde a este tipo de archivo.')
 if(spec.admin)requireAdmin(role)
 spec=importSpecForProfile(spec,profile)
 if(source&&(!Array.isArray(source.headers)||source.headers.some(h=>typeof h!=='string')||typeof source.sheet!=='string'||source.sheet.length>31))throw new Error('La información de la hoja es inválida.')
 const invalid=new Map<number,ImportError[]>()
 if(source?.invalidCells){
  if(!Array.isArray(source.invalidCells))throw new Error('Las celdas informadas son inválidas.')
  for(const cell of source.invalidCells){
   if(!Number.isInteger(cell.row)||!Number.isInteger(cell.index)||!source.headers[cell.index]||!['formula','error'].includes(cell.kind))throw new Error('La celda informada es inválida.')
   const message=cell.kind==='formula'?'Las fórmulas no se importan. Pegá los valores antes de subir el archivo.':'La celda contiene un error de Excel.'
   const issues=invalid.get(cell.row)??[]
   issues.push({row:cell.row,field:source.headers[cell.index],message})
   invalid.set(cell.row,issues)
  }
 }
 if(!Array.isArray(markedFields)||markedFields.some(field=>!catalogTemplates[spec.id]||!fieldsFor(spec).includes(field)))throw new Error('Hay columnas obligatorias inválidas.')
 let working=structuredClone(state)
 const errors:ImportError[]=[],validRows:number[]=[]
 const grouped=new Map<string,Record<string,string>[]>()
 const documentType=['pedidos','ordenes','compras'].includes(spec.id)
 rows.forEach((r,i)=>{
  const key=documentType&&r.Referencia?'ref:'+r.Referencia:'row:'+i
  const group=grouped.get(key)??[]
  group.push(r);grouped.set(key,group)
 })
 for(const group of grouped.values()) {
  const issues=group.flatMap(row=>{
   const cellErrors=invalid.get(Number(row.__row))??[]
   const missing=[...new Set([...requiredFields(spec,row),...markedFields])]
    .filter(field=>!cellErrors.some(issue=>issue.field===field)&&(typeof row[field]!=='string'||!row[field].trim()))
    .map(field=>({row:Number(row.__row),field,message:'Campo obligatorio vacío.'}))
   return [...cellErrors,...missing]
  })
  if(issues.length){
   errors.push(...issues)
   for(const row of group)if(!issues.some(error=>error.row===Number(row.__row)))errors.push({
    row:Number(row.__row),field:'Referencia',message:'Otra fila del comprobante tiene errores.',
   })
   continue
  }
  const trial=structuredClone(working)
  try{applyRows(trial,spec,group,role,profile?.priceListId);working=trial;validRows.push(...group.map(r=>Number(r.__row)))}
  catch(e){
   const message=e instanceof Error?e.message:'Error de validación'
   for(const row of group){
    const n=Number(row.__row)
    if(e instanceof RowError&&e.row!==n)errors.push({row:n,field:'Referencia',message:`La fila ${e.row} del mismo comprobante tiene errores.`})
    else errors.push({row:n,field:message.includes(':')?message.split(':')[0]:'Registro',message})
   }
  }
 }
 if(source){
  const byRow=new Map(rows.map(row=>[Number(row.__row),row]))
  for(const error of errors){
   const row=byRow.get(error.row)
   error.sheet=source.sheet
   error.column=columnName(source.headers.indexOf(error.field))
   error.sku=row?.['SKU Nieto']||row?.['SKU Hijo']||row?.['SKU Madre']||row?.SKU||''
   error.product=row?.Descripcion||(error.sku?state.products.find(item=>item.sku===error.sku)?.name:'')||''
  }
 }
 if(commit)Object.assign(state,working)
 return {errors,validRows,total:rows.length}
}
