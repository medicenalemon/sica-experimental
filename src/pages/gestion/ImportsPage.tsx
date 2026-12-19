import { useState } from 'react'
import type { CSSProperties } from 'react'
import { Download, Upload, CheckCircle2, Users, Truck, Package, Shapes, Boxes, Warehouse, Image, UserRound, Wallet, Tags, List, ClipboardList, ShoppingBag, Store, CreditCard, Link2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '@/state/context'
import { importSpecs, importColumnLabel, importTemplateFile, importTemplateHeaders, markedImportFields, normalizeImportHeaders, processImport } from '@/domain/imports'
import type { ImportPreview } from '@/domain/imports'
import { exportXlsx, readXlsx } from '@/domain/files'
import {canAccess} from '@/domain/permissions'
import {dateLabel} from '@/domain/constants'
import { Page, Panel, Field, DataTable, Hint, Metric } from '@/components/gestion/UI'

const importCards = [
 ['clientes', 'ABM Clientes', Users, '#2382c3'],
 ['proveedores', 'ABM Proveedores', Truck, '#3b23c4'],
 ['productos', 'Artículos/SKU', Package, '#aa22c4'],
 ['variantes', 'Variantes', Shapes, '#c2226b'],
 ['stock', 'Stock\nactualizado', Boxes, '#c45224'],
 ['depositos', 'Depositos', Warehouse, '#c4c523'],
 ['imagenes', 'Imagenes', Image, '#54c225'],
 ['saldos-clientes', 'Saldos\nclientes', UserRound, '#24c36a'],
 ['saldos-proveedores', 'Saldos\nproveedores', Wallet, '#24a9c3'],
 ['precios', 'Precios', Tags, '#243ac4'],
 ['listas-precios', 'Listas de\nprecios', List, '#8422c6'],
 ['combos', 'Combos', Package, '#c22391'],
 ['pedidos', 'Pedidos de\nventa', ClipboardList, '#c42724'],
 ['ordenes', 'Órdenes de\ncompra', ShoppingBag, '#c59a25'],
 ['compras', 'Compras', Store, '#7dc325'],
 ['pagos', 'Pago a\nproveedores', CreditCard, '#23c439'],
 ['ecommerce', 'E-commerce\n(vínculos de\nSKU)', Link2, '#23c4b1'],
] as const

export function ImportsHub() {
 const {session}=useStore()
 return <section className="erp-page imports-hub" aria-labelledby="imports-title">
  <header className="imports-hub-header">
   <h1 id="imports-title">Importaciones</h1>
   <p>Elegí el tipo de archivo para abrir su importación masiva.</p>
  </header>
  <div className="import-options">
   {importCards.filter(([id])=>canAccess(session,`/importaciones/${id}`)).map(([id, label, Icon, color]) => <Link key={id} className="import-option" to={`/importaciones/${id}`}
    aria-label={`${label.replaceAll('\n', ' ')} · Importar XLSX`}
    style={{ '--import-color': color } as CSSProperties}>
    <Icon size={28} aria-hidden="true" />
    <span className="import-option-label" data-multiline={label.includes('\n')}>{label}</span>
    <span className="import-option-action">Importar XLSX</span>
   </Link>)}
  </div>
 </section>
}

export default function ImportsPage({type='',history=false}:{type?:string;history?:boolean}) {
 const {data,session,transact,notify}=useStore()
 const [selected,setSelected]=useState(type||'clientes'),[filename,setFilename]=useState(''),[rows,setRows]=useState<Record<string,string>[]>([]),[preview,setPreview]=useState<ImportPreview|null>(null),[busy,setBusy]=useState(false)
 const [markedFields,setMarkedFields]=useState<string[]>([]),[importComplete,setImportComplete]=useState(false)
 const accessible=importSpecs.filter(item=>canAccess(session,`/importaciones/${item.id}`))
 const spec=accessible.find(s=>s.id===selected)??accessible[0]
 const templateFile=spec&&importTemplateFile(spec)
 async function read(file:File|undefined) {
  if(!file||!spec)return
  setBusy(true)
  setImportComplete(false)
  setPreview(null)
  setRows([])
  try {
   const book=await readXlsx(file)
   const headers=normalizeImportHeaders(spec,book.headers)
   const required=markedImportFields(spec,book.headers,headers)
   const missing=spec.required.filter(header=>!headers.includes(header))
   if(missing.length&&!['productos','variantes'].includes(spec.id))throw new Error(`Faltan columnas: ${missing.join(', ')}`)
   const records=book.rows.map(row=>({...Object.fromEntries(headers.map((header,index)=>[header,row[book.headers[index]]])),__row:row.__row}))
   const result=processImport(data,spec,records,session!.role,false,required)
   setMarkedFields(required)
   setFilename(file.name)
   setRows(records)
   setPreview(result)
  } catch(error) {
   notify(`Error: ${error instanceof Error?error.message:'No se pudo leer el archivo.'}`)
  } finally {
   setBusy(false)
  }
 }
 async function commit() {
  if(!spec||!preview||!rows.length||importComplete)return
  if(await transact(`/importaciones/${spec.id}`,'Importar archivo',filename,{type:'import.run',specId:spec.id,rows,filename,markedFields})){
   setImportComplete(true)
  }
 }
 if(!history&&!spec)return <Page title="Importaciones XLSX"><Hint>Tu perfil no tiene permiso para importar ningún tipo de archivo.</Hint></Page>
 const runs=data.imports.slice().reverse().map(r=>({...r,date:dateLabel(r.at),errorsCount:r.errors.length}))
 return <Page actions={<><Link className="button secondary" to="/importaciones">Volver a Importaciones</Link><Link className="button secondary" to={history?"/importaciones/gestionar":"/importaciones/historial"}>{history?"Gestionar importaciones":"Historial"}</Link></>} title={history?'Historial de importaciones':'Importaciones XLSX'} subtitle="Plantillas por tipo, validación previa y errores descargables. Las filas con errores no se incorporan.">{!history&&<><Panel title="1. Elegir tipo y descargar modelo"><div className="form-grid"><Field label="Tipo de importación"><select value={spec.id} onChange={e=>{setSelected(e.target.value);setPreview(null);setRows([]);setImportComplete(false)}}>{accessible.map(s=><option key={s.id} value={s.id}>{s.name}{s.admin?' · Admin':''}</option>)}</select></Field><div className="actions">{templateFile
  ?<a className="button secondary" href={`${import.meta.env.BASE_URL}modelos-importacion/${encodeURIComponent(templateFile)}`} download={templateFile}><Download size={16}/>Descargar modelo XLSX</a>
  :<button className="button secondary" onClick={()=>exportXlsx(`Modelo SICA ${spec.name}`,[],importTemplateHeaders(spec))}><Download size={16}/>Descargar modelo XLSX</button>}</div></div><p className="muted">Obligatorias: {spec.required.map(column=>importColumnLabel(spec,column)).join(' · ')}</p><p className="muted">Opcionales: {spec.optional.map(column=>importColumnLabel(spec,column)).join(' · ')||'Ninguna'}</p></Panel><Hint>Importes en ARS sin separador de miles. Fechas dd/mm/aaaa. Referencias a sucursal, depósito y lista mediante nombre o ID. En pedidos y compras, repetí Referencia para agrupar varias líneas de un mismo comprobante. Si una línea falla, se rechaza el comprobante completo.</Hint>{spec.id==='proveedores'&&<Hint>Si falta la condición de IVA o el CUIT, el proveedor se registra como Consumidor Final. El CUIT puede quedar vacío.</Hint>}{spec.id==='productos'&&<Hint>Si dejás IVA vacío, se aplica la alícuota por defecto de la empresa. Para conservar ceros iniciales en SKU o códigos de barras, cargalos como texto.</Hint>}{spec.id==='variantes'&&<Hint>Indicá un SKU Madre existente y los códigos completos de Hijo y Nieto. Si dejás Nieto vacío, la descripción y el código de barras corresponden al Hijo.</Hint>}{spec.id==='combos'&&<Hint>Componentes: SKU:cantidad separados por coma, por ejemplo REM-M-NEG:2, PANT-42-AZ:1. Deben existir y no repetirse. Precio es neto en ARS, antes de IVA y descuento del cliente. Usá punto para cantidades decimales.</Hint>}<Panel title="2. Subir y validar"><Field label="Archivo .xlsx (hasta 10 MB y 5000 filas)"><input type="file" accept=".xlsx" disabled={busy||Boolean(spec.admin&&session?.role!=='Administrador General')} onChange={e=>read(e.target.files?.[0])}/></Field>{busy&&<p>Analizando archivo…</p>}</Panel>{preview&&<><div className="metrics-grid"><Metric label="Filas totales" value={preview.total}/><Metric label="Filas válidas" value={preview.validRows.length}/><Metric label="Filas rechazadas" value={preview.total-preview.validRows.length}/><Metric label="Errores detectados" value={preview.errors.length}/></div><Panel title="3. Revisar y confirmar"><p>{filename}</p><div className="actions"><button className="button" disabled={!preview.validRows.length||importComplete} onClick={commit}><CheckCircle2 size={16}/>{importComplete?'Importación guardada':`Importar ${preview.validRows.length} filas válidas`}</button>{preview.errors.length>0&&<button className="button secondary" onClick={()=>exportXlsx('Errores de importación',preview.errors.map(e=>({Fila:e.row,Columna:importColumnLabel(spec,e.field),Error:e.message})))}><Download size={16}/>Descargar errores</button>}</div></Panel><DataTable title="Vista previa" rows={rows.slice(0,100).map(r=>({...r,estado:preview.validRows.includes(Number(r.__row))?'Válida':'Rechazada'}))} columns={[{key:'__row',label:'Fila'},...spec.required.slice(0,5).map(h=>({key:h,label:importColumnLabel(spec,h)})),{key:'estado',label:'Estado'}]}/></>}</>}{canAccess(session,'/importaciones/historial')&&<Panel title="Historial"><DataTable title="Importaciones" rows={runs} columns={[{key:'date',label:'Fecha'},{key:'name',label:'Archivo'},{key:'type',label:'Tipo'},{key:'total',label:'Total'},{key:'ok',label:'Importadas'},{key:'errorsCount',label:'Errores'},{key:'user',label:'Responsable'},{key:'actions',label:'Descarga',render:r=><button className="button secondary small" disabled={!Number(r.errorsCount)} onClick={()=>exportXlsx('Errores importación',(r.errors as ImportPreview['errors']).map(e=>({Fila:e.row,Columna:importColumnLabel(importSpecs.find(item=>item.name===r.type),e.field),Error:e.message})))}><Upload size={14}/>Errores</button>}]}/></Panel>}</Page>
}
