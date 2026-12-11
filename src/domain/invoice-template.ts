export const invoiceModels = {
 'clasico': 'Clásico',
 'moderno': 'Moderno',
 'compacto': 'Compacto',
} as const

export const invoiceColors = {
 'azul-noche': {label:'Azul noche', hex:'#0f172a'},
 'azul': {label:'Azul', hex:'#1d4ed8'},
 'verde': {label:'Verde', hex:'#166534'},
 'bordo': {label:'Bordó', hex:'#9f1239'},
 'violeta': {label:'Violeta', hex:'#6b21a8'},
 'naranja': {label:'Naranja', hex:'#9a3412'},
 'gris': {label:'Gris', hex:'#475569'},
 'blanco': {label:'Blanco', hex:'#ffffff'},
} as const

export interface InvoiceTemplate {
 model: keyof typeof invoiceModels
 color: keyof typeof invoiceColors
}

export const defaultInvoiceTemplate: Readonly<InvoiceTemplate> = {model:'clasico',color:'azul-noche'}

export function validateInvoiceTemplate(value: unknown): asserts value is InvoiceTemplate {
 if (!value || typeof value !== 'object' || !('model' in value) || !('color' in value) ||
  typeof value.model !== 'string' || !Object.hasOwn(invoiceModels,value.model) ||
  typeof value.color !== 'string' || !Object.hasOwn(invoiceColors,value.color)) {
  throw new Error('Seleccioná un modelo y un color de factura válidos.')
 }
}

export function invoiceTemplateTheme(template: InvoiceTemplate = defaultInvoiceTemplate) {
 validateInvoiceTemplate(template)
 const fill = invoiceColors[template.color].hex
 const white = template.color === 'blanco'
 const accent = white ? '#334155' : fill
 const tint = [1,3,5].map(index=>{
  const channel=parseInt(accent.slice(index,index+2),16)
  return Math.round(255+(channel-255)*0.075).toString(16).padStart(2,'0')
 })
 return {model:template.model,fill,accent,onFill:white?accent:'#ffffff',tint:`#${tint.join('')}`}
}
