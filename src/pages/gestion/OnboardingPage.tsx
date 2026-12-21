import {useEffect,useRef,useState} from 'react'
import type {CSSProperties,FormEvent,ReactNode} from 'react'
import {Navigate,useNavigate} from 'react-router-dom'
import {ArrowRight,Building2,Check,ChevronDown,LogOut,UserPlus} from 'lucide-react'
import {Field,Modal} from '@/components/gestion/UI'
import {PermissionFields} from '@/components/gestion/PermissionFields'
import {roles,taxRates,uid} from '@/domain/constants'
import {newUserPasswordMin} from '@/domain/auth'
import type {Role} from '@/domain/types'
import type {LocalSetupChange} from '@/domain/local-company'
import {encodeSelectedPermissions} from '@/domain/permissions'
import {useStore} from '@/state/context'
import SettingsPage from './SettingsPage'
import {chartEmblem,peopleEmblem,industries,mainRates,profiles} from './OnboardingArt'
import type {WheelItem} from './OnboardingArt'
import './onboarding.css'

const steps=[['industry','Tipo de empresa'],['vat','IVA por defecto'],['users','Usuarios']] as const
type Step=LocalSetupChange['step']
const extraIndustries=['Comercio minorista','Comercio mayorista','Industria','Servicios','Comercio electrónico','Textil e indumentaria','Otro']
const extraRates=taxRates.filter(rate=>!mainRates.some(item=>item.value===rate))
const vatLabel=(vat:string)=>vat==='Exento'?'IVA Exento':vat==='No gravado'?'No gravado':`IVA ${vat.replace('.',',')}%`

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
 const navigate=useNavigate(),step=data.settings.localRegistration!.step
 const screen=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  window.scrollTo({top:0,behavior:'instant'})
  screen.current?.focus({preventScroll:true})
 },[])
 function saveSetup(change:LocalSetupChange){
  return transact('/onboarding','Configuración inicial',change.step,{type:'onboarding.advance',change})
 }
 async function exit(){if(await logout())navigate('/login',{replace:true})}
 return <div className={`setup-screen setup-${step}`} ref={screen} tabIndex={-1}>
  <div className="setup-content">
   {session?.role!=='Administrador General'?<p>El Administrador General debe completar la configuración inicial de esta empresa.</p>
    :step==='users'?<SetupUsers onFinish={()=>void saveSetup({step:'users'})}/>
    :<SetupChoice step={step} onContinue={value=>void saveSetup(step==='industry'?{step,industry:value}:{step,defaultVat:value})}/>}
  </div>
  <footer className="setup-footer">
   <span><Building2 size={15} aria-hidden="true"/>{data.settings.name}</span>
   <button type="button" disabled={busy} onClick={()=>void exit()}><LogOut size={15} aria-hidden="true"/>Cerrar sesión</button>
  </footer>
 </div>
}

function Progress({step}:{step:Step}){
 return <ol className="setup-progress" aria-label="Pasos de la configuración inicial">
  {steps.map(([id,label],index)=><li key={id} aria-current={id===step?'step':undefined}>
   <span className="setup-hidden">{index+1} de {steps.length} · {label}</span>
  </li>)}
 </ol>
}

// The sides of the industry ellipse leave extra room for multi-line captions.
// Angles are measured clockwise from the top. Narrow layouts use a taller ellipse.
const angles={
 industry:[0,27,54,90,124,151,180,209,236,270,306,333],
 vat:[0,90,180,270],
 users:[0,72,144,216,288],
}
const narrowIndustryAngles=[0,29,61,93,119,151,180,209,241,270,299,331]
const narrowIndustryDots=[15,38,84,109,135,165,195,222,251,282,316,345]
const dotAngles={
 industry:[14,40,80,114,138,165,195,222,246,281,320,346],
 vat:[45,135,225,315],
 users:[36,108,180,252,324],
}
const dotTones={
 industry:['blue','green','orange','violet','indigo','teal','pink','violet','red','red','rose','rose'],
 vat:['blue','orange','orange','blue'],
 users:['blue','orange','orange','pink','blue'],
}
function position(degrees:number,compact=degrees):CSSProperties {
 const offset=(angle:number)=>50+50*Math.sin(angle*Math.PI/180)+'%'
 return {
  '--x':offset(degrees),'--y':offset(degrees-90),
  '--small-x':offset(compact),'--small-y':offset(compact-90),
 } as CSSProperties
}

