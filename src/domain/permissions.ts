import type { Role, Session } from './types'

const selectedPermissionsMarker='seleccion'
const administratorPaths=new Set(['/administracion/usuarios','/administracion/sesiones','/administracion/parametros','/configuracion','/onboarding','/stock/ajustes','/importaciones/stock','/importaciones/precios','/importaciones/listas-precios'])
const alternatePaths:Record<string,string>={
 '/herramientas/agenda':'/administracion/agenda',
 '/herramientas/ruleta-tareas':'/administracion/ruleta-tareas',
 '/productos/ecommerce':'/integraciones',
 '/produccion/cuentas-corrientes-masivas':'/reportes/cuentas-corrientes-masivas',
}
const documentForm=/^\/(clientes|proveedores)\/(ventas|compras|notas|cobros|pagos|pedidos|ordenes|remitos)\/(factura|credito|debito|nuevo)$/

export const isAdministratorPath=(path:string)=>administratorPaths.has(path)
export const hasSelectedPermissions=(permissions:string[])=>permissions.includes(selectedPermissionsMarker)
export const encodeSelectedPermissions=(paths:Iterable<string>)=>[selectedPermissionsMarker,...paths].join(',')

export function canAccess(session: Session | null, path: string): boolean {
  if (!session) return false
  if (session.role === 'Personalizado' && hasSelectedPermissions(session.permissions)) {
   const route=alternatePaths[path]??path.replace(documentForm,'/$1/$2')
   return !isAdministratorPath(route) && session.permissions.includes(route)
  }
  if (['/administracion/agenda', '/administracion/ruleta-tareas', '/administracion/recompensas'].includes(path)) return true
  if (path === '/produccion/tareas' && session.role === 'Administración') return true
  if (path === '/integraciones') return canAccess(session, '/productos/ecommerce') || session.permissions.includes(path)
  if (path === '/produccion/cuentas-corrientes-masivas') return canAccess(session, '/reportes/cuentas-corrientes-masivas')
  if (path === '/repositorio-inteligente') return ['/clientes','/clientes/alta','/proveedores','/proveedores/alta','/finanzas/bancos/extractos','/finanzas/entidades','/contabilidad/plan','/administracion/listas-precios'].some(item=>canAccess(session,item))
  if (path === '/' || ['/acerca-de','/herramientas'].some(p => path.startsWith(p))) return true
  if (session.role === 'Administrador General') return true
  if (path === '/stock/ajustes' || path.startsWith('/administracion') || path === '/configuracion' || path === '/onboarding') return false
  if (session.role === 'Administración') return ['/clientes', '/proveedores', '/finanzas', '/productos', '/stock', '/importaciones', '/reportes', '/contabilidad'].some(p => path.startsWith(p))
  if (session.role === 'Depósito') return ['/clientes/pedidos', '/clientes/remitos', '/proveedores/remitos', '/productos', '/stock/inventario', '/stock/depositos', '/stock/movimientos', '/stock/traslados','/stock/devoluciones'].some(p => path.startsWith(p))
  if (session.role === 'Producción') return ['/produccion', '/productos', '/proveedores/ordenes', '/stock/inventario', '/stock/movimientos'].some(p => path.startsWith(p))
  if (path.startsWith('/importaciones/') && path!=='/importaciones/historial' && session.permissions.includes('/importaciones/gestionar')) return true
  return session.permissions.some(p => path === p || path.startsWith(`${p}/`))
}
export function requireAdmin(role: Role) { if (role !== 'Administrador General') throw new Error('Esta operación requiere un Administrador General.') }
