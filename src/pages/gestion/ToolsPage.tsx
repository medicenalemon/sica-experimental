import { useState } from 'react'
import { Page, Panel, Field, Metric } from '@/components/gestion/UI'
import { money } from '@/domain/constants'
import StandardCalculator from '@/components/gestion/StandardCalculator'
export default function ToolsPage() {
 const [vatAmount,setVatAmount]=useState(''),[vat,setVat]=useState(21)
 const [amount,setAmount]=useState(''),[percentage,setPercentage]=useState('')
 const a=Number(vatAmount)
 const base=Number(amount), variation=base*(Number(percentage)/100)
 const resultAmount=(value:number)=>amount!==''&&percentage!==''&&Number.isFinite(value)?money(Math.round(value*100)):'—'
 return <Page title="Calculadora" subtitle="Verificá operaciones, porcentajes e IVA.">
  <div className="calculator-workspace">
  <StandardCalculator/>
  <div>
  <div id="calculadora-porcentajes"><Panel title="Cálculo de porcentajes">
   <div className="form-grid">
    <Field label="Importe base (ARS)"><input type="number" step="any" value={amount} onChange={e=>setAmount(e.target.value)}/></Field>
    <Field label="Porcentaje (%)"><input type="number" step="any" value={percentage} onChange={e=>setPercentage(e.target.value)}/></Field>
   </div>
   <div className="metrics-grid">
    <Metric label="Importe del porcentaje" value={resultAmount(variation)}/>
    <Metric label="Total con aumento" value={resultAmount(base+variation)}/>
    <Metric label="Total con descuento" value={resultAmount(base-variation)}/>
   </div>
  </Panel></div>
  <div id="calculadora-iva"><Panel title="Cálculo de IVA">
   <div className="form-grid">
    <Field label="Importe para IVA (ARS)"><input type="number" step="any" value={vatAmount} onChange={e=>setVatAmount(e.target.value)}/></Field>
    <Field label="Alícuota"><select value={vat} onChange={e=>setVat(Number(e.target.value))}>{[0,2.5,5,10.5,21,27].map(v=><option key={v} value={v}>{v}%</option>)}</select></Field>
   </div>
   <div className="metrics-grid">
    <Metric label="IVA sobre neto" value={money(Math.round(a*vat))}/>
    <Metric label="Total con IVA" value={money(Math.round(a*100*(1+vat/100)))}/>
    <Metric label="Neto desde bruto" value={money(Math.round(a*100/(1+vat/100)))}/>
   </div>
  </Panel></div>
  </div>
  </div>
 </Page>
}
