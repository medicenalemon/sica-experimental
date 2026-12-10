import {useEffect,useState} from 'react'
import {useStore} from '@/state/context'
import type {StatementDeliveryStatus} from '@/domain/statement-delivery'

export function useStatementDelivery(enabled=true) {
 const {companyId,statementDeliveryStatus}=useStore()
 const [status,setStatus]=useState<StatementDeliveryStatus|null>(null)
 useEffect(()=>{
  let active=true
  if(enabled)void statementDeliveryStatus().then(result=>{if(active)setStatus(result)}).catch(()=>{if(active)setStatus({email:false,whatsapp:false})})
  return ()=>{active=false}
 },[companyId,enabled,statementDeliveryStatus])
 return enabled?status:null
}
