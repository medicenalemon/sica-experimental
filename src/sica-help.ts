import { agendaPath, agendaRewardsPath, taskRoulettePath } from '@/domain/agenda'
import { importColumnLabel, importSpecs } from '@/domain/imports'
import { modules } from '@/domain/modules'
import { payrollReceiptPath } from '@/domain/payroll-receipts'
import { canAccess } from '@/domain/permissions'
import { recycleBinPath, recycleRetention } from '@/domain/recycle-bin'
import type { Session } from '@/domain/types'
import { navigation } from '@/navigation'

interface HelpLink { path: string; label: string }
interface HelpAnswer { text: string; links: HelpLink[]; topic?: string }
interface HelpTopic {
 path: string
 match: RegExp
 text: string
 question?: string
 adminOnly?: boolean
}

const topics: HelpTopic[] = [
 {
  path: '/proveedores/cuenta-corriente', match: /cuenta[s]? corriente[s]?.*proveedor|proveedor.*cuenta[s]? corriente[s]?|saldo[s]? (de )?proveedor/,
  question: '¿Cómo exporto una cuenta corriente de proveedores?',
  text: 'Elegí el proveedor en Contraparte, ajustá el período y usá XLSX o PDF en la tabla. Al exportar los movimientos de un solo proveedor, el archivo lleva su razón social.',
 },
 {
  path: '/proveedores/compras', match: /factura[s]? (de )?(compra|proveedor)|(?:registr|carg|ingres).*compra|compra[s]? y factura/,
  question: '¿Cómo registro una factura de compra?',
  text: 'En Compras y facturas, elegí Factura, seleccioná el proveedor y la letra y cargá los renglones. Para A, B o C, podés identificar el original con un número como A00001-00001234. Para X, podés ingresar una referencia libre y SICA asigna su número interno al guardar. Si ya está registrada, usá Ver para consultar y descargar el comprobante.',
 },
 {
  path: '/clientes/cuenta-corriente', match: /cuenta[s]? corriente[s]?.*cliente|cliente.*cuenta[s]? corriente[s]?|saldo[s]? (de )?cliente/,
  text: 'Elegí el cliente en Contraparte, ajustá el período y usá XLSX o PDF en la tabla. El archivo lleva la razón social cuando la exportación corresponde a un solo cliente.',
 },
 {
  path: '/administracion/parametros', match: /modelo[s]? de factura|diseno.*(factura|pdf)|color.*factura|parametro[s]? (del|de) sistema/,
  text: 'Abrí Parámetros y buscá el diseño de factura. Elegí un modelo y un color y revisá la vista previa antes de guardar la configuración.',
 },
 {
  path: '/clientes/ventas', match: /factura[s]? (de )?venta|venta[s]? y factura|emit\w*.*factura|factura.*(pdf|whatsapp|email)|(?:pdf|whatsapp|email).*factura/,
  text: 'Elegí Factura para cargar el cliente y los renglones. Para consultar una factura guardada, usá Ver en la tabla. Desde la vista del comprobante podés descargar el PDF. Las facturas que correspondan requieren autorización de ARCA para tener validez fiscal.',
 },
 {
  path: '/clientes/cobros', match: /\bcobro[s]?\b|recibo[s]? de cobro|cobrar una factura/,
  text: 'Elegí Recibo de cobro, seleccioná el cliente e indicá el medio de cobro y el importe. Si vas a cancelar una deuda, aplicá el cobro a los comprobantes correspondientes antes de guardar.',
 },
 {
  path: '/proveedores/pagos', match: /pago[s]? a proveedor|orden(?:es)? de pago|(?:registr|carg).*pago|pagar (a |una )?/,
  text: 'Elegí Orden de pago, seleccioná el proveedor y cargá el medio de pago y el importe. Podés aplicar el pago a los comprobantes pendientes antes de guardar.',
 },
 {
  path: payrollReceiptPath, match: /recibo[s]? de sueldo|\bliquidacion de sueldo[s]?\b|\baportes y contribuciones\b/,
  text: 'Abrí Recibos de sueldo en Contabilidad. Elegí el titular, cargá los conceptos y revisá los porcentajes de aportes y contribuciones. Podés reutilizar un modelo y descargar el PDF desde la vista previa.',
 },
 {
  path: recycleBinPath, match: /papelera|recicla|restaur|recuper.*(eliminad|borrad)/,
  text: `Abrí Herramientas → Papelera de reciclaje. Ahí están los elementos que eliminaste durante los últimos ${recycleRetention / 86_400_000} días. Usá Comprobante cuando esté disponible para consultar el original, o Restaurar para devolver el elemento a su sección.`,
 },
 {
  path: taskRoulettePath, match: /ruleta|sorte\w*.*tarea/,
  text: 'Abrí Ruleta de tareas en Administración y pulsá Girar la ruleta. El sorteo incluye las tareas pendientes disponibles para tu perfil y pondera su prioridad.',
 },
 {
  path: agendaRewardsPath, match: /historial.*(inactivo|sin adhesion)|puntaje[s]?.*inactivo/, adminOnly: true,
  text: 'En Sistema de recompensas, elegí Historial de inactivos y sin adhesión. Usá Ver historial junto al usuario para consultar sus tareas, ventas, cobros y premios registrados.',
 },
 {
  path: agendaRewardsPath, match: /recompensa[s]?|puntaje[s]?|puntos.*(acumul|sica|tarea|venta|cobro)/,
  text: 'En Sistema de recompensas, Mis puntos muestra tu total y Meta indica el objetivo vigente. En Mis ventas y cobros podés revisar los puntos de cada operación.',
 },
 {
  path: agendaPath, match: /\bagenda\b|(?:asign|cre|nueva|program).*tarea|recordatorio[s]? de tarea/,
  text: 'En Asignación de tareas, pulsá Nueva tarea. Completá el título, la prioridad, el vencimiento y el recordatorio. Un Administrador General puede asignarla a otra persona. Consultá las tareas pendientes desde la misma pantalla y los recordatorios en la campana.',
 },
 {
  path: '/administracion/usuarios', match: /perfil(?:es)? personalizado[s]?|permisos? (del |de )?usuario|(?:cre|edit|desactiv).*usuario|usuarios y perfiles/,
  text: 'En Configuración, abrí Usuarios y perfiles. Para limitar el acceso, elegí el perfil Personalizado y marcá las pantallas que esa persona necesita usar.',
 },
]

