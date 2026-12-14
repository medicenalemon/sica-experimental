import {navigation} from '@/navigation'
import {importSpecs} from '@/domain/imports'
import {canAccess,encodeSelectedPermissions,hasSelectedPermissions,isAdministratorPath} from '@/domain/permissions'

export const extraPermissionOptions:Record<string,string[][]>={
 '/proveedores':[['Cuenta corriente de proveedores','/proveedores/cuenta-corriente']],
 '/importaciones':[
  ['Gestionar importaciones','/importaciones/gestionar'],
  ['Historial de importaciones','/importaciones/historial'],
  ...importSpecs.map(spec=>[spec.name,`/importaciones/${spec.id}`]),
 ],
}
export const permissionGroups=navigation.map(({label,path,items})=>{
 const children=[...items,...(extraPermissionOptions[path]??[])]
 const options=children.some(([,item])=>item===path)?children:[[children.length?`Inicio de ${label}`:label,path],...children]
 return {label,options}
})

export function selectedPermissionPaths(value:string) {
 const permissions=value.split(',').map(path=>path.trim()).filter(Boolean)
 const legacy={userId:'preview',name:'',role:'Personalizado' as const,permissions}
 const paths=permissionGroups.flatMap(group=>group.options.map(([,path])=>path))
 return [...new Set(paths.filter(path=>!isAdministratorPath(path)&&
  (hasSelectedPermissions(permissions)?permissions.includes(path):canAccess(legacy,path))))]
}

export function normalizeSelectedPermissions(value:string) {
 return encodeSelectedPermissions(selectedPermissionPaths(value))
}
