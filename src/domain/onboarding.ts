import {taxRates} from './constants'
import type {Settings,State} from './types'

// Keep the existing field and step names so local companies and their backups can resume.
export interface LocalRegistration {
 phone:string; email:string; transport:string; seller:string; commission:number|null;
 step:'industry'|'vat'|'users';
}

export type LocalSetupChange =
 | {step:'industry'; industry:string}
 | {step:'vat'; defaultVat:string}
 | {step:'users'}

export function singleLine(value:unknown,limit:number):value is string {
 return typeof value==='string'&&value.length<=limit&&!Array.from(value).some(c=>c<' '||c==='\u007f')
}

export function validateCompanySetup(settings:Settings) {
 const registration=settings.localRegistration
 if(registration===undefined)return
 if(!registration||typeof registration!=='object'||Array.isArray(registration)||
    Object.keys(registration).some(key=>!['phone','email','transport','seller','commission','step'].includes(key))||
    !singleLine(registration.phone,40)||!singleLine(registration.email,254)||
    !singleLine(registration.transport,120)||!singleLine(registration.seller,120)||
    (registration.commission!==null&&(!Number.isFinite(registration.commission)||registration.commission<0||registration.commission>100))||
    !['industry','vat','users'].includes(registration.step)||typeof settings.onboarding!=='boolean'||
    (settings.onboarding&&registration.step!=='users')||
    (!settings.onboarding&&registration.step!=='industry'&&(!singleLine(settings.industry,120)||!settings.industry.trim()))||
    !taxRates.includes(settings.defaultVat))throw new Error('La configuración inicial de la empresa es inválida.')
}

export function advanceLocalSetup(state:State,change:LocalSetupChange) {
 const settings=state.settings, registration=settings.localRegistration
 if(!registration||settings.onboarding||!change||typeof change!=='object'||Array.isArray(change)||registration.step!==change.step)
  throw new Error('La configuración inicial cambió. Volvé a abrir el asistente.')
 const expected=change.step==='industry'?['step','industry']:change.step==='vat'?['step','defaultVat']:['step']
 if(Object.keys(change).some(field=>!expected.includes(field)))throw new Error('Campos de configuración inicial inválidos.')
 if(change.step==='industry'){
  if(!singleLine(change.industry,120)||!change.industry.trim())throw new Error('Elegí un rubro o ingresá una actividad de hasta 120 caracteres.')
  settings.industry=change.industry.trim()
  registration.step='vat'
  return 'Tipo de empresa: '+settings.industry
 }
 if(change.step==='vat'){
  if(!taxRates.includes(change.defaultVat))throw new Error('Elegí una alícuota de IVA válida.')
  settings.defaultVat=change.defaultVat
  registration.step='users'
  return 'IVA por defecto: '+settings.defaultVat
 }
 if(change.step!=='users')throw new Error('Paso de configuración inicial inválido.')
 settings.onboarding=true
 return 'Configuración inicial finalizada'
}
