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
 {id:'pedidos',name:'Pedidos de venta',required:['Referencia','Codigo','SKU','Cantidad','Precio','Fecha','Sucursal'],optional:['Observaciones','Lista Precios','Descuento']},
 {id:'ordenes',name:'Órdenes de compra',required:['Referencia','Codigo','SKU','Cantidad','Precio','Fecha','Sucursal'],optional:['Observaciones']},
 {id:'compras',name:'Compras',required:['Referencia','Codigo','SKU','Cantidad','Precio','Fecha','Sucursal','Clase'],optional:['IVA','Centro Costos','Observaciones']},
 {id:'pagos',name:'Pago a proveedores',required:['Referencia','Codigo','Importe','Fecha','Sucursal','Cuenta','Forma Pago'],optional:['Aplicacion','Observaciones']},
 {id:'ecommerce',name:'E-commerce (vínculos de SKU)',required:['SKU','Plataforma','ID Externo'],optional:['Nombre','ID Variante Externa']},
]
const customerHeaderLabels: Record<string,string> = {'Razon Social':'Razón Social',Codigo:'Código','Condicion IVA':'Condición IVA',Comision:'Comisión'}
const headerKey = (value:string) => value.trim().replace(/^\(O\)\s*|\s*\(O\)$/gi,'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const legacyFields:Record<string,string[]>={productos:['Tipo','Padre'],variantes:['SKU','Nombre','Atributo','Valor','Precio','Costo']}
const fieldsFor=(spec:ImportSpec)=>[...spec.required,...spec.optional,...(legacyFields[spec.id]??[])]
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

export function normalizeImportHeaders(spec: ImportSpec, headers: string[]) {
 const template=catalogTemplates[spec.id]
 if(spec.id!=='clientes'&&spec.id!=='proveedores'&&!template)return headers
 const canonical = new Map(fieldsFor(spec).map(header=>[headerKey(header),header]))
 for(const [field,header] of template?.columns??[])canonical.set(headerKey(header),field)
 if(spec.id==='variantes')for(const name of ['Madre','Hijo','Nieto'])canonical.set(name.toLowerCase(),`SKU ${name}`)
 const normalized = headers.map(header=>canonical.get(headerKey(header))??header)
 if(new Set(normalized).size!==normalized.length)throw new Error('Las columnas deben representar campos distintos.')
 return normalized
}
export function markedImportFields(spec:ImportSpec,headers:string[],normalized:string[]){
 if(!catalogTemplates[spec.id])return []
 return normalized.filter((field,index)=>isMarked(headers[index])&&fieldsFor(spec).includes(field))
}
export interface ImportError { row:number;field:string;message:string }
export interface ImportPreview { errors:ImportError[];validRows:number[];total:number }
function num(value:string,field:string,optional=false) {if(!value&&optional)return 0;const number=Number(value.replace(',','.'));if(!Number.isFinite(number)||value==='')throw new Error(`${field}: ingresá un número válido sin separador de miles.`);return number}
function findMaster(s:State,key:string,value:string) {const m=s.masters[key]?.find(m=>m.id===value||m.name===value||m.code===value);if(!m)throw new Error(`${value}: no existe en ${key}.`);return m.id}
function party(s:State,code:string,side:Side){const p=s.parties.find(p=>p.code===code&&p.side===side&&!p.archived);if(!p)throw new Error(`Código ${code}: la contraparte no existe.`);return p}
function product(s:State,sku:string){const p=s.products.find(p=>p.sku===sku);if(!p)throw new Error(`SKU ${sku}: no existe.`);return p}
function requiredFields(spec:ImportSpec,row:Record<string,string>){
 if(spec.id==='variantes'&&Object.hasOwn(row,'SKU')&&!Object.hasOwn(row,'SKU Madre')&&!Object.hasOwn(row,'SKU Hijo'))return ['SKU','Atributo','Valor']
 return spec.required
}
function yesNo(value:string,field:string){
 if(['si','sí','true','1'].includes(value.toLowerCase()))return true
 if(['no','false','0'].includes(value.toLowerCase()))return false
 throw new Error(`${field}: ingresá Sí o No.`)
}
function applyRows(s:State,spec:ImportSpec,rows:Record<string,string>[],role:Role) {
 if(spec.admin)requireAdmin(role)
 if(spec.required.includes('Fecha'))rows=rows.map(row=>{
  const date=parseCalendarDate(row.Fecha)
  if(!date)throw new Error('Fecha: ingresá una fecha válida en formato dd/mm/aaaa.')
  return {...row,Fecha:date}
 })
 const r=rows[0]
 if(['pedidos','ordenes','compras','pagos','saldos-clientes','saldos-proveedores'].includes(spec.id)) {
  if(s.documents.some(d=>d.observations.includes(`[Importación:${r.Referencia}]`)))throw new Error('La referencia ya fue importada. Se evitó duplicar el movimiento.')
  const side:Side=spec.id==='pedidos'||spec.id==='saldos-clientes'?'cliente':'proveedor'
  const p=party(s,r.Codigo,side),branchId=findMaster(s,'branches',r.Sucursal)
  if(rows.some(x=>x.Codigo!==r.Codigo||x.Sucursal!==r.Sucursal||x.Fecha!==r.Fecha||x.Clase!==r.Clase))throw new Error('Las filas de una referencia deben tener la misma contraparte, fecha, sucursal y clase.')
  const kind:Kind=spec.id==='pedidos'?'pedido':spec.id==='ordenes'?'orden-compra':spec.id==='compras'?'factura':spec.id==='pagos'?'pago':'saldo'
  const lines:Line[]=rows.filter(()=>!['pago','saldo'].includes(kind)).map(row=>{const p=product(s,row.SKU);return {productId:p.id,description:p.name,unit:p.unit,quantity:num(row.Cantidad,'Cantidad'),price:cents(num(row.Precio,'Precio')),tax:row.IVA||p.tax,discount:num(row.Descuento||'0','Descuento',true)}})
  const payment=kind==='pago'?{method:r['Forma Pago'],amount:cents(num(r.Importe,'Importe')),treasuryId:findMaster(s,'treasury',r.Cuenta),reference:r.Referencia}:null
  if(payment&&['Cheque','Retención'].includes(payment.method))throw new Error('Cheques y retenciones se registran desde Pagos con sus datos completos.')
  const applied=payment&&r.Aplicacion?s.documents.find(d=>d.number===r.Aplicacion):null
  if(r.Aplicacion&&!applied)throw new Error('El comprobante de aplicación no existe.')
  createDocument(s,{kind,side,letter:(r.Clase||'X') as 'A'|'B'|'C'|'X',date:r.Fecha,due:r.Fecha,branchId,partyId:p.id,lines,payments:payment?[payment]:[],perceptions:0,sourceId:'',allocations:applied?[{documentId:applied.id,amount:payment!.amount}]:[],observations:`${r.Observaciones||''} [Importación:${r.Referencia}]`,responsible:'Importación',costCenter:r['Centro Costos']?findMaster(s,'costCenters',r['Centro Costos']):'',depositId:'',official:false,valued:true,seller:p.seller,priceList:r['Lista Precios']?findMaster(s,'priceLists',r['Lista Precios']):p.priceList,total:kind==='saldo'?cents(num(r.Saldo,'Saldo')):undefined},role)
  return
 }
 if(spec.id==='clientes'||spec.id==='proveedores') {
  const side=spec.id==='clientes'?'cliente':'proveedor'
  if(s.parties.some(p=>p.side===side&&p.code===r.Codigo))throw new Error('El código ya existe. La importación de altas no modifica datos existentes.')
  const iva=side==='proveedor'&&(!r['Condicion IVA']?.trim()||!r.CUIT?.trim())?'Consumidor Final':r['Condicion IVA'].trim()
  const p:Party={id:uid(),side,code:r.Codigo,name:r['Razon Social'],cuit:r.CUIT?.trim()||'',iva,address:r.Domicilio||'',province:r.Provincia||s.settings.province,phone:r.Telefono||'',email:r.Mail||'',paymentTerms:r['Condicion Pago']||'Cuenta corriente 30 días',priceList:r['Lista Precios']?findMaster(s,'priceLists',r['Lista Precios']):'general',discount:num(r.Descuento||'0','Descuento'),seller:r.Vendedor?party(s,r.Vendedor,'proveedor').id:'',commission:num(r.Comision||'0','Comision'),paymentMethod:r['Forma Pago']||'',transport:r.Transporte||'',category:r.Rubro||''};saveParty(s,p)
 } else if(spec.id==='productos') {
  if(s.products.some(p=>p.sku.toLowerCase()===r.SKU.toLowerCase()))throw new Error('SKU: ya existe. Usá Stock o Precios para actualizarlo.')
  const tax=r.IVA?.trim().replace(/\s*%$/,'').replace(',','.')||s.settings.defaultVat
  if(!taxRates.includes(tax))throw new Error('IVA: alícuota no reconocida.')
  if(r.Unidad&&!units.includes(r.Unidad))throw new Error('Unidad: no reconocida.')
  const p:Product={
   id:uid(),sku:r.SKU,name:r.Descripcion,kind:r.Tipo||'Producto',category:r.Rubro,subcategory:r.Subrubro||'',tax,
   barcode:r['Codigo de barras']||'',minimum:num(r['Stock Minimo']||'0','Stock Minimo'),
   supplier:r.Proveedor?party(s,r.Proveedor,'proveedor').id:'',negative:yesNo(r['Acepta Stock Negativo'],'Acepta Stock Negativo'),
   brand:r.Marca||'',model:r.Modelo||'',variants:yesNo(r['Utiliza variantes'],'Utiliza variantes')?'Sí':'No',unit:r.Unidad||'Unidad',
   price:cents(num(r.Precio||'0','Precio')),cost:cents(num(r.Costo||'0','Costo')),parent:r.Padre?product(s,r.Padre).id:'',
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
 else if(spec.id==='precios') {const productId=product(s,r.SKU).id,priceList=findMaster(s,'priceLists',r['Lista Precios']),existing=s.masters.prices.find(x=>x.productId===productId&&x.priceList===priceList),price=cents(num(r.Precio,'Precio'));if(price<0)throw new Error('El precio no puede ser negativo.');saveMaster(s,'prices',{id:existing?.id||uid(),name:`${r.SKU} ${r['Lista Precios']}`,productId,priceList,price},role)}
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

export function processImport(state:State,spec:ImportSpec,rows:Record<string,string>[],role:Role,commit=false,markedFields:string[]=[]):ImportPreview {
 if(!Array.isArray(markedFields)||markedFields.some(field=>!catalogTemplates[spec.id]||!fieldsFor(spec).includes(field)))throw new Error('Hay columnas obligatorias inválidas.')
 let working=structuredClone(state)
 const errors:ImportError[]=[],validRows:number[]=[]
 const grouped=new Map<string,Record<string,string>[]>()
 const documentType=['pedidos','ordenes','compras'].includes(spec.id)
 rows.forEach((r,i)=>{const key=documentType?(r.Referencia||String(i)):String(i);grouped.set(key,[...(grouped.get(key)||[]),r])})
 for(const group of grouped.values()) {
  const missing=group.flatMap(row=>[...new Set([...requiredFields(spec,row),...markedFields])].filter(field=>typeof row[field]!=='string'||!row[field].trim())
   .map(field=>({row:Number(row.__row),field,message:'Campo obligatorio vacío.'})))
  if(missing.length){
   errors.push(...missing)
   for(const row of group)if(!missing.some(error=>error.row===Number(row.__row)))errors.push({
    row:Number(row.__row),field:'Referencia',message:'Otra fila del comprobante tiene campos obligatorios vacíos.',
   })
   continue
  }
  const trial=structuredClone(working)
  try{applyRows(trial,spec,group,role);working=trial;validRows.push(...group.map(r=>Number(r.__row)))}
  catch(e){const message=e instanceof Error?e.message:'Error de validación';group.forEach(r=>errors.push({row:Number(r.__row),field:message.includes(':')?message.split(':')[0]:'Registro',message}))}
 }
 if(commit)Object.assign(state,working)
 return {errors,validRows,total:rows.length}
}
