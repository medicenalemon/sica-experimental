import { useCallback, useState } from 'react'
import type { FormEvent } from 'react'
import { Eye, Mail, MessageCircle, Plus, Save, Trash2 } from 'lucide-react'
import { Field, Metric, Modal, Page, Panel } from '@/components/gestion/UI'
import { PdfDownload, PdfPreview } from '@/components/gestion/PdfPreview'
import { usePdfFile } from '@/components/gestion/usePdfFile'
import { money } from '@/domain/constants'
import { contactDraftLinks } from '@/domain/contact-drafts'
import { downloadBlob } from '@/domain/files'
import { calculatePayroll, newPayrollPeriod, newPayrollTemplate, payrollGroups, payrollLine, payrollReceipt, payrollReceiptPath } from '@/domain/payroll-receipts'
import type { PayrollCalculatedLine, PayrollGroup, PayrollLine, PayrollReceipt, PayrollSection, PayrollTemplateInput } from '@/domain/payroll-receipts'
import { useStore } from '@/state/context'

const holderFields = [
 ['name','Nombre y apellido','text'], ['cuil','CUIL','text'], ['employeeNumber','Legajo','text'], ['category','Categoría o tarea','text'],
 ['joined','Fecha de ingreso','date'], ['seniority','Antigüedad reconocida','text'],
 ['email','Email del titular','email'], ['phone','WhatsApp del titular','tel'],
] as const
const periodFields = [
 ['month','Período liquidado','month'], ['paymentDate','Fecha prevista de pago','date'], ['paymentPlace','Lugar de pago','text'],
 ['depositPeriod','Período del depósito previsional','month'], ['depositDate','Fecha del depósito previsional','date'],
 ['depositPlace','Entidad o lugar del depósito','text'],
] as const
const sectionLabels:Record<PayrollSection,string> = {earnings:'Haberes',deductions:'Aportes y deducciones',contributions:'Contribuciones patronales'}
const sectionOrder = ['contributions','earnings','deductions'] as const