const importPath = '/importaciones'
const importQuestion = '¿Cómo importo un archivo Excel?'
const importSteps = 'Descargá el modelo XLSX, completalo y subilo para validar las filas. Confirmá la importación de las filas válidas. Si hay errores, descargá el XLSX con la fila, la columna y el motivo.'
const denied: HelpAnswer = { text: 'Tu perfil no tiene permiso para abrir esa sección.', links: [] }

const pages = new Map<string, HelpLink>()
for (const group of navigation) {
 pages.set(group.path, { path: group.path, label: group.label })
 for (const [label, path] of group.items) pages.set(path, { path, label })
}
for (const module of modules) {
 if (!pages.has(module.path)) pages.set(module.path, { path: module.path, label: module.title })
}
for (const spec of importSpecs) {
 const path = `${importPath}/${spec.id}`
 pages.set(path, { path, label: `Importar ${spec.name}` })
}

const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^a-z0-9]+/g, ' ').trim()
const wordsToIgnore = new Set('a al con el en la las los de del para por un una como donde que sica quiero necesito puedo hago y se ver usar abro abrir queda encuentro encontrar esta entro entrar ubico'.split(' '))
const keywords = (text: string) => [...new Set(normalize(text).split(' ').filter(word => word.length > 2 && !wordsToIgnore.has(word)))]

const canOpenImport = (session: Session, id: string) => {
 const spec = importSpecs.find(item => item.id === id)
 return Boolean(spec && (!spec.admin || session.role === 'Administrador General') && canAccess(session, `${importPath}/${id}`))
}

function canOpenHelpPage(session: Session, path: string) {
 const spec = importSpecs.find(item => path === `${importPath}/${item.id}`)
 return spec ? canOpenImport(session, spec.id) : canAccess(session, path)
}

export function sicaHelpSuggestions(session: Session) {
 const suggestions = topics.flatMap(topic => topic.question && canAccess(session, topic.path) ? [topic.question] : [])
 if (importSpecs.some(spec => canOpenImport(session, spec.id))) suggestions.push(importQuestion)
 return suggestions
}

function importAnswer(session: Session, id?: string): HelpAnswer {
 if (!id) {
  const available = importSpecs.filter(spec => canOpenImport(session, spec.id))
  if (!available.length) return denied
  const links = canAccess(session, importPath)
   ? [pages.get(importPath)!]
   : available.map(spec => pages.get(`${importPath}/${spec.id}`)!)
  return { text: `Elegí el tipo de importación. ${importSteps}`, links, topic: importPath }
 }
 if (!canOpenImport(session, id)) return denied
 const spec = importSpecs.find(item => item.id === id)!
 const path = `${importPath}/${id}`
 const fields = spec.required.map(field => importColumnLabel(spec, field)).join(', ')
 const detail = id === 'variantes' ? ' El SKU Madre debe existir. Nieto es opcional.' : ''
 return { text: `${importSteps} Completá los campos obligatorios del modelo (${fields}).${detail}`, links: [pages.get(path)!], topic: path }
}