function Wheel<T extends WheelItem>({step,items,selected,choose}:{
 step:Step;items:readonly T[];selected?:string;choose:(item:T)=>void
}) {
 const {busy}=useStore()
 return <div className="setup-diagram">
  <div className="setup-ring" role={step==='vat'?'radiogroup':'group'} aria-labelledby="setup-heading">
   {step==='users'?peopleEmblem:chartEmblem}
   {items.map(({label},i)=><span key={label} className="setup-dot" data-tone={dotTones[step][i]}
    aria-hidden="true" style={position(dotAngles[step][i],step==='industry'?narrowIndustryDots[i]:undefined)}/>)}
   {items.map((item,index)=>{
    const {label,tone,icon}=item,checked=selected===label
    const content=<>
     <span className="setup-medallion" aria-hidden="true">{icon}
      {checked&&<span className="setup-check"><Check strokeWidth={3}/></span>}
     </span>
     <span className="setup-label">{label}</span>
    </>
    const angle=angles[step][index]
    const props={className:'setup-node','data-tone':tone,'data-selected':checked,style:position(angle,step==='industry'?narrowIndustryAngles[index]:angle),'data-place':index}
    return step==='vat'?<label key={label} {...props}>
     <input name="iva" type="radio" checked={checked} value={label} disabled={busy} onChange={()=>choose(item)}/>
     {content}
    </label>:<button key={label} {...props} type="button" aria-pressed={step==='industry'?checked:undefined}
      aria-haspopup={step==='users'?'dialog':undefined} disabled={busy} onClick={()=>choose(item)}>{content}</button>
   })}
  </div>
 </div>
}

function SetupChoice({step,onContinue}:{step:'industry'|'vat';onContinue:(value:string)=>void}){
 const {busy,data}=useStore(),isVat=step==='vat'
 const [value,setValue]=useState(isVat?data.settings.defaultVat:'')
 const [more,setMore]=useState(false)
 const selected=isVat?mainRates.find(rate=>rate.value===value)?.label:industries.find(item=>item.label===value)?.label
 const alternative=value&&!selected?(isVat?vatLabel(value):value):''
 return <>
  <h1 id="setup-heading" className={isVat?'setup-heading':'setup-hidden'}>
   {isVat?<>¿Cuál es el IVA por defecto<br/> de tu industria?</>:'Seleccioná el tipo de empresa'}
  </h1>
  {isVat?<Wheel step={step} items={mainRates} selected={selected} choose={item=>setValue(item.value)}/>
   :<Wheel step={step} items={industries} selected={selected} choose={item=>setValue(item.label)}/>}
  <Progress step={step}/>
  <div className="setup-actions">
   <button type="button" className="setup-secondary" aria-haspopup="dialog" disabled={busy} onClick={()=>setMore(true)}>
    {alternative&&<Check size={16} aria-hidden="true"/>}<span>{alternative||(isVat?'Otras opciones de IVA':'Otros rubros')}</span><ChevronDown size={16} aria-hidden="true"/>
   </button>
   <Next disabled={busy||!value} onClick={()=>onContinue(value)}>Continuar</Next>
  </div>
  {more&&<OtherChoices isVat={isVat} initial={alternative?value:''} onClose={()=>setMore(false)}
   onSelect={next=>{setValue(next);setMore(false)}}/>}
 </>
}

function Next({disabled,onClick,children}:{disabled:boolean;onClick:()=>void;children:ReactNode}){
 return <button type="button" className="setup-primary" disabled={disabled} onClick={onClick}>
  {children}<ArrowRight size={17} aria-hidden="true"/>
 </button>
}