export default function PayrollReceiptsPage() {
 const {data,busy,transact,currentData}=useStore()
 const [model,setModel]=useState<PayrollTemplateInput>(()=>newPayrollTemplate(data.settings))
 const [period,setPeriod]=useState(newPayrollPeriod)
 const [editing,setEditing]=useState<{id:string;version:number}>()
 const [preview,setPreview]=useState<PayrollReceipt|null>(null)
 const [previewError,setPreviewError]=useState('')
 const templates=data.payrollReceiptTemplates??[]
 const sorted=[...templates].sort((a,b)=>a.holder.name.localeCompare(b.holder.name,'es-AR')||a.modelName.localeCompare(b.modelName,'es-AR'))
 let totals:ReturnType<typeof calculatePayroll>|undefined,calculationError=''
 try{totals=calculatePayroll(model)}catch(error){calculationError=(error as Error).message}

 function openModel(id:string) {
  const saved=templates.find(template=>template.id===id)
  setModel(saved??newPayrollTemplate(data.settings))
  setEditing(saved?{id:saved.id,version:saved.version}:undefined)
  setPeriod(newPayrollPeriod())
  setPreviewError('')
 }

 async function save(asNew=false) {
  setPreviewError('')
  const edit=asNew?undefined:editing
  if(!await transact(payrollReceiptPath,'Guardar modelo de recibo de sueldo','',{type:'payroll.template.save',template:model,edit}))return
  const next=currentData().payrollReceiptTemplates
  const saved=edit?next?.find(template=>template.id===edit.id):next?.at(-1)
  if(saved){setEditing({id:saved.id,version:saved.version});setModel(saved)}
 }

 function openPreview(event:FormEvent<HTMLFormElement>) {
  event.preventDefault();setPreviewError('')
  try{setPreview(payrollReceipt(model,period))}
  catch(error){setPreviewError((error as Error).message)}
 }

 return <Page title="Recibos de sueldo" subtitle="Prepará un borrador de haberes y guardá un modelo reutilizable por titular.">
  <form onSubmit={openPreview}>
   <Panel title="Modelos guardados">
    <div className="form-grid">
     <Field label="Modelo por titular"><select value={editing?.id??''} disabled={busy} onChange={event=>openModel(event.target.value)}>
      <option value="">Nuevo modelo</option>
      {sorted.map(template=><option key={template.id} value={template.id}>{template.holder.name}{template.modelName?` · ${template.modelName}`:''}{template.holder.cuil?` · ${template.holder.cuil}`:''}</option>)}
     </select></Field>
     <Field label="Nombre del modelo (opcional)"><input value={model.modelName} maxLength={80} onChange={event=>setModel({...model,modelName:event.target.value})}/></Field>
    </div>
   </Panel>
   <Panel title="1. Empleador, titular y período">
    <div className="form-grid three">
     {([['name','Razón social'],['cuit','CUIT del empleador'],['address','Domicilio del empleador']] as const).map(([key,label])=><Field key={key} label={label}>
      <input required={key==='name'} value={model.employer[key]} maxLength={key==='address'?180:key==='cuit'?20:120} onChange={event=>setModel({...model,employer:{...model.employer,[key]:event.target.value}})}/>
     </Field>)}
     {holderFields.map(([key,label,type])=><Field key={key} label={label} hint={key==='phone'?'Ingresá el número con código de país.':undefined}>
      <input type={type} required={key==='name'} value={model.holder[key]??''} maxLength={key==='employeeNumber'?32:undefined} onChange={event=>setModel({...model,holder:{...model.holder,[key]:event.target.value}})}/>
     </Field>)}
     {periodFields.map(([key,label,type])=><Field key={key} label={label}>
      <input type={type} required={key==='month'} value={period[key]} onChange={event=>setPeriod({...period,[key]:event.target.value})}/>
     </Field>)}
    </div>
   </Panel>
   <p className="payroll-calc-hint muted">Sin porcentaje, la base ingresada se usa como importe fijo. Para aportes y contribuciones con porcentaje, una base vacía toma el bruto remunerativo; podés indicar otra base.</p>
   {sectionOrder.map(section=><PayrollLines key={section} section={section} rows={model[section]} calculated={totals?.[section]} onChange={rows=>setModel(current=>({...current,[section]:rows}))}/>)}
   <Panel title="4. Resumen del borrador">
    <div className="metrics-grid four">
     <Metric label="Bruto" value={totals?money(totals.gross):'—'}/><Metric label="Deducciones" value={totals?money(totals.deducted):'—'}/>
     <Metric label="Neto a cobrar" value={totals?money(totals.net):'—'}/><Metric label="Costo laboral" value={totals?money(totals.laborCost):'—'}/>
    </div>
    {(previewError||calculationError)&&<p className="form-error" role="alert">{previewError||calculationError}</p>}
    <div className="form-footer">
     {editing&&<button className="button secondary" type="button" disabled={busy||!!calculationError} onClick={()=>void save(true)}>Guardar como nuevo</button>}
     <button className="button secondary" type="button" disabled={busy||!!calculationError} onClick={()=>void save()}><Save size={16}/>Guardar modelo</button>
     <button className="button" disabled={busy||!!calculationError}><Eye size={16}/>Vista previa</button>
    </div>
   </Panel>
  </form>
  {preview&&<PayrollPreview receipt={preview} onClose={()=>setPreview(null)}/>}
 </Page>
}

