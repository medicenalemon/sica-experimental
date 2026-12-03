import { Download, Mail, MessageCircle } from 'lucide-react'
import { downloadAccountStatement, statementContacts } from '@/domain/account-statements'
import type { Party } from '@/domain/types'
import { useStore } from '@/state/context'

export default function StatementActions({party,branch='all'}:{party:Party;branch?:string}) {
 const { data, notify } = useStore()
 const { email, whatsapp } = statementContacts(party,data.settings.name)
 return <div className="actions">
  <button type="button" className="button secondary small" onClick={()=>void downloadAccountStatement(data,party,branch).catch(()=>notify('Error: no se pudo descargar el estado de cuenta.'))}><Download size={15}/>XLSX</button>
  {email&&<a className="button secondary small" href={email}><Mail size={15}/>Email</a>}
  {whatsapp&&<a className="button secondary small" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={15}/>WhatsApp</a>}
 </div>
}
