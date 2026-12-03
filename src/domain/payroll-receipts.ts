import { today, uid } from './constants'
import { validCuit } from './engine'
import { parseCashAmount } from './treasury-model'
import type { Settings, State } from './types'

export const payrollReceiptPath = '/contabilidad/recibos-de-sueldo'
export const payrollDraftLabel = 'BORRADOR - SIN FIRMA NI CONSTANCIA DE PAGO'
export const payrollGroups = {
 sindical:'Sindical', seguridad:'Seguridad social', obraSocial:'Obra social', inssjp:'INSSJP',
 art:'ART', camaras:'Cámaras o entidades empresariales', otros:'Otros rubros',
} as const
export type PayrollGroup = keyof typeof payrollGroups
export type PayrollSection = 'earnings' | 'deductions' | 'contributions'

export interface PayrollLine {
 id:string; concept:string; detail:string; base:string; rate:string;
 remunerative:boolean; group:PayrollGroup;
}
export interface PayrollTemplateInput {
 modelName:string;
 employer:{name:string;cuit:string;address:string};
 holder:{name:string;cuil:string;employeeNumber?:string;category:string;joined:string;seniority:string;email:string;phone:string};
 earnings:PayrollLine[]; deductions:PayrollLine[]; contributions:PayrollLine[];
}
export interface PayrollTemplate extends PayrollTemplateInput { id:string; version:number }
export interface PayrollPeriod {
 month:string; paymentDate:string; paymentPlace:string; depositPeriod:string; depositDate:string; depositPlace:string;
}

export function payrollLine(concept='',group:PayrollGroup='otros'):PayrollLine {
 return {id:uid(),concept,detail:'',base:'',rate:'',remunerative:true,group}
}

export function newPayrollTemplate(settings:Settings):PayrollTemplateInput {
 return {
  modelName:'',
  employer:{name:settings.name,cuit:settings.cuit,address:settings.address},
  holder:{name:'',cuil:'',employeeNumber:'',category:'',joined:'',seniority:'',email:'',phone:''},
  earnings:[payrollLine('Sueldo básico')],
  deductions:['Jubilación','Obra social','INSSJP'].map(concept=>payrollLine(concept)),
  contributions:Object.entries(payrollGroups).map(([group,label])=>payrollLine(label,group as PayrollGroup)),
 }
}

export function newPayrollPeriod():PayrollPeriod {
 return {month:today().slice(0,7),paymentDate:'',paymentPlace:'',depositPeriod:'',depositDate:'',depositPlace:''}
}

function field(value:unknown,label:string,limit=120,required=false) {
 if(typeof value!=='string'||value.length>limit||value.split('').some(char=>char.charCodeAt(0)<32)||required&&!value.trim())throw new Error(`Revisá el campo «${label}».`)
 return value.trim().normalize('NFC')
}

function taxId(value:unknown,label:string) {
 const id=field(value,label,20)
 if(id&&!validCuit(id))throw new Error(`Ingresá un ${label} válido.`)
 return id
}

function dateField(value:unknown,label:string) {
 const date=field(value,label,10)
 if(date){
  const parsed=new Date(`${date}T00:00:00Z`)
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)throw new Error(`Ingresá una fecha válida para «${label}».`)
 }
 return date
}

function monthField(value:unknown,label:string,required=false) {
 const month=field(value,label,7,required)
 if(month&&!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month))throw new Error(`Ingresá un mes válido para «${label}».`)
 return month
}

function normalizeLines(rows:PayrollLine[]) {
 if(!Array.isArray(rows)||rows.length>60)throw new Error('Ingresá hasta 60 conceptos por sección.')
 const ids=new Set<string>()
 return rows.map(row=>{
  if(!row||typeof row!=='object'||typeof row.remunerative!=='boolean'||!Object.hasOwn(payrollGroups,row.group))throw new Error('Revisá el tipo de concepto del recibo.')
  const id=field(row.id,'Identificador de concepto',60,true)
  if(ids.has(id))throw new Error('Hay conceptos con identificadores repetidos.')
  ids.add(id)
  return {id,concept:field(row.concept,'Concepto',100,true),detail:field(row.detail,'Detalle',200),base:field(row.base,'Base o importe',24),rate:field(row.rate,'Porcentaje',12),remunerative:row.remunerative,group:row.group}
 })
}