function PayrollLines({section,rows,calculated,onChange}:{section:PayrollSection;rows:PayrollLine[];calculated?:PayrollCalculatedLine[];onChange:(rows:PayrollLine[])=>void}) {
 function change(id:string,patch:Partial<PayrollLine>){onChange(rows.map(row=>row.id===id?{...row,...patch}:row))}
 const title=section==='contributions'?`2. ${sectionLabels[section]}`:section==='earnings'?`3. ${sectionLabels[section]}`:sectionLabels[section]
 return <Panel title={title} actions={<button type="button" className="button secondary small" disabled={rows.length>=60} onClick={()=>onChange([...rows,payrollLine()])}><Plus size={14}/>Agregar concepto</button>}>
  {rows.length===0&&<p className="muted">Sin conceptos cargados.</p>}
  <div className="payroll-lines">{rows.map((row,index)=><fieldset key={row.id} className="payroll-line" aria-label={`${sectionLabels[section]} · Concepto ${index+1}`}>
   <Field label="Concepto"><input required maxLength={100} value={row.concept} onChange={event=>change(row.id,{concept:event.target.value})}/></Field>
   <Field label="Detalle o unidad"><input maxLength={200} value={row.detail} onChange={event=>change(row.id,{detail:event.target.value})}/></Field>
   <Field label="Base o importe (ARS)"><input inputMode="decimal" maxLength={24} value={row.base} onChange={event=>change(row.id,{base:event.target.value})}/></Field>
   <Field label="Porcentaje"><input inputMode="decimal" maxLength={12} value={row.rate} onChange={event=>change(row.id,{rate:event.target.value})}/></Field>
   <div className="payroll-line-result"><span>Importe</span><output>{calculated?.[index].amount==null?'—':money(calculated[index].amount)}</output></div>
   <button type="button" className="button secondary small payroll-remove" aria-label={`Quitar concepto ${row.concept||index+1}`} onClick={()=>onChange(rows.filter(line=>line.id!==row.id))}><Trash2 size={15}/></button>
   {section==='earnings'&&<label className="payroll-line-option"><input type="checkbox" checked={row.remunerative} onChange={event=>change(row.id,{remunerative:event.target.checked})}/> Remunerativo</label>}
   {section==='contributions'&&<div className="payroll-line-option"><Field label="Rubro"><select value={row.group} onChange={event=>change(row.id,{group:event.target.value as PayrollGroup})}>
    {Object.entries(payrollGroups).map(([key,label])=><option key={key} value={key}>{label}</option>)}
   </select></Field></div>}
  </fieldset>)}</div>
 </Panel>
}

function PayrollPreview({receipt,onClose}:{receipt:PayrollReceipt;onClose:()=>void}) {
 const load=useCallback(async()=>{
  const {payrollPdfFile}=await import('@/domain/payroll-pdf')
  return payrollPdfFile(receipt)
 },[receipt])
 const result=usePdfFile(load),pdf=result?.file
 const {email,whatsapp}=contactDraftLinks(receipt.model.holder,'Borrador de recibo de sueldo','Hola. Adjunto el borrador de tu recibo de sueldo para revisión.')
 function download(){if(pdf)downloadBlob(pdf.name,pdf.blob)}

 return <Modal title="Vista previa del recibo de sueldo" onClose={onClose}>
  <PdfPreview file={pdf} error={result?.error} label="Recibo de haberes"/>
  {(email||whatsapp)&&<p className="muted">Email y WhatsApp descargan el PDF y abren un borrador para adjuntarlo y confirmar el envío.</p>}
  <div className="form-footer pdf-preview-actions">
   <button type="button" className="button secondary" onClick={onClose}>Cerrar</button>
   <PdfDownload file={pdf}/>
   {pdf&&email?<a className="button secondary" href={email} onClick={download}><Mail size={16}/>Email</a>:<button type="button" className="button secondary" disabled><Mail size={16}/>Email</button>}
   {pdf&&whatsapp?<a className="button secondary" href={whatsapp} target="_blank" rel="noreferrer" onClick={download}><MessageCircle size={16}/>WhatsApp</a>:<button type="button" className="button secondary" disabled><MessageCircle size={16}/>WhatsApp</button>}
  </div>
 </Modal>
}
