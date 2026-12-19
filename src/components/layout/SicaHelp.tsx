import { useEffect, useId, useRef, useState } from 'react'
import { Send, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import detective from '@/assets/sica-help-detective.png'
import type { Session } from '@/domain/types'
import { answerSicaHelp, sicaHelpSuggestions } from '@/sica-help'
import './SicaHelp.css'

interface HelpQuestion { text: string; path: string }

export default function SicaHelp({ session }: { session: Session }) {
 const [open, setOpen] = useState(false)
 const [draft, setDraft] = useState('')
 const [questions, setQuestions] = useState<HelpQuestion[]>([])
 const { pathname } = useLocation()
 const dialogId = useId()
 const trigger = useRef<HTMLButtonElement>(null)
 const panel = useRef<HTMLElement>(null)
 const messages = useRef<HTMLDivElement>(null)
 const input = useRef<HTMLInputElement>(null)
 let previousTopic: string | undefined
 const replies = questions.map(question => {
  const answer = answerSicaHelp(question.text, session, question.path, previousTopic)
  previousTopic = answer.topic
  return answer
 })

 useEffect(() => {
  if (open) panel.current?.focus()
 }, [open])
 useEffect(() => {
  if (messages.current) messages.current.scrollTop = messages.current.scrollHeight
 }, [open, questions.length])

 function close(restoreFocus = true) {
  setOpen(false)
  if (restoreFocus) trigger.current?.focus()
 }

 function ask(value: string) {
  const text = value.trim()
  if (!text) return
  setQuestions(items => [...items, { text, path: pathname }])
  setDraft('')
  input.current?.focus()
 }

 return <>
  <button ref={trigger} type="button" className="tool-shortcut sica-help-trigger" aria-label="Ayuda de SICA"
   aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? dialogId : undefined}
   title="Ayuda de SICA" onClick={() => open ? close() : setOpen(true)}>
   <img src={detective} alt="" width={49} height={56}/>
  </button>
  {open && <section id={dialogId} className="sica-help-panel" ref={panel} role="dialog" aria-labelledby={`${dialogId}-title`} tabIndex={-1}
   onKeyDown={event => {
    if (event.key === 'Escape') {
     event.stopPropagation()
     close()
    }
   }}>
   <header className="sica-help-header">
    <img src={detective} alt="" width={32} height={36}/>
    <h2 id={`${dialogId}-title`}>Ayuda de SICA</h2>
    <button type="button" aria-label="Cerrar Ayuda de SICA" title="Cerrar" onClick={() => close()}><X size={17} aria-hidden="true"/></button>
   </header>
   <div className="sica-help-messages" ref={messages} role="log" aria-label="Conversación">
    <p className="sica-help-message">Preguntame cómo usar una función de SICA.</p>
    {!questions.length && <div className="sica-help-suggestions">
     {sicaHelpSuggestions(session).map(question => <button key={question} type="button" onClick={() => ask(question)}>{question}</button>)}
    </div>}
    {questions.map((question, index) => <div className="sica-help-exchange" key={index}>
     <p className="sica-help-message sica-help-question">{question.text}</p>
     <div className="sica-help-message">
      <p>{replies[index].text}</p>
      {replies[index].links.map(({ path, label }) => <Link key={path} to={path} onClick={() => close(false)}>{label}</Link>)}
     </div>
    </div>)}
   </div>
   <form className="sica-help-form" onSubmit={event => { event.preventDefault(); ask(draft) }}>
    <input ref={input} aria-label="Escribí tu consulta" placeholder="Escribí tu consulta" value={draft} maxLength={500}
     onChange={event => setDraft(event.target.value)}/>
    <button type="submit" aria-label="Enviar consulta" title="Enviar" disabled={!draft.trim()}><Send size={17} aria-hidden="true"/></button>
   </form>
  </section>}
 </>
}