function normalizeTemplate(input:PayrollTemplateInput):PayrollTemplateInput {
 if(!input?.employer||!input?.holder)throw new Error('Completá los datos del empleador y del titular.')
 const {employer,holder}=input
 return {
  modelName:field(input.modelName,'Nombre del modelo',80),
  employer:{name:field(employer.name,'Razón social',120,true),cuit:taxId(employer.cuit,'CUIT'),address:field(employer.address,'Domicilio',180)},
  holder:{name:field(holder.name,'Nombre y apellido',120,true),cuil:taxId(holder.cuil,'CUIL'),employeeNumber:field(holder.employeeNumber??'','Legajo',32),category:field(holder.category,'Categoría',120),joined:dateField(holder.joined,'Fecha de ingreso'),seniority:field(holder.seniority,'Antigüedad',50),email:field(holder.email,'Email',254),phone:field(holder.phone,'WhatsApp',32)},
  earnings:normalizeLines(input.earnings),deductions:normalizeLines(input.deductions),contributions:normalizeLines(input.contributions),
 }
}

function safeTotal(amounts:number[]) {
 const total=amounts.reduce((acc,amount)=>acc+amount,0)
 if(!Number.isSafeInteger(total))throw new Error('Los totales exceden el importe admitido.')
 return total
}

function rateUnits(rate:string,concept:string) {
 const match=/^(\d{1,3})(?:[.,](\d{1,4}))?$/.exec(rate)
 const units=match?Number(match[1])*10000+Number((match[2]??'').padEnd(4,'0')):Infinity
 if(units>1000000)throw new Error(`«${concept}» requiere un porcentaje entre 0 y 100, con hasta cuatro decimales.`)
 return units
}

function pricedLines(lines:PayrollLine[],automaticBase?:number) {
 return lines.map(line=>{
  let base=automaticBase??null
  if(line.base.trim()){
   try{base=parseCashAmount(line.base.trim().replace(',','.'))}
   catch{throw new Error(`«${line.concept}» requiere un importe no negativo con hasta dos decimales.`)}
  }
  const rate=line.rate.trim()?rateUnits(line.rate.trim(),line.concept):null
  const amount=rate===null?(line.base.trim()?base:null):base===null?null:Number((BigInt(base)*BigInt(rate)+500000n)/1000000n)
  return {...line,calculationBase:rate===null?null:base,amount}
 })
}

const smallNumbers=['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez','once','doce','trece','catorce','quince','dieciséis','diecisiete','dieciocho','diecinueve','veinte','veintiuno','veintidós','veintitrés','veinticuatro','veinticinco','veintiséis','veintisiete','veintiocho','veintinueve']
const tens=['','','','treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa']
const hundreds=['','ciento','doscientos','trescientos','cuatrocientos','quinientos','seiscientos','setecientos','ochocientos','novecientos']

function integerWords(value:number):string {
 if(value<30)return smallNumbers[value].replace(/veintiuno$/,'veintiún').replace(/uno$/,'un')
 if(value<100)return tens[Math.floor(value/10)]+(value%10?` y ${integerWords(value%10)}`:'')
 if(value===100)return 'cien'
 if(value<1000)return hundreds[Math.floor(value/100)]+(value%100?` ${integerWords(value%100)}`:'')
 const [scale,singular,plural]=value>=1e12?[1e12,'un billón','billones'] as const:value>=1e6?[1e6,'un millón','millones'] as const:[1e3,'mil','mil'] as const
 const leading=Math.floor(value/scale),rest=value%scale
 return (leading===1?singular:`${integerWords(leading)} ${plural}`)+(rest?` ${integerWords(rest)}`:'')
}