function topicAnswer(session: Session, topic: HelpTopic): HelpAnswer {
 if (!canAccess(session, topic.path) || (topic.adminOnly && session.role !== 'Administrador General')) return denied
 return { text: topic.text, links: [pages.get(topic.path)!], topic: topic.path }
}

function matchPages(query: string) {
 const input = keywords(query)
 if (!input.length) return []
 return [...pages.values()].map(page => {
  const label = normalize(page.label)
  const module = modules.find(item => item.path === page.path)
  const labelWords = keywords(label)
  const descriptionWords = keywords(module?.description ?? '')
  const labelMatches = input.filter(word => labelWords.includes(word)).length
  const matchedAll = input.every(word => labelWords.includes(word) || descriptionWords.includes(word))
  const exact = query === label || (labelWords.length > 1 && ` ${query} `.includes(` ${label} `))
  return { page, score: exact ? 100 + labelWords.length : matchedAll && labelMatches ? labelMatches : 0 }
 }).filter(item => item.score > 0).sort((a, b) => b.score - a.score)
}

export function answerSicaHelp(question: string, session: Session, currentPath: string, previousTopic?: string): HelpAnswer {
 const query = normalize(question)
 if (/^(hola|buenas|buen dia|buenas tardes|gracias)$/.test(query)) {
  return { text: 'Podés preguntarme cómo realizar una operación o dónde encontrar una función de SICA.', links: [] }
 }
 const mentionsImport = /\b(import\w*|xlsx|excel|planilla[s]?|plantilla[s]?)\b/.test(query)
 const spec = importSpecs.find(item => item.id === 'productos'
  ? /\b(articulo[s]?|sku base)\b/.test(query)
  : item.id === 'variantes' ? /\b(variante[s]?|sku madre|sku hijo|sku nieto)\b/.test(query)
  : normalize(item.name).split(' ').filter(word => word.length > 2).every(word => ` ${query} `.includes(` ${word} `)))
 const currentImport = importSpecs.find(item => currentPath === `${importPath}/${item.id}`)
 if (mentionsImport && spec && (/\b(import\w*|plantilla[s]?)\b/.test(query) || !topics.some(topic => topic.match.test(query)))) {
  return importAnswer(session, spec.id)
 }
 if (/\b(import\w*|plantilla[s]?)\b/.test(query) || (currentImport && /campo[s]? obligatorio|modelo|fila[s]?.*error/.test(query))) {
  return importAnswer(session, spec?.id ?? currentImport?.id)
 }
 const topic = topics.find(item => item.match.test(query))
 if (topic) return topicAnswer(session, topic)
 if (/^(y |en |los campos|que campos|cuales son|esta pantalla)/.test(query)) {
  const context = previousTopic ?? currentPath
  const contextImport = importSpecs.find(item => context === `${importPath}/${item.id}`)
  if (contextImport) return importAnswer(session, contextImport.id)
  const contextTopic = topics.find(item => item.path === context && !item.adminOnly)
  if (contextTopic) return topicAnswer(session, contextTopic)
 }
 if (mentionsImport) return importAnswer(session, currentImport?.id)
 const matches = matchPages(query)
 const best = matches[0]?.score ?? 0
 const links = matches.filter(item => item.score === best && canOpenHelpPage(session, item.page.path)).slice(0, 3).map(item => item.page)
 if (!links.length) return best ? denied : { text: 'No encontré una guía para esa consulta. Probá indicar qué querés hacer y en qué módulo, por ejemplo descargar una factura o restaurar un elemento.', links: [] }
 if (links.length === 1) {
  const [link] = links
  const matchedTopic = topics.find(item => item.path === link.path && !item.adminOnly)
  if (matchedTopic) return topicAnswer(session, matchedTopic)
  const module = modules.find(item => item.path === link.path)
  const description = module?.admin && session.role !== 'Administrador General' ? undefined : module?.description
  return { text: description ?? `Podés consultar ${link.label} desde esta sección.`, links, topic: link.path }
 }
 return { text: 'Encontré estas secciones. Podés abrir una o precisar qué operación querés hacer.', links }
}