function OtherChoices({isVat,initial,onClose,onSelect}:{
 isVat:boolean;initial:string;onClose:()=>void;onSelect:(choice:string)=>void
}){
 const options=isVat?extraRates:extraIndustries
 const custom=initial&&!options.includes(initial)
 const [choice,setChoice]=useState(custom?'Otro':initial),[other,setOther]=useState(custom?initial:'')
 const answer=choice==='Otro'?other.trim():choice
 return <Modal title={isVat?'Otras opciones de IVA':'Otros rubros'} onClose={onClose}>
  <form onSubmit={event=>{event.preventDefault();if(answer)onSelect(answer)}}>
   <div className="setup-options">
    {options.map(item=><label key={item}>
     <input type="radio" name="alternative" value={item} checked={choice===item} onChange={()=>setChoice(item)}/>
     {isVat?vatLabel(item):item}
    </label>)}
   </div>
   {choice==='Otro'&&<Field label="Actividad de la empresa *"><input maxLength={120} required value={other} onChange={e=>setOther(e.target.value)}/></Field>}
   <div className="setup-actions">
    <button type="button" className="setup-secondary" onClick={onClose}>Cancelar</button>
    <button className="setup-primary" disabled={!answer}>Seleccionar</button>
   </div>
  </form>
 </Modal>
}

function SetupUsers({onFinish}:{onFinish:()=>void}) {
 const {busy,data}=useStore()
 const [editing,setEditing]=useState<Role|null>(null)
 const [saved,setSaved]=useState(data.masters.users.length>1?'Los usuarios que cargaste quedaron guardados.':'')
 return <>
  <h1 className="setup-heading" id="setup-heading">Usuarios</h1>
  <Wheel step="users" items={profiles} choose={profile=>setEditing(profile.label)}/>
  <Progress step="users"/>
  {saved&&<p role="status" className="setup-confirmation"><Check size={16} aria-hidden="true"/>{saved}</p>}
  <div className="setup-actions">
   {saved&&<button type="button" className="setup-secondary" onClick={()=>setEditing('Administración')}><UserPlus size={16} aria-hidden="true"/>Otro</button>}
   <Next disabled={busy} onClick={onFinish}>Finalizar</Next>
  </div>
  {editing&&<NewUser role={editing} onClose={()=>setEditing(null)}
   onSaved={name=>{setEditing(null);setSaved(`Se agregó el usuario ${name}.`)}}/>}
 </>
}

function NewUser({role,onClose,onSaved}:{role:Role;onClose:()=>void;onSaved:(name:string)=>void}){
 const {transact,busy}=useStore()
 const [form,setForm]=useState({name:'',username:'',role,password:'',rewardsEnabled:false,permissions:encodeSelectedPermissions([])})
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  const {password,...values}=form
  const ok=await transact('/administracion/usuarios','Guardar usuario',form.name,{type:'users.save',item:{...values,id:uid(),active:true},password})
  if(ok)onSaved(form.name.trim())
 }
 return <Modal title="Nuevo usuario" onClose={()=>{if(!busy)onClose()}}>
  <form onSubmit={save}>
   <div className="form-grid">
    <Field label="Nombre *"><input required maxLength={120} value={form.name} onChange={event=>setForm({...form,name:event.target.value})}/></Field>
    <Field label="Usuario *"><input required autoComplete="username" maxLength={100} value={form.username} onChange={event=>setForm({...form,username:event.target.value})}/></Field>
    <Field label="Perfil *"><select value={form.role} onChange={event=>setForm({...form,role:event.target.value as Role})}>{roles.map(option=><option key={option}>{option}</option>)}</select></Field>
    <Field label="Contraseña *"><input required type="password" autoComplete="new-password" minLength={newUserPasswordMin} maxLength={1024} value={form.password} onChange={event=>setForm({...form,password:event.target.value})}/></Field>
   </div>
   <label className="checkbox-container"><input type="checkbox" checked={form.rewardsEnabled} onChange={event=>setForm({...form,rewardsEnabled:event.target.checked})}/>Utiliza sistema de recompensas</label>
   {form.role==='Personalizado'&&<PermissionFields value={form.permissions} onChange={permissions=>setForm({...form,permissions})}/>}
   <div className="setup-actions">
    <button type="button" className="setup-secondary" disabled={busy} onClick={onClose}>Cancelar</button>
    <button className="setup-primary" disabled={busy}>{busy?'Guardando…':'Guardar usuario'}</button>
   </div>
  </form>
 </Modal>
}
