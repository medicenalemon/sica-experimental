import { useCallback, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { DollarSign } from 'lucide-react'
import { PdfPreview } from '@/components/gestion/PdfPreview'
import { usePdfFile } from '@/components/gestion/usePdfFile'
import { Modal, Panel } from '@/components/gestion/UI'
import { defaultInvoiceTemplate, invoiceColors, invoiceModels } from '@/domain/invoice-template'
import type { InvoiceTemplate } from '@/domain/invoice-template'
import { useStore } from '@/state/context'

const modelOptions=Object.keys(invoiceModels) as InvoiceTemplate['model'][]
const colorOptions=Object.keys(invoiceColors) as InvoiceTemplate['color'][]

export default function InvoiceTemplateSettings() {
 const {data,busy,transact}=useStore()
 const [draft,setDraft]=useState<InvoiceTemplate|null>(null)
 const current=data.settings.invoiceTemplate??defaultInvoiceTemplate

 async function save(event:FormEvent<HTMLFormElement>) {
  event.preventDefault()
  if(draft&&await transact('/configuracion','Guardar diseño de factura',invoiceModels[draft.model],{type:'settings.invoice-template',template:draft}))setDraft(null)
 }

 return <>
  <Panel title="Diseño de factura">
   <div className="integration-row">
    <p>Actual: {invoiceModels[current.model]} · {invoiceColors[current.color].label}</p>
    <button className="button secondary" type="button" disabled={busy} onClick={()=>setDraft({...current})}>
     <DollarSign size={17} aria-hidden="true" /> Selecciona tu tipo de factura
    </button>
   </div>
  </Panel>
  {draft&&<Modal title="Selecciona tu tipo de factura" onClose={()=>{if(!busy)setDraft(null)}}>
   <form onSubmit={save}>
    <div className="invoice-template-selector">
     <div className="invoice-template-fields">
      <fieldset><legend>Modelo</legend><div className="invoice-model-options">
       {modelOptions.map(model=><label key={model}>
        <input type="radio" name="invoice-model" value={model} checked={draft.model===model} disabled={busy} onChange={()=>setDraft({...draft,model})}/>
        <span>{invoiceModels[model]}</span>
       </label>)}
      </div></fieldset>
      <fieldset><legend>Color</legend><div className="invoice-color-options">
       {colorOptions.map(color=><label key={color}>
        <input type="radio" name="invoice-color" value={color} checked={draft.color===color} disabled={busy} onChange={()=>setDraft({...draft,color})}/>
        <span style={{ '--invoice-swatch':invoiceColors[color].hex } as CSSProperties}>{invoiceColors[color].label}</span>
       </label>)}
      </div></fieldset>
     </div>
     <InvoiceExample template={draft} />
    </div>
    <div className="form-footer">
     <button type="button" className="button secondary" disabled={busy} onClick={()=>setDraft(null)}>Cancelar</button>
     <button className="button" disabled={busy}>Guardar diseño</button>
    </div>
   </form>
  </Modal>}
 </>
}

function InvoiceExample({template:{model,color}}:{template:InvoiceTemplate}) {
 const load=useCallback(async()=>{
  const {invoiceExamplePdfFile}=await import('@/domain/fiscal-pdf')
  return invoiceExamplePdfFile({model,color})
 },[model,color])
 const result=usePdfFile(load)
 return <PdfPreview file={result?.file} error={result?.error} label="Vista previa del diseño de factura"/>
}
