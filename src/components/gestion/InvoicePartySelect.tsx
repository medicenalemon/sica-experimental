import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Party } from '@/domain/types'

const searchText = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-AR').trim()

export default function InvoicePartySelect({ label, parties, value, onChange }: {
 label: 'Cliente' | 'Proveedor' | 'Contraparte'
 parties: Party[]
 value: string
 onChange: (id: string) => void
}) {
 const allowAll = label === 'Contraparte'
 const input = useRef<HTMLInputElement>(null)
 const listId = useId()
 const [draft, setDraft] = useState<{ parentValue: string; text: string } | null>(null)
 const [open, setOpen] = useState(false)
 const [activeIndex, setActiveIndex] = useState(-1)
 const selected = parties.find(party => party.id === value)
 const query = draft?.parentValue === value ? draft.text : null
 const normalized = searchText(query ?? '')
 const ready = (normalized.match(/\p{L}/gu)?.length ?? 0) >= 3
 const results = open && ready ? parties.filter(party => searchText(party.name).includes(normalized)) : []
 const expanded = results.length > 0
 const active = expanded && results[activeIndex] ? `${listId}-${activeIndex}` : undefined

 useEffect(() => {
  input.current?.setCustomValidity(!allowAll && query ? `Seleccioná ${label === 'Cliente' ? 'un cliente' : 'un proveedor'} de la lista.` : '')
 }, [query, label, allowAll])

 useEffect(() => {
  if (active) document.getElementById(active)?.scrollIntoView({ block: 'nearest' })
 }, [active])

 function choose(party?: Party) {
  setDraft(null)
  setOpen(false)
  setActiveIndex(-1)
  input.current?.setCustomValidity('')
  onChange(party?.id ?? '')
 }

 function keyDown(event: KeyboardEvent<HTMLInputElement>) {
  if (event.nativeEvent.isComposing) return
  if (event.key === 'Escape' && query !== null) {
   event.preventDefault()
   setDraft(null)
   setOpen(false)
   setActiveIndex(-1)
  } else if (event.key === 'Enter' && query !== null) {
   event.preventDefault()
   const party = results[activeIndex] ?? (results.length === 1 ? results[0] : undefined)
   if (party) choose(party)
   else input.current?.reportValidity()
  } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && expanded) {
   event.preventDefault()
   const next = event.key === 'ArrowDown' ? activeIndex + 1 : activeIndex < 0 ? results.length - 1 : activeIndex - 1
   setActiveIndex((next + results.length) % results.length)
  }
 }

 return <span className="invoice-party-select">
  <input ref={input} role="combobox" aria-label={label} aria-autocomplete="list" aria-expanded={expanded}
   aria-controls={expanded ? listId : undefined} aria-activedescendant={active} autoComplete="off" required={!allowAll}
   placeholder={allowAll ? 'Todas · Escribí al menos 3 letras' : 'Escribí al menos 3 letras'} value={query ?? selected?.name ?? ''} onKeyDown={keyDown}
   onFocus={event => {
    setOpen(true)
    if (query === null) event.currentTarget.select()
   }} onBlur={() => { setOpen(false); setActiveIndex(-1); if (allowAll) setDraft(null) }}
   onChange={event => {
    if (allowAll && !event.target.value.trim()) { choose(); return }
    setDraft({ parentValue: value, text: event.target.value })
    setActiveIndex(-1)
    setOpen(true)
   }}/>
  {expanded && <ul id={listId} role="listbox" aria-label={`Coincidencias de ${label.toLowerCase()}`} className="invoice-party-options">
   {results.map((party, index) => <li id={`${listId}-${index}`} key={party.id} role="option" aria-selected={index === activeIndex}
    onMouseDown={event => event.preventDefault()} onClick={() => choose(party)}>{party.name}<small>{party.code}</small></li>)}
  </ul>}
  {open && ready && !expanded && <span className="invoice-party-options" role="status">Sin coincidencias</span>}
 </span>
}
