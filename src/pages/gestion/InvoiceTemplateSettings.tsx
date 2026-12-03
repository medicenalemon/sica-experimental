import { useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { DollarSign, QrCode } from 'lucide-react'
import { Modal, Panel } from '@/components/gestion/UI'
import { defaultInvoiceTemplate, invoiceColors, invoiceModels, invoiceTemplateTheme } from '@/domain/invoice-template'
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

function InvoiceExample({template}:{template:InvoiceTemplate}) {
 const {model,accent,tint}=invoiceTemplateTheme(template)
 return <figure className="invoice-preview" data-model={model} style={{ '--invoice-accent':accent,'--invoice-tint':tint } as CSSProperties}>
  <figcaption>Vista previa · Sin validez fiscal</figcaption>
  <div className="invoice-preview-body">
   <header className="invoice-preview-heading"><strong>Factura</strong><b>B</b><small>Cód. 006<br/>Nº 00001-00000001</small></header>
   <div className="invoice-preview-party"><strong>Emisor</strong><p>Comercio de ejemplo</p><p>Responsable Inscripto</p></div>
   <div className="invoice-preview-party"><strong>Receptor</strong><p>Cliente de ejemplo · A consumidor final</p></div>
   <table><thead><tr><th>Descripción</th><th>Cant.</th><th>Importe</th></tr></thead>
    <tbody><tr><td>Artículo de ejemplo</td><td>2</td><td>$ 24.200,00</td></tr></tbody>
   </table>
   <p className="invoice-preview-total">Total $ 24.200,00</p>
   <small>IVA contenido $ 4.200,00</small>
   <footer><QrCode size={29} aria-hidden="true"/><small>CAE y QR de ejemplo</small></footer>
  </div>
 </figure>
}
