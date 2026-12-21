import type {ReactNode} from 'react'
import {CarFront, LaptopMinimal, Puzzle, Scale, Shirt, ShoppingBag, ShoppingCart, Sofa, UsersRound} from 'lucide-react'
import type {Role} from '@/domain/types'

// The small symbols share one grid and stroke weight, including the composite icons.
function lineArt(children:ReactNode) {
 return <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}

function emblem(people:boolean) {
 return <div className="setup-emblem" aria-hidden="true">
  {people?<svg viewBox="0 0 100 62" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round">
   <circle cx="50" cy="18" r="13"/><circle cx="19" cy="24" r="10"/><circle cx="81" cy="24" r="10"/>
   <path d="M30 39C24 32 5 32 3 46v6h18M70 39c6-7 25-7 27 7v6H79"/>
   <path d="M27 55v-4c0-11 9-19 23-19s23 8 23 19v4q0 4-4 4H31q-4 0-4-4Z"/>
  </svg>:<svg viewBox="0 0 88 76" fill="none" strokeLinecap="round" strokeLinejoin="round">
   <g stroke="#0b30da" strokeWidth="2.9">
    <rect x="5" y="3" width="78" height="57" rx="5.5"/><path d="M5 52h78M36 60l-3 12m19-12 3 12m-30 1h38"/>
   </g>
   <path d="M16 12h41m6 0h11" stroke="#a9bfff" strokeWidth="2.6"/>
   <g fill="#153ae6">
    <rect x="15" y="32" width="7" height="13" rx="1"/><rect x="25" y="22" width="7" height="23" rx="1" fill="#3d75ff"/><rect x="35" y="27" width="7" height="18" rx="1"/>
    <path d="M61 19a13 13 0 1 0 11 20l-11-7Z"/><path d="M63 18v12h13q-1-11-13-12Z" fill="#83a8ff"/><path d="m65 32 9 6 2-6Z" fill="#346bff"/>
   </g>
  </svg>}
  <strong>SICA</strong>
 </div>
}

export const chartEmblem=emblem(false)
export const peopleEmblem=emblem(true)

const tools=lineArt(<>
 <path d="m5 33 14-16 4 4L9 36ZM14 6h10l6 6-4 4-4-4-5 5-5-5 3-3ZM14 7 9 4 4 9l6 2M20 34h16v-5H20zm6-5h10v-5H26zM31 8l3-3m0 8h4"/>
</>)
const bear=lineArt(<>
 <path d="M9 11a5 5 0 1 1 7-6m8 0a5 5 0 1 1 7 6M11 21c-3 0-8 2-7 6 1 3 4 3 6 2m19-8c3 0 8 2 7 6-1 3-4 3-6 2M14 35q6 3 12 0"/>
 <ellipse cx="20" cy="13" rx="11" ry="9"/><ellipse cx="20" cy="16" rx="5" ry="3.8"/>
 <path d="M15 11h.2M25 11h.2M19 15h2m-9 7-1 6m17-6 1 6"/><circle cx="10" cy="32" r="5"/><circle cx="30" cy="32" r="5"/>
</>)
const hygiene=lineArt(<>
 <path d="M5 36V20q0-4 5-5V9h7v6q5 1 5 5v16ZM10 5h12l3 3M14 5v4m-9 13h17m-17 9h17m4 5-2-18h12l-2 18ZM27 32h7m-8-10h9"/>
 <path d="M30 25c-5-3-4 2 0 4 4-2 5-7 0-4Z"/>
</>)

export type WheelItem={label:string;tone:string;icon:ReactNode}
export const industries:WheelItem[]=[
 {label:'Electrónica y Tecnología',tone:'blue',icon:<LaptopMinimal/>},
 {label:'Muebles y Decoración',tone:'green',icon:<Sofa/>},
 {label:'Artículos de Ferretería y Construcción',tone:'orange',icon:tools},
 {label:'Compuesto',tone:'teal',icon:<Puzzle/>},
 {label:'Ecommerce',tone:'violet',icon:<ShoppingCart/>},
 {label:'Jurídico',tone:'indigo',icon:<Scale/>},
 {label:'Productos de Higiene y Cuidado Personal',tone:'teal',icon:hygiene},
 {label:'Juguetería y Juegos',tone:'pink',icon:bear},
 {label:'Vehículos y Repuestos',tone:'violet',icon:<CarFront/>},
 {label:'Ropa y Accesorios',tone:'red',icon:<Shirt/>},
 {label:'Productos',tone:'gold',icon:<ShoppingBag/>},
 {label:'Clientes',tone:'rose',icon:<UsersRound/>},
]

const invoice=lineArt(<>
 <path d="M5 36V4h20l6 6v8M24 4v7h7M10 13h11M10 18h12m-12 5h6m-11 13 4-4 4 4 4-4 3 3"/>
 <circle cx="28" cy="28" r="10"/><circle cx="25" cy="25" r="1.6"/><circle cx="31" cy="31" r="1.6"/><path d="m24 32 8-8"/>
</>)
export const mainRates=[
 {value:'2.5',label:'IVA 2,5%',tone:'blue',icon:invoice},
 {value:'10.5',label:'IVA 10,5%',tone:'green',icon:invoice},
 {value:'21',label:'IVA 21%',tone:'orange',icon:invoice},
 {value:'27',label:'IVA 27%',tone:'pink',icon:invoice},
]

const person=<><circle cx="20" cy="10" r="8"/><path d="M14 19C7 21 5 25 5 32v4h30v-4c0-7-2-11-9-13"/></>
export const profiles:(WheelItem & {label:Role})[]=[
 {label:'Administrador General',tone:'blue',icon:lineArt(<>{person}
  <path d="m16 19 3 4-2 8 3 4 3-4-2-8 3-4m5 6 1.6 3.1 3.4.5-2.5 2.4.6 3.5-3.1-1.6-3.1 1.6.6-3.5-2.5-2.4 3.4-.5Z"/>
 </>)},
 {label:'Administración',tone:'green',icon:lineArt(<>{person}
  <path d="M16 35v-6h4v6m2 0v-9h4v9m2 0V23h3m-18 4 5-4 3 1 6-5"/>
 </>)},
 {label:'Producción',tone:'orange',icon:lineArt(<>
  <path d="M9 13a11 11 0 0 1 8-10m6 0a11 11 0 0 1 8 10M17 9l-1-7h8l-1 7M7 13h26M11 14a9 9 0 0 0 18 0M14 23C7 24 4 30 4 36h18m-9-12 7 5 4-3"/>
  <circle cx="30" cy="30" r="5.6"/><circle cx="30" cy="30" r="2"/><path d="M30 22v2m0 12v2m-8-8h2m12 0h2m-14-6 2 2m8 8 2 2m0-12-2 2m-8 8-2 2"/>
 </>)},
 {label:'Depósito',tone:'violet',icon:lineArt(<>
  <path d="M3 6h5l6 22h22M14 12h18v13H17ZM21 12v5h5v-5"/><circle cx="16" cy="33" r="3.2"/><circle cx="30" cy="33" r="3.2"/>
 </>)},
 {label:'Personalizado',tone:'pink',icon:lineArt(<>{person}
  <path d="M11 24h9m4 0h6m-20 6h4m4 0h12"/><circle cx="22" cy="24" r="2"/><circle cx="16" cy="30" r="2"/>
 </>)},
]