export function payrollAmountInWords(amount:number) {
 const pesos=Math.floor(amount/100),centavos=amount%100
 const units=pesos===1?'peso':pesos>=1e6&&pesos%1e6===0?'de pesos':'pesos'
 return `${integerWords(pesos)} ${units}${centavos?` con ${integerWords(centavos)} ${centavos===1?'centavo':'centavos'}`:''}`
}

export function calculatePayroll(input:PayrollTemplateInput) {
 const earnings=pricedLines(input.earnings)
 const sum=(lines:ReturnType<typeof pricedLines>)=>safeTotal(lines.map(line=>line.amount??0))
 const remunerative=sum(earnings.filter(line=>line.remunerative)),nonRemunerative=sum(earnings.filter(line=>!line.remunerative))
 const gross=safeTotal([remunerative,nonRemunerative])
 const deductions=pricedLines(input.deductions,remunerative),contributions=pricedLines(input.contributions,remunerative)
 const deducted=sum(deductions),contributed=sum(contributions)
 const groupTotals=Object.fromEntries(Object.keys(payrollGroups).map(group=>[group,sum(contributions.filter(line=>line.group===group))])) as Record<PayrollGroup,number>
 return {earnings,deductions,contributions,remunerative,nonRemunerative,gross,deducted,contributed,groupTotals,net:gross-deducted,laborCost:safeTotal([gross,contributed])}
}

export function payrollReceipt(input:PayrollTemplateInput,period:PayrollPeriod) {
 const model=normalizeTemplate(input),totals=calculatePayroll(model)
 if(!totals.earnings.some(line=>line.amount!==null))throw new Error('Cargá al menos un haber para preparar el recibo.')
 if(totals.earnings.some(line=>line.rate&&line.amount===null))throw new Error('Completá la base de los haberes definidos por porcentaje.')
 if(totals.net<0)throw new Error('Las deducciones superan el bruto. Revisá los importes antes de preparar el recibo.')
 return {model,totals,netWords:payrollAmountInWords(totals.net),period:{
  month:monthField(period.month,'Período liquidado',true),paymentDate:dateField(period.paymentDate,'Fecha prevista de pago'),
  paymentPlace:field(period.paymentPlace,'Lugar de pago'),depositPeriod:monthField(period.depositPeriod,'Período del depósito previsional'),
  depositDate:dateField(period.depositDate,'Fecha del depósito previsional'),depositPlace:field(period.depositPlace,'Entidad o lugar del depósito'),
 }}
}

export type PayrollReceipt = ReturnType<typeof payrollReceipt>
export type PayrollCalculatedLine = ReturnType<typeof pricedLines>[number]

export function savePayrollTemplate(state:State,input:PayrollTemplateInput,edit?:{id:string;version:number}) {
 const model=normalizeTemplate(input)
 calculatePayroll(model)
 const templates=state.payrollReceiptTemplates??[]
 const index=edit===undefined?-1:templates.findIndex(template=>template.id===edit?.id)
 const current=templates[index]
 if(edit!==undefined&&(!current||current.version!==edit?.version))throw new Error('El modelo cambió. Volvé a cargarlo antes de editarlo.')
 const record={...model,id:current?.id??uid(),version:(current?.version??0)+1}
 state.payrollReceiptTemplates=index===-1?[...templates,record]:templates.map((template,i)=>i===index?record:template)
 return record
}

export function validatePayrollTemplates(templates:unknown) {
 if(templates===undefined)return
 if(!Array.isArray(templates))throw new Error('Los modelos de recibos de sueldo deben ser una lista.')
 const ids=new Set<string>()
 for(const template of templates){
  if(!template||typeof template.id!=='string'||!template.id||ids.has(template.id)||!Number.isSafeInteger(template.version)||template.version<1)throw new Error('Hay un modelo de recibo de sueldo inválido.')
  ids.add(template.id)
  calculatePayroll(normalizeTemplate(template))
 }
}
