import {useState} from 'react'
import type {FormEvent} from 'react'
import {Link,Navigate,useNavigate} from 'react-router-dom'
import {Field} from '@/components/gestion/UI'
import SicaLogo from '@/components/shared/SicaLogo'
import {newUserPasswordMin} from '@/domain/auth'
import {ivaConditions} from '@/domain/constants'
import type {LocalCompanyRegistration} from '@/domain/local-company'
import {useStore} from '@/state/context'

const empty:LocalCompanyRegistration={
 name:'',iva:'',cuit:'',address:'',phone:'',email:'',transport:'',seller:'',commission:'',administrator:'',username:'',password:'',
}

export default function RegisterCompanyPage() {
 const {mode,session,busy,registerCompany}=useStore()
 const navigate=useNavigate()
 const [form,setForm]=useState(empty),[error,setError]=useState('')
 if(mode!=='local')return <Navigate to="/login" replace/>
 if(session)return <Navigate to="/onboarding" replace/>
 function change(key:keyof LocalCompanyRegistration,value:string){setForm(previous=>({...previous,[key]:value}))}
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  setError('')
  try{
   await registerCompany(form)
   navigate('/onboarding',{replace:true})
  }catch(error){setError(error instanceof Error?error.message:'No se pudo registrar la empresa.')}
 }
 return <div className="login-page company-registration">
  <header className="login-header">
   <SicaLogo background="light" className="login-logo"/>
   <h2>Registrar una empresa de prueba</h2>
   <p>La empresa y sus datos se guardan en este navegador.</p>
  </header>
  <form className="login-form" onSubmit={submit}>
   {error&&<p className="auth-alert-error" role="alert">{error}</p>}
   <fieldset>
    <legend>Datos de la empresa</legend>
    <div className="form-grid">
     <Field label="Nombre de la empresa o razón social *"><input required maxLength={160} value={form.name} onChange={event=>change('name',event.target.value)}/></Field>
     <Field label="Condición frente al IVA *"><select required value={form.iva} onChange={event=>change('iva',event.target.value)}>
      <option value="">Seleccioná una condición</option>
      {ivaConditions.map(iva=><option key={iva}>{iva}</option>)}
     </select></Field>
     <Field label={form.iva==='Consumidor Final'?'CUIT (opcional)':'CUIT *'}><input inputMode="numeric" required={form.iva!=='Consumidor Final'} maxLength={16} value={form.cuit} onChange={event=>change('cuit',event.target.value)}/></Field>
     <Field label="Domicilio"><input autoComplete="street-address" maxLength={200} value={form.address} onChange={event=>change('address',event.target.value)}/></Field>
     <Field label="Teléfono"><input type="tel" autoComplete="tel" maxLength={40} value={form.phone} onChange={event=>change('phone',event.target.value)}/></Field>
     <Field label="Email"><input type="email" autoComplete="email" maxLength={254} value={form.email} onChange={event=>change('email',event.target.value)}/></Field>
     <Field label="Transporte"><input maxLength={120} value={form.transport} onChange={event=>change('transport',event.target.value)}/></Field>
     <Field label="Vendedor"><input maxLength={120} value={form.seller} onChange={event=>change('seller',event.target.value)}/></Field>
     <Field label="Porcentaje de comisión"><input type="number" min={0} max={100} step="0.01" value={form.commission} onChange={event=>change('commission',event.target.value)}/></Field>
    </div>
   </fieldset>
   <fieldset>
    <legend>Acceso del administrador</legend>
    <div className="form-grid">
     <Field label="Nombre del administrador *"><input required maxLength={120} value={form.administrator} onChange={event=>change('administrator',event.target.value)}/></Field>
     <Field label="Usuario *"><input required autoComplete="username" maxLength={100} value={form.username} onChange={event=>change('username',event.target.value)}/></Field>
     <Field label="Contraseña *" hint={`Al menos ${newUserPasswordMin} caracteres.`}><input type="password" required autoComplete="new-password" minLength={newUserPasswordMin} maxLength={1024} value={form.password} onChange={event=>change('password',event.target.value)}/></Field>
    </div>
   </fieldset>
   <button className="btn-auth-submit" disabled={busy}>{busy?'Creando empresa…':'Crear empresa y comenzar'}</button>
   <Link className="button secondary" to="/login">Volver al ingreso</Link>
  </form>
 </div>
}
