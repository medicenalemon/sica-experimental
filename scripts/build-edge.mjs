import {rolldown} from 'rolldown'
import {readFile,writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
// Bundle the existing domain and backend. Node built-ins are supplied by Deno;
// exact npm versions are declared in the function's deno.json.
const bundle=await rolldown({input:'server/edge-handler.mjs',platform:'node',external:id=>id!=='node:sqlite'&&(id.startsWith('node:')||['pg','saxes','exceljs'].includes(id)),plugins:[{
 name:'edge-no-sqlite',resolveId(id){if(id==='node:sqlite')return '\0edge-no-sqlite'},
 load(id){if(id==='\0edge-no-sqlite')return 'export class DatabaseSync {constructor(){throw new Error("SQLite no está disponible en Edge.")}}; export function backup(){throw new Error("SQLite no está disponible en Edge.")}'},
},{
 name:'edge-invoice-fonts',resolveId(id){if(id==='./invoice-fonts.mjs')return '\0edge-invoice-fonts'},
 async load(id){
  if(id!=='\0edge-invoice-fonts')return
  const [regular,bold]=await Promise.all(['DejaVuSans.ttf','DejaVuSans-Bold.ttf'].map(async name=>gzipSync(await readFile(`public/fonts/${name}`)).toString('base64')))
  return `import {Buffer} from 'node:buffer';import {gunzipSync} from 'node:zlib';let fonts;export function loadInvoiceFonts(){return fonts??={regular:gunzipSync(Buffer.from('${regular}','base64')),bold:gunzipSync(Buffer.from('${bold}','base64'))}}`
 },
}]})
try{await bundle.write({file:'supabase/functions/sica-api/backend.mjs',format:'esm',codeSplitting:false})}finally{await bundle.close()}
const entry=await readFile('supabase/functions/sica-api/index.ts','utf8')
await writeFile('supabase/functions/sica-api/deploy-entry.ts',entry.replace('../../../server/edge-handler.mjs','./backend.mjs'))
console.log('Edge Function compilada con el dominio de SICA.')
