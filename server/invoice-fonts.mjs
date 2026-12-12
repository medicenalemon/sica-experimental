import {readFile} from 'node:fs/promises'

let fonts
export function loadInvoiceFonts(){
 fonts??=Promise.all(['DejaVuSans.ttf','DejaVuSans-Bold.ttf'].map(name=>readFile(new URL(`../public/fonts/${name}`,import.meta.url))))
  .then(([regular,bold])=>({regular,bold}))
  .catch(error=>{fonts=undefined;throw error})
 return fonts
}
