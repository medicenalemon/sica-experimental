import {useLayoutEffect,useRef,useState} from 'react'
import {CalendarDays} from 'lucide-react'
import {dateLabel,parseCalendarDate} from '@/domain/constants'

interface DateInputProps {
 value?:string
 defaultValue?:string
 name?:string
 min?:string
 max?:string
 required?:boolean
 readOnly?:boolean
 disabled?:boolean
 id?:string
 'aria-label'?:string
 onChange?:(event:{target:{value:string}})=>void
}

export default function DateInput({value,defaultValue='',name,min,max,required,readOnly,disabled,id,onChange,'aria-label':label}:DateInputProps) {
 const [saved,setSaved]=useState(defaultValue)
 const [draft,setDraft]=useState<{text:string;previous:string}|null>(null)
 const text=useRef<HTMLInputElement>(null)
 const calendar=useRef<HTMLInputElement>(null)
 const canonical=value??saved
 const display=draft?.previous===canonical?draft.text:canonical?dateLabel(canonical):''
 const parsed=parseCalendarDate(display)
 function validation(input:string,date:string) {
  if(!input)return ''
  if(!date)return 'Ingresá una fecha válida en formato dd/mm/aaaa.'
  if(min&&date<min)return `La fecha mínima es ${dateLabel(min)}.`
  if(max&&date>max)return `La fecha máxima es ${dateLabel(max)}.`
  return ''
 }
 const message=validation(display,parsed)
 useLayoutEffect(()=>{text.current?.setCustomValidity(message)},[message])

 function change(input:string) {
  const next=parseCalendarDate(input)
  const error=validation(input,next)
  text.current?.setCustomValidity(error)
  if(error){setDraft({text:input,previous:canonical});return}
  setDraft(null)
  if(value===undefined)setSaved(next)
  onChange?.({target:{value:next}})
 }
 function pickDate() {
  try{calendar.current?.showPicker()}catch{text.current?.focus()}
 }

 return <span className="date-input">
  <input ref={text} id={id} type="text" value={display} placeholder="dd/mm/aaaa" autoComplete="off" aria-label={label}
   required={required} readOnly={readOnly} disabled={disabled} onChange={event=>change(event.target.value)} />
  {name&&<input type="hidden" name={name} value={message?'':parsed} disabled={disabled}/>}
  {!readOnly&&<>
   <input ref={calendar} type="date" tabIndex={-1} aria-hidden="true" className="date-input-picker" value={parsed} min={min} max={max} disabled={disabled} onChange={event=>change(event.target.value)}/>
   <button type="button" className="date-input-button" aria-label={label?`Abrir calendario · ${label}`:'Abrir calendario'} disabled={disabled} onClick={pickDate}><CalendarDays size={17} aria-hidden="true"/></button>
  </>}
 </span>
}
