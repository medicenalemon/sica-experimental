export function contactDraftLinks(contacts:{email?:string;phone?:string},subject:string,body:string) {
 const email=contacts.email?.trim().match(/^([^\s@,;]+)@([a-z\d.-]+\.[a-z\d-]+)$/i)
 const phone=contacts.phone?.trim()??''
 const digits=phone.replace(/\D/g,'')
 const international=phone.startsWith('+')?digits:digits.startsWith('00')?digits.slice(2):digits.length===10?`54${digits}`:digits
 return {
  email:email?`mailto:${encodeURIComponent(email[1])}@${email[2]}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`:'',
  whatsapp:/^[1-9]\d{7,14}$/.test(international)?`https://wa.me/${international}?text=${encodeURIComponent(body)}`:'',
 }
}
