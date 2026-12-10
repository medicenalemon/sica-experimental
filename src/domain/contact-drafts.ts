export function contactDestinations(contacts:{email?:string;phone?:string}) {
 const email=contacts.email?.trim().match(/^([^\s@,;]+)@([a-z\d.-]+\.[a-z\d-]+)$/i)
 const phone=contacts.phone?.trim()??''
 const digits=phone.replace(/\D/g,'')
 const international=phone.startsWith('+')?digits:digits.startsWith('00')?digits.slice(2):digits.length===10?`54${digits}`:digits
 return {
  email:email?.[0]??'',
  whatsapp:/^[1-9]\d{7,14}$/.test(international)?international:'',
 }
}

export function contactDraftLinks(contacts:{email?:string;phone?:string},subject:string,body:string) {
 const {email,whatsapp}=contactDestinations(contacts)
 const [local,domain]=email.split('@')
 return {
  email:email?`mailto:${encodeURIComponent(local)}@${domain}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`:'',
  whatsapp:whatsapp?`https://wa.me/${whatsapp}?text=${encodeURIComponent(body)}`:'',
 }
}
