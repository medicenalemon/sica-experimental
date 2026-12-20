import {useState} from 'react'
import type {FormEvent} from 'react'
import {Navigate,useNavigate} from 'react-router-dom'
import {Factory,Store,ShoppingBag,Boxes,BriefcaseBusiness,Shirt,Ellipsis} from 'lucide-react'
import {Field,Page,Panel} from '@/components/gestion/UI'
import {PermissionFields} from '@/components/gestion/PermissionFields'
import {roles,taxRates,uid} from '@/domain/constants'
import {newUserPasswordMin} from '@/domain/auth'
import type {Role} from '@/domain/types'
import type {LocalSetupChange} from '@/domain/local-company'
import {encodeSelectedPermissions} from '@/domain/permissions'
import {useStore} from '@/state/context'
import SettingsPage from './SettingsPage'

const activities=[
 ['Comercio minorista',Store],['Comercio mayorista',Boxes],['Industria',Factory],
 ['Servicios',BriefcaseBusiness],['Comercio electrónico',ShoppingBag],['Textil e indumentaria',Shirt],['Otro',Ellipsis],
] as const
const steps=[['industry','Tipo de empresa'],['vat','IVA por defecto'],['users','Usuarios']] as const
const vatLabel=(vat:string)=>vat==='Exento'?'IVA Exento':vat==='No gravado'?'No gravado':`IVA ${vat.replace('.',',')} %`

export default function OnboardingPage() {
 const {data,onboardingPending,companyId}=useStore()
 if(data.settings.localRegistration){
  if(!onboardingPending)return <Navigate to="/" replace/>
  return <CompanySetup key={companyId+':'+data.settings.localRegistration.step}/>
 }
 return <SettingsPage onboarding/>
}

function CompanySetup() {
 const {data,session,busy,transact,logout}=useStore()
 const navigate=useNavigate(),registration=data.settings.localRegistration!
 const [industry,setIndustry]=useState(''),[other,setOther]=useState(''),[vat,setVat]=useState(data.settings.defaultVat)
 const current=steps.findIndex(([step])=>step===registration.step)
 function saveSetup(change:LocalSetupChange){
  return transact('/onboarding','Configuración inicial',change.step,{type:'onboarding.advance',change})
 }
 async function exit(){if(await logout())navigate('/login',{replace:true})}
 return <Page title="Configuración inicial" subtitle={data.settings.name} actions={<button className="button secondary" disabled={busy} onClick={()=>void exit()}>Cerrar sesión</button>}>
  {session?.role!=='Administrador General'?<p>El Administrador General debe completar la configuración inicial de esta empresa.</p>:<>
   <ol className="onboarding-progress" aria-label="Pasos de la configuración inicial">
    {steps.map(([id,label],index)=><li key={id} aria-current={index===current?'step':undefined}><span>{index+1}</span>{label}</li>)}
   </ol>
   {registration.step==='industry'&&<form onSubmit={event=>{event.preventDefault();void saveSetup({step:'industry',industry:industry==='Otro'?other:industry})}}>
    <Panel title="Seleccioná el tipo de empresa">
     <div className="onboarding-activities">
      {activities.map(([name,Icon])=><button key={name} type="button" disabled={busy} aria-pressed={industry===name} className="onboarding-activity" onClick={()=>setIndustry(name)}>
       <Icon size={30} aria-hidden="true"/><span>{name}</span>
      </button>)}
     </div>
     {industry==='Otro'&&<Field label="Actividad de la empresa *"><input required maxLength={120} value={other} onChange={event=>setOther(event.target.value)}/></Field>}
     <div className="form-footer"><button className="button" disabled={busy||!industry||industry==='Otro'&&!other.trim()}>Continuar</button></div>
    </Panel>
   </form>}
   {registration.step==='vat'&&<form onSubmit={event=>{event.preventDefault();void saveSetup({step:'vat',defaultVat:vat})}}>
    <Panel title="Seleccioná el IVA por defecto">
     <div className="onboarding-vat">
      {taxRates.map(rate=><label key={rate} className="checkbox-container"><input type="radio" disabled={busy} name="iva" value={rate} checked={vat===rate} onChange={()=>setVat(rate)}/>{vatLabel(rate)}</label>)}
     </div>
     <div className="form-footer"><button className="button" disabled={busy}>Continuar</button></div>
    </Panel>
   </form>}
   {registration.step==='users'&&<SetupUsers onFinish={()=>void saveSetup({step:'users'})}/>}
  </>}
 </Page>
}

const userDefaults={name:'',username:'',role:'Administración' as Role,password:'',rewardsEnabled:false,permissions:encodeSelectedPermissions([])}

function SetupUsers({onFinish}:{onFinish:()=>void}) {
 const {transact,busy,data}=useStore()
 const [form,setForm]=useState(userDefaults),[saved,setSaved]=useState(''),[editing,setEditing]=useState(data.masters.users.length===1)
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  const {password,...values}=form
  const ok=await transact('/administracion/usuarios','Guardar usuario',form.name,{type:'users.save',item:{...values,id:uid(),active:true},password})
  if(ok){
   setSaved(form.name.trim())
   setForm(userDefaults)
   setEditing(false)
  }
 }
 return <Panel title="Usuarios de la empresa">
  {!editing&&<p role="status">{saved?`Se agregó el usuario ${saved}.`:'Los usuarios que cargaste quedaron guardados.'}</p>}
  {editing&&<form id="onboarding-user" onSubmit={save}>
   <div className="form-grid">
    <Field label="Nombre *"><input required maxLength={120} value={form.name} onChange={event=>setForm({...form,name:event.target.value})}/></Field>
    <Field label="Usuario *"><input required autoComplete="username" maxLength={100} value={form.username} onChange={event=>setForm({...form,username:event.target.value})}/></Field>
    <Field label="Perfil *"><select value={form.role} onChange={event=>setForm({...form,role:event.target.value as Role})}>{roles.map(role=><option key={role}>{role}</option>)}</select></Field>
    <Field label="Contraseña *"><input required type="password" autoComplete="new-password" minLength={newUserPasswordMin} maxLength={1024} value={form.password} onChange={event=>setForm({...form,password:event.target.value})}/></Field>
   </div>
   <label className="checkbox-container"><input type="checkbox" checked={form.rewardsEnabled} onChange={event=>setForm({...form,rewardsEnabled:event.target.checked})}/>Utiliza sistema de recompensas</label>
   {form.role==='Personalizado'&&<PermissionFields value={form.permissions} onChange={permissions=>setForm({...form,permissions})}/>}
  </form>}
  <div className="form-footer">
   {editing?<button type="submit" form="onboarding-user" className="button" disabled={busy}>Guardar usuario</button>:<button type="button" className="button secondary" disabled={busy} onClick={()=>setEditing(true)}>Otro</button>}
   <button type="button" className={editing?'button secondary':'button'} disabled={busy||editing&&Object.entries(form).some(([key,value])=>value!==userDefaults[key as keyof typeof userDefaults])} onClick={onFinish}>Finalizar</button>
  </div>
 </Panel>
}
