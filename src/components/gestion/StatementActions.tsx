import { Download, Mail, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { downloadAccountStatement, statementContacts } from '@/domain/account-statements'
import type { Party } from '@/domain/types'
import { useStore } from '@/state/context'
import type {StatementChannel,StatementDeliveryInput,StatementDeliveryStatus} from '@/domain/statement-delivery'

export default function StatementActions({party,branch='all',source,delivery}:{party:Party;branch?:string;source?:StatementDeliveryInput['source'];delivery?:StatementDeliveryStatus|null}) {
 const { data, notify, sendStatement } = useStore()
 const [sending,setSending]=useState<StatementChannel|null>(null)
 const { email, whatsapp } = statementContacts(party,data.settings.name)
 async function send(channel:StatementChannel){
  if(!source)return
  setSending(channel)
  try {
   const result=await sendStatement({requestId:crypto.randomUUID(),partyId:party.id,branch,channel,source})
   notify(result.status==='accepted'?'El proveedor aceptó el envío del estado de cuenta.':`Error: ${result.message??'No se pudo enviar el estado de cuenta.'}`)
  }catch(error){notify(`Error: ${error instanceof Error?error.message:'No se pudo confirmar el envío.'}`)}
  finally{setSending(null)}
 }
 return <div className="actions">
  <button type="button" className="button secondary small" onClick={()=>void downloadAccountStatement(data,party,branch).catch(()=>notify('Error: no se pudo descargar el estado de cuenta.'))}><Download size={15}/>XLSX</button>
  {email&&(source&&delivery?.email?<button type="button" className="button secondary small" disabled={Boolean(sending)} onClick={()=>void send('email')}><Mail size={15}/>{sending==='email'?'Enviando…':'Enviar por Email'}</button>:<a className="button secondary small" href={email}><Mail size={15}/>Abrir Email</a>)}
  {whatsapp&&(source&&delivery?.whatsapp?<button type="button" className="button secondary small" disabled={Boolean(sending)} onClick={()=>void send('whatsapp')}><MessageCircle size={15}/>{sending==='whatsapp'?'Enviando…':'Enviar por WhatsApp'}</button>:<a className="button secondary small" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={15}/>Abrir WhatsApp</a>)}
 </div>
}
