import { Navigate, Outlet, useLocation, Link } from 'react-router-dom'
import { useStore } from '@/state/context'
import { permissionGroups } from '@/permission-options'
import { canAccess } from '@/domain/permissions'
export default function ProtectedRoute() {
 const {session,ready,localOnboardingPending,logout}=useStore(),location=useLocation()
 if(!ready)return <div className="access-denied" role="status">Conectando con SICA…</div>
 if(!session)return <Navigate to="/login" replace state={{from:`${location.pathname}${location.search}${location.hash}`}}/>
 if(localOnboardingPending){
  return location.pathname==='/onboarding'?<Outlet/>:<Navigate to="/onboarding" replace/>
 }
 if(!canAccess(session,location.pathname)){
  const home=permissionGroups.flatMap(group=>group.options).find(([,path])=>canAccess(session,path))?.[1]
  if(location.pathname==='/'&&home)return <Navigate to={home} replace/>
  return <div className="access-denied">
   <h1>Acceso restringido</h1><p>Tu perfil no tiene permiso para esta sección.</p>
   {home?<Link className="button" to={home}>Volver a una sección habilitada</Link>:<button className="button" onClick={()=>void logout()}>Cerrar sesión</button>}
  </div>
 }
 return <Outlet/>
}
