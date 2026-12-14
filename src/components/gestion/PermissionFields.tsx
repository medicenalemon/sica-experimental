import {encodeSelectedPermissions,isAdministratorPath} from '@/domain/permissions'
import {permissionGroups,selectedPermissionPaths} from '@/permission-options'

export function PermissionFields({value,onChange}:{value:string;onChange:(value:string)=>void}) {
 const selected=new Set(selectedPermissionPaths(value))
 function toggle(options:string[],checked:boolean){
  const next=new Set(selected)
  for(const path of options){if(checked)next.add(path);else next.delete(path)}
  onChange(encodeSelectedPermissions(next))
 }
 return <fieldset className="permission-fields">
  <legend>Permisos del perfil personalizado</legend>
  <div className="permission-groups">
   {permissionGroups.map(({label,options})=>{
    const available=options.map(([,path])=>path).filter(path=>!isAdministratorPath(path))
    return <div key={label} className="permission-group">
     {options.length>1&&<GroupOption label={label} checked={available.filter(path=>selected.has(path)).length} total={available.length} onChange={checked=>toggle(available,checked)}/>}
     {options.map(([name,path])=><label className="checkbox-container" key={path}>
      <input type="checkbox" checked={selected.has(path)&&!isAdministratorPath(path)} disabled={isAdministratorPath(path)} onChange={event=>toggle([path],event.target.checked)}/>
      <span>{name}{isAdministratorPath(path)&&<small> · Administrador General</small>}</span>
     </label>)}
    </div>
   })}
  </div>
 </fieldset>
}

function GroupOption({label,checked,total,onChange}:{label:string;checked:number;total:number;onChange:(checked:boolean)=>void}) {
 return <label className="checkbox-container permission-group-title">
  <input type="checkbox" ref={element=>{if(element)element.indeterminate=checked>0&&checked<total}} disabled={!total} checked={total>0&&checked===total} onChange={event=>onChange(event.target.checked)}/>
  <span>Todo el segmento {label}</span>
 </label>
}
