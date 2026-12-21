import { Mail, MessageCircle } from 'lucide-react'
import { useRef, useState } from 'react'
import type { PdfFile } from '@/components/gestion/usePdfFile'
import { contactDestinations, contactDraftLinks } from '@/domain/contact-drafts'
import { downloadBlob } from '@/domain/files'
import { invoiceDeliveryMessage } from '@/domain/statement-delivery'
import type { InvoiceDeliveryVersion, StatementChannel, StatementDeliveryResult } from '@/domain/statement-delivery'
import type { Document } from '@/domain/types'
import { useStatementDelivery } from '@/hooks/useStatementDelivery'
import { useStore } from '@/state/context'

const channels=[{id:'email',label:'Email',Icon:Mail},{id:'whatsapp',label:'WhatsApp',Icon:MessageCircle}] as const

export default function InvoiceSendActions({document,version,file,reference=document.number,automaticResults=[]}:{
 document:Document;version:InvoiceDeliveryVersion;file?:PdfFile;reference?:string;automaticResults?:StatementDeliveryResult[]
}) {
 const {data,sendStatement,notify}=useStore()
 const party=data.parties.find(item=>item.id===document.partyId&&item.side==='cliente'&&!item.archived)
 const destinations=contactDestinations(party??{})
 const available=channels.filter(({id})=>destinations[id])
 const delivery=useStatementDelivery(available.length>0)
 const inFlight=useRef(false)
 const [sending,setSending]=useState<StatementChannel|null>(null)
 const [results,setResults]=useState<Partial<Record<StatementChannel,'accepted'|'uncertain'>>>({})
 if(!party||!file||!available.length||!delivery)return null

 const {subject,body}=invoiceDeliveryMessage(reference,data.settings.name,version,document.kind)
 const drafts=contactDraftLinks(party,subject,body)
 const resultFor=(channel:StatementChannel)=>results[channel]??automaticResults.find(item=>item.channel===channel&&
  (item.status==='accepted'||item.status==='uncertain'))?.status
 async function send(channel:StatementChannel){
  if(inFlight.current||resultFor(channel))return
  inFlight.current=true
  setSending(channel)
  try {
   const result=await sendStatement({requestId:crypto.randomUUID(),partyId:document.partyId,branch:document.branchId,channel,source:{invoiceId:document.id,version}})
   if(result.status==='accepted'||result.status==='uncertain')setResults(previous=>({...previous,[channel]:result.status==='accepted'?'accepted':'uncertain'}))
   notify(result.status==='accepted'?`El proveedor aceptó el envío del PDF por ${channels.find(item=>item.id===channel)?.label}.`:`Error: ${result.message??'No se pudo enviar el PDF.'}`)
  }catch(error){
   notify(`Error: ${error instanceof Error?error.message:'No se pudo confirmar el envío del PDF.'}`)
  }finally{
   setSending(null)
   inFlight.current=false
  }
 }

 return <>
  {available.map(({id,label,Icon})=>delivery[id]?<button key={id} type="button" className="button secondary" title={destinations[id]} disabled={Boolean(sending||resultFor(id))} onClick={()=>void send(id)}>
   <Icon size={16}/>{sending===id?'Enviando…':resultFor(id)==='accepted'?`Enviado por ${label}`:resultFor(id)==='uncertain'?`${label} · Sin confirmar`:`Enviar por ${label}`}
  </button>:<a key={id} className="button secondary" href={drafts[id]} target={id==='whatsapp'?'_blank':undefined} rel={id==='whatsapp'?'noreferrer':undefined} onClick={()=>downloadBlob(file.name,file.blob)}>
   <Icon size={16}/>Abrir {label}
  </a>)}
  {available.some(({id})=>!delivery[id])&&<p className="muted">Al abrir un mensaje, adjuntá el PDF descargado.</p>}
  {automaticResults.filter(item=>item.status==='failed'||item.status==='uncertain').map(item=>
   <p key={item.channel} role="status">{channels.find(channel=>channel.id===item.channel)?.label}: {item.message}</p>)}
 </>
}
