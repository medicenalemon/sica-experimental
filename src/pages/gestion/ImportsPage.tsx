import { useState } from 'react'
import type { CSSProperties } from 'react'
import { Download, Plus, CheckCircle2, Users, Truck, Package, Shapes, Boxes, Warehouse, Image, UserRound, Wallet, Tags, List, ClipboardList, ShoppingBag, Store, CreditCard, Link2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '@/state/context'
import { importSpecs, importColumnLabel, importTemplateFile, importTemplateHeaders, importSpecForProfile, prepareImport, importErrorRows, processImport } from '@/domain/imports'
import type { ImportPreview, ImportError, ImportSpec, PriceTarget } from '@/domain/imports'
import { exportXlsx, readXlsx, XlsxError } from '@/domain/files'
import {canAccess} from '@/domain/permissions'
import {dateLabel} from '@/domain/constants'
import { Page, Panel, Field, DataTable, Hint, Metric, Modal } from '@/components/gestion/UI'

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

function NewImport({spec,onClose,onSave}:{spec:ImportSpec;onClose:()=>void;onSave:(id:string)=>void}){
 const {data,currentData,branch,transact,busy}=useStore()
 const branches=data.masters.branches.filter(b=>b.active!==false)
 const [name,setName]=useState('')
 const [branchId,setBranchId]=useState(branches.find(b=>b.id===branch)?.id??branches[0]?.id??'')
 const [listId,setListId]=useState(''),[listName,setListName]=useState('')
 const lists=data.masters.priceLists.filter(list=>list.branchId===branchId)
 async function save(){
  let target:PriceTarget|undefined
  if(spec.id==='precios')target=listId==='new'?{branchId,newListName:listName}:{branchId,listId}
  if(await transact(`/importaciones/${spec.id}`,'Crear importación',name,{type:'import.profile',specId:spec.id,name,target})){
   const saved=currentData().importProfiles?.find(item=>item.specId===spec.id&&item.name===name.trim())
   if(saved)onSave(saved.id)
  }
 }
 return <Modal title={`Nueva importación · ${spec.name}`} onClose={onClose}>
  <form onSubmit={event=>{event.preventDefault();void save()}}>
   <div className="form-grid">
    <Field label="Nombre de la importación"><input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></Field>
    {spec.id==='precios'&&<>
     <Field label="Sucursal"><select required value={branchId} onChange={e=>{setBranchId(e.target.value);setListId('')}}>
      <option value="">Elegí una sucursal…</option>
      {branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
     </select></Field>
     <Field label="Lista de precios"><select required value={listId} onChange={e=>setListId(e.target.value)}>
      <option value="">Elegí una lista…</option>
      {lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
      <option value="new">+ Crear nueva lista</option>
     </select></Field>
     {listId==='new'&&<Field label="Nombre de la nueva lista"><input required maxLength={100} value={listName} onChange={e=>setListName(e.target.value)}/></Field>}
    </>}
   </div>
   <div className="form-footer"><button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
    <button type="submit" className="button" disabled={busy||!name.trim()||listId==='new'&&!listName.trim()}>Guardar importación</button>
   </div>
  </form>
 </Modal>
}

function DownloadErrors({errors,spec}:{errors:ImportError[];spec?:ImportSpec}){
 const {notify}=useStore()
 async function download(){
  try{await exportXlsx('Errores de importación',importErrorRows(errors,spec))}
  catch{notify('Error: no se pudo descargar el informe de errores.')}
 }
 return <button className="button secondary" disabled={!errors.length} onClick={download}><Download size={16}/>Descargar errores</button>
}

type Upload=ReturnType<typeof prepareImport>&{filename:string;preview:ImportPreview}

export default function ImportsPage({type='',history=false}:{type?:string;history?:boolean}) {
 const {data,session,transact,busy}=useStore()
 const [selected,setSelected]=useState(type||'clientes'),[profileId,setProfileId]=useState(''),[creating,setCreating]=useState(false)
 const [upload,setUpload]=useState<Upload|null>(null),[reading,setReading]=useState(false),[importComplete,setImportComplete]=useState(false)
 const accessible=importSpecs.filter(item=>canAccess(session,`/importaciones/${item.id}`))
 const base=accessible.find(s=>s.id===selected)??accessible[0]
 const profiles=(data.importProfiles??[]).filter(item=>item.specId===base?.id)
 const profile=profiles.find(item=>item.id===profileId)
 const spec=base&&importSpecForProfile(base,profile)
 const priceList=profile?.priceListId?data.masters.priceLists.find(list=>list.id===profile.priceListId):undefined
 const templateFile=spec&&importTemplateFile(spec)
 const preview=upload?.preview
 const locked=busy||reading||Boolean(spec?.admin&&session?.role!=='Administrador General')
 function changeProfile(id:string){
  setProfileId(id);setUpload(null);setImportComplete(false);setCreating(false)
 }
 async function read(file:File|undefined) {
  if(!file||!spec)return
  setReading(true)
  setImportComplete(false)
  setUpload(null)
  try {
   const batch=prepareImport(spec,await readXlsx(file,{collectCellErrors:true}))
   const result=batch.errors.length?{errors:batch.errors,total:0,validRows:[]}:
    processImport(data,base,batch.records,session!.role,false,batch.markedFields,profile?.id,batch.source)
   setUpload({...batch,filename:file.name,preview:result})
  } catch(error) {
   const errors=error instanceof XlsxError?error.issues:[{row:0,field:'Archivo',message:error instanceof Error?error.message:'No se pudo leer el archivo.'}]
   setUpload({filename:file.name,records:[],source:{sheet:'',headers:[]},markedFields:[],errors,preview:{total:0,validRows:[],errors}})
  } finally {
   setReading(false)
  }
 }
 async function commit() {
  if(!spec||!upload||!preview?.validRows.length||importComplete||locked)return
  const {filename,records,source,markedFields}=upload
  if(await transact(`/importaciones/${spec.id}`,'Importar archivo',filename,{type:'import.run',specId:spec.id,profileId:profile?.id,rows:records,filename,source,markedFields})){
   setImportComplete(true)
  }
 }
 if(!history&&!spec)return <Page title="Importaciones XLSX"><Hint>Tu perfil no tiene permiso para importar ningún tipo de archivo.</Hint></Page>
 const runs=data.imports.slice().reverse().map(r=>({...r,date:dateLabel(r.at),errorsCount:r.errors.length}))
 const canViewHistory=canAccess(session,'/importaciones/historial')
 return <Page actions={<>
  <Link className="button secondary" to="/importaciones">Volver a Importaciones</Link>
  {history&&canAccess(session,'/importaciones/gestionar')&&<Link className="button secondary" to="/importaciones/gestionar">Gestionar importaciones</Link>}
  {!history&&canViewHistory&&<Link className="button secondary" to="/importaciones/historial">Historial</Link>}
 </>} title={history?'Historial de importaciones':'Importaciones XLSX'} subtitle="Revisá los datos antes de confirmar. Solo se incorporan las filas válidas.">
  {!history&&<>
   <Panel title="1. Elegir tipo y descargar modelo" actions={<button className="button" disabled={locked} onClick={()=>setCreating(true)}><Plus size={16}/>Nueva importación</button>}>
    <div className="form-grid">
     <Field label="Tipo de importación"><select value={spec.id} disabled={busy||reading} onChange={e=>{setSelected(e.target.value);changeProfile('')}}>
      {accessible.map(s=><option key={s.id} value={s.id}>{s.name}{s.admin?' · Admin':''}</option>)}
     </select></Field>
     <Field label="Importación guardada"><select value={profile?.id??''} disabled={locked} onChange={e=>changeProfile(e.target.value)}>
      <option value="">{spec.id==='precios'?'Usar la lista indicada en cada fila':'Sin nombre'}</option>
      {profiles.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
     </select></Field>
     <div className="actions">{templateFile
      ?<a className="button secondary" href={`${import.meta.env.BASE_URL}modelos-importacion/${encodeURIComponent(templateFile)}`} download={templateFile}><Download size={16}/>Descargar modelo XLSX</a>
      :<button className="button secondary" onClick={()=>exportXlsx(`Modelo SICA ${spec.name}`,[],importTemplateHeaders(spec))}><Download size={16}/>Descargar modelo XLSX</button>}
     </div>
     {priceList&&<p className="muted">Los precios se aplicarán a <strong>{priceList.name}</strong> en {data.masters.branches.find(b=>b.id===priceList.branchId)?.name}.</p>}
     <div style={{gridColumn:'1 / -1'}}>
      <p className="muted">Columnas obligatorias · {spec.required.map(column=>importColumnLabel(spec,column)).join(' · ')}</p>
      {spec.optional.length>0&&<p className="muted">Columnas opcionales · {spec.optional.map(column=>importColumnLabel(spec,column)).join(' · ')}</p>}
     </div>
    </div>
   </Panel>
   {creating&&<NewImport spec={spec} onClose={()=>setCreating(false)} onSave={changeProfile}/>}
   <Hint>Se lee la primera hoja. Ingresá los importes en ARS sin separador de miles y las fechas en formato dd/mm/aaaa. Indicá la sucursal, el depósito y la lista por nombre o ID. En pedidos y compras, repetí la referencia para agrupar varias líneas. Si una falla, se rechaza el comprobante completo.</Hint>
   {spec.id==='proveedores'&&<Hint>Si falta la condición de IVA o el CUIT, el proveedor se registra como Consumidor Final. El CUIT puede quedar vacío.</Hint>}
   {spec.id==='productos'&&<Hint>Si dejás IVA vacío, se aplica la alícuota por defecto de la empresa. Para conservar ceros iniciales en SKU o códigos de barras, cargalos como texto.</Hint>}
   {spec.id==='variantes'&&<Hint>Indicá un SKU Madre existente y los códigos completos de Hijo y Nieto. Si dejás Nieto vacío, la descripción y el código de barras corresponden al Hijo.</Hint>}
   {spec.id==='combos'&&<Hint>Separá los componentes con comas, por ejemplo REM-M-NEG:2, PANT-42-AZ:1. Deben existir y no repetirse. El precio es neto en ARS, antes de IVA y descuento del cliente. Usá punto para cantidades decimales.</Hint>}
   <Panel title="2. Subir y validar">
    <Field label="Archivo .xlsx (hasta 10 MB y 5000 filas)"><input type="file" accept=".xlsx" disabled={locked} onChange={e=>{void read(e.target.files?.[0]);e.target.value=''}}/></Field>
    {reading&&<p>Analizando archivo…</p>}
    {upload&&<p className="muted">{upload.filename}</p>}
   </Panel>
   {upload&&preview&&(upload.errors.length?
    <Panel title="Revisá el archivo antes de continuar"><Hint>{upload.errors[0].message}</Hint><DownloadErrors errors={upload.errors} spec={spec}/></Panel>
    :<>
     <div className="metrics-grid">
      <Metric label="Filas totales" value={preview.total}/><Metric label="Filas válidas" value={preview.validRows.length}/>
      <Metric label="Filas rechazadas" value={preview.total-preview.validRows.length}/><Metric label="Errores detectados" value={preview.errors.length}/>
     </div>
     <Panel title="3. Revisar y confirmar">
      <div className="actions">
       <button className="button" disabled={locked||!preview.validRows.length||importComplete} onClick={commit}><CheckCircle2 size={16}/>{importComplete?'Importación guardada':`Importar ${preview.validRows.length} filas válidas`}</button>
       {preview.errors.length>0&&<DownloadErrors errors={preview.errors} spec={spec}/>}
      </div>
     </Panel>
     <DataTable title="Vista previa" rows={upload.records.slice(0,100).map(r=>({...r,estado:preview.validRows.includes(Number(r.__row))?'Válida':'Rechazada'}))}
      columns={[{key:'__row',label:'Fila'},...spec.required.slice(0,5).map(h=>({key:h,label:importColumnLabel(spec,h)})),{key:'estado',label:'Estado'}]}/>
    </>)}
  </>}
  {canViewHistory&&<Panel title="Historial"><DataTable title="Importaciones" rows={runs} columns={[
   {key:'date',label:'Fecha'},{key:'profileName',label:'Importación'},{key:'name',label:'Archivo'},{key:'type',label:'Tipo'},{key:'priceListName',label:'Lista'},
   {key:'total',label:'Total'},{key:'ok',label:'Importadas'},{key:'errorsCount',label:'Errores'},{key:'user',label:'Responsable'},
   {key:'actions',label:'Descarga',render:r=>Number(r.errorsCount)>0?<DownloadErrors errors={r.errors as ImportError[]} spec={importSpecs.find(item=>item.name===r.type)}/>:null},
  ]}/></Panel>}
 </Page>
}
