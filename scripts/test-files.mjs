import {receiptPrintFixture} from './receipt-print-fixture.mjs'
import {productionCurrentClosingFixture} from './production-current-closing-fixture.mjs'
import {productionConversionFixture,reviewedProductionConversion} from './production-conversion-fixture.mjs'
import {inventoryCurrentVnrFixture,reviewedCurrentVnr} from './inventory-current-vnr-fixture.mjs'
import {inventoryInflationFixture} from './inventory-inflation-fixture.mjs'
import {assetInflationFixture} from './asset-inflation-fixture.mjs'
import {statementsFixture,statementsInput} from './statements-fixture.mjs'
import ts from 'typescript'
import {readFileSync,writeFileSync,mkdtempSync,rmSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {test,after} from 'node:test'
const require=createRequire(import.meta.url)
const dir=mkdtempSync(join(tmpdir(),'sica-files-'))
for(const filename of readdirSync(resolve('src/domain')).filter(f=>f.endsWith('.ts'))){
 let source=readFileSync(resolve('src/domain',filename),'utf8').replace(/from '(\.\/[^']+)'/g,(_,name)=>`from '${name}.mjs'`)
 for(const name of ['exceljs','jspdf','qrcode'])source=source.replaceAll(`import('${name}')`,`import('${pathToFileURL(require.resolve(name)).href}')`)
 writeFileSync(join(dir,filename.replace(/\.ts$/,'.mjs')),ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText)
}
const productionCostModel=await import(pathToFileURL(join(dir,'production-costs.mjs')).href),productionCostFiles=await import(pathToFileURL(join(dir,'production-cost-files.mjs')).href)
const processRecoveryModel=await import(pathToFileURL(join(dir,'production-recoverability.mjs')).href)
const closingModel=await import(pathToFileURL(join(dir,'inventory-closing-model.mjs')).href),currentRecoveryModel=await import(pathToFileURL(join(dir,'inventory-recoverability.mjs')).href),finalStatementFiles=await import(pathToFileURL(join(dir,'statement-files.mjs')).href)
const inventoryCurrencyFiles=await import(pathToFileURL(join(dir,'inventory-inflation-files.mjs')).href),inventoryCurrencyModel=await import(pathToFileURL(join(dir,'inventory-inflation.mjs')).href)
const assetCurrencyFiles=await import(pathToFileURL(join(dir,'asset-inflation-files.mjs')).href),assetCurrencyModel=await import(pathToFileURL(join(dir,'asset-inflation.mjs')).href)
const postingModel=await import(pathToFileURL(join(dir,'reexpression-posting.mjs')).href),postingFiles=await import(pathToFileURL(join(dir,'reexpression-posting-files.mjs')).href)
const {buildXlsx,readXlsx,buildPdf}=await import(pathToFileURL(join(dir,'files.mjs')).href)
const {importSpecs,importTemplateHeaders,normalizeImportHeaders}=await import(pathToFileURL(join(dir,'imports.mjs')).href)
const {initialState}=await import(pathToFileURL(join(dir,'seed.mjs')).href)
const {loadTextileDemo}=await import(pathToFileURL(join(dir,'demo.mjs')).href)
const {createDocument}=await import(pathToFileURL(join(dir,'engine.mjs')).href)
const {buildFiscalRequest,numberedRequest}=await import(pathToFileURL(join(dir,'fiscal.mjs')).href)
const {fiscalPrintModel}=await import(pathToFileURL(join(dir,'fiscal-print.mjs')).href)
const {buildFiscalPdf,invoiceExamplePdfFile}=await import(pathToFileURL(join(dir,'fiscal-pdf.mjs')).href)
const {buildCommercialPdf}=await import(pathToFileURL(join(dir,'commercial-pdf.mjs')).href)
const {recycleDocument,recycleEntryDetails}=await import(pathToFileURL(join(dir,'recycle-bin.mjs')).href)
const statementDomain=await import(pathToFileURL(join(dir,'financial-statements.mjs')).href),statementFiles=await import(pathToFileURL(join(dir,'statement-files.mjs')).href)
const inflationModel=await import(pathToFileURL(join(dir,'reexpression.mjs')).href),inflationFiles=await import(pathToFileURL(join(dir,'reexpression-files.mjs')).href),{reexpressionFixture}=await import('./reexpression-fixture.mjs')
const inventoryRecoveryModel=await import(pathToFileURL(join(dir,'inventory-recoverability.mjs')).href),inventoryRecoveryFiles=await import(pathToFileURL(join(dir,'inventory-recoverability-files.mjs')).href)
const viCosts=await import(pathToFileURL(join(dir,'inventory-costing.mjs')).href),viYear=await import(pathToFileURL(join(dir,'year-end-close.mjs')).href),viOpening=await import(pathToFileURL(join(dir,'exercise-opening.mjs')).href)
const {inventoryReserveCurrencyFixture}=await import('./inventory-reserve-currency-fixture.mjs')
after(()=>rmSync(dir,{recursive:true,force:true}))
test('XLSX exports real workbook and reads cells with headers intact',async()=>{const bytes=await buildXlsx([{SKU:'REM-M-NEG',Descripcion:'Remera de prueba',IVA:21,Precio:15000}]);assert.equal(String.fromCharCode(bytes[0],bytes[1]),'PK');const book=await readXlsx({size:bytes.length,arrayBuffer:async()=>bytes.buffer});assert.deepEqual(book.headers,['SKU','Descripcion','IVA','Precio']);assert.equal(book.rows[0].SKU,'REM-M-NEG');assert.equal(book.rows[0].Precio,'15000')})
test('empty import model keeps all required and optional headers',async()=>{const bytes=await buildXlsx([],['SKU','Descripcion','IVA','Stock Real']);const book=await readXlsx({size:bytes.length,arrayBuffer:async()=>bytes.buffer});assert.deepEqual(book.headers,['SKU','Descripcion','IVA','Stock Real']);assert.equal(book.rows.length,0)})
test('customer XLSX preserves all eight marked headers and maps them back to import fields',async()=>{
 const spec=importSpecs.find(item=>item.id==='clientes'),headers=importTemplateHeaders(spec)
 const bytes=await buildXlsx([],headers),book=await readXlsx(new File([bytes],'Clientes.xlsx'))
 assert.equal(book.headers.filter(header=>header.startsWith('(O) ')).length,8)
 assert.deepEqual(normalizeImportHeaders(spec,book.headers),[...spec.required,...spec.optional])
})
test('supplier XLSX marks only code and legal name and normalizes both marker positions',async()=>{
 const spec=importSpecs.find(item=>item.id==='proveedores'),headers=importTemplateHeaders(spec)
 const workbook=await buildXlsx([],headers),book=await readXlsx(new File([workbook],'Proveedores.xlsx'))
 assert.deepEqual(book.headers,['Codigo (O)','Razon Social (O)','Condicion IVA','CUIT','Rubro','Domicilio','Provincia','Telefono','Mail','Condicion Pago','Forma Pago','Transporte'])
 assert.deepEqual(normalizeImportHeaders(spec,['(O) Código','Razón Social (O)',...book.headers.slice(2)]),[...spec.required,...spec.optional])
})
test('report XLSX uses day-first formatting for real Excel dates',async()=>{
 const {default:ExcelJS}=await import('exceljs')
 const bytes=await buildXlsx([{Fecha:'2026-12-09',SKU:'2026-12-09'}])
 const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes.buffer)
 const sheet=workbook.worksheets[0]
 assert.equal(sheet.getCell('A2').numFmt,'dd/mm/yyyy')
 assert.equal(sheet.getCell('A2').value.toISOString(),'2026-12-09T00:00:00.000Z')
 assert.equal(sheet.getCell('B2').value,'2026-12-09')
})
test('XLSX reader rejects formulas and duplicate headers',async()=>{const {default:ExcelJS}=await import('exceljs');const b=new ExcelJS.Workbook(),sheet=b.addWorksheet('SICA');sheet.addRow(['SKU','Precio']);sheet.addRow(['REM',{formula:'1+1',result:2}]);const bytes=await b.xlsx.writeBuffer();await assert.rejects(()=>readXlsx({size:bytes.length,arrayBuffer:async()=>bytes}),/fórmulas/);sheet.getCell('B1').value='SKU';const duplicate=await b.xlsx.writeBuffer();await assert.rejects(()=>readXlsx({size:duplicate.length,arrayBuffer:async()=>duplicate}),/únicos/)})
test('PDF report produces a paginated PDF with the internal-use legend',async()=>{const rows=Array.from({length:100},(_,i)=>({Fecha:'07/10/2026',Comprobante:`INT-FC-A-00001-${String(i).padStart(8,'0')}`,Contraparte:'Cliente mayorista de prueba',Total:'$ 36.300,00',Observaciones:'Registro de prueba, pendiente de autorización fiscal.'}));const doc=await buildPdf('Cuenta corriente',rows);const bytes=doc.output('arraybuffer');assert.equal(new TextDecoder().decode(bytes.slice(0,5)),'%PDF-');assert.ok(doc.getNumberOfPages()>1);assert.ok(doc.output().includes('Sin autorizaci'))})

test('bank extract XLSX template round-trips transaction references and signed amounts',async()=>{const headers=['Fecha','Referencia','Descripcion','Importe'];const empty=await buildXlsx([],headers),model=await readXlsx({size:empty.length,arrayBuffer:async()=>empty.buffer});assert.deepEqual(model.headers,headers);const bytes=await buildXlsx([{Fecha:'2026-10-08',Referencia:'OP-001',Descripcion:'Acreditación agrupada',Importe:10000},{Fecha:'2026-10-08',Referencia:'OP-002',Descripcion:'Cargo bancario',Importe:-100.25}],headers),x=await readXlsx({size:bytes.length,arrayBuffer:async()=>bytes.buffer});assert.equal(x.rows[0].Referencia,'OP-001');assert.equal(x.rows[1].Importe,'-100.25');assert.equal(x.rows[1].Fecha,'2026-10-08')})

function pdfText(doc){const r=spawnSync('pdftotext',['-','-'],{input:Buffer.from(doc.output('arraybuffer')),maxBuffer:10*1024*1024,timeout:30000});assert.ifError(r.error);assert.equal(r.status,0,r.stderr?.toString());return r.stdout.toString('utf8')}
function printFixture(letter='A',count=1){const s=initialState();loadTextileDemo(s);s.settings.cuit='30712345671';s.settings.address='Av. de prueba 123, Tucumán';const party=s.parties.find(p=>p.side==='cliente');party.iva=letter==='B'?'Consumidor Final':'Responsable Inscripto';if(letter==='C')s.settings.iva='Responsable Monotributo';const product=s.products[0];for(let i=0;i<count;i++)s.products.push({...product,id:'print-product-'+i,sku:'PRINT-'+i});const date=s.settings.exerciseStart,document=createDocument(s,{kind:'factura',side:'cliente',letter,date,due:date,branchId:'central',partyId:party.id,lines:Array.from({length:count},(_,i)=>({productId:'print-product-'+i,description:`Artículo textil ${i+1} con descripción de prueba`,quantity:2,unit:'Unidad',price:letter==='B'?12100:10000,tax:'21',discount:0})),payments:[],perceptions:0,sourceId:'',allocations:[],observations:'Prueba sintética',responsible:'Administrador',costCenter:'',depositId:'principal',official:false,valued:true,seller:'',priceList:'general'},'Administrador General'),request=numberedRequest(buildFiscalRequest(s,document.id),42),record={environment:'homologacion',state:'aprobado',point:1,type:request.type,number:42,cae:'12345678901234',expires:s.settings.exerciseEnd,messages:[],updated:new Date().toISOString()};return {s,request,record}}
test('fiscal QR encodes the approved immutable request with numeric fields and ARS cents',()=>{
 const {s,request,record}=printFixture(),before=structuredClone(request);s.settings.name='Nombre cambiado';s.parties[0].name='Cliente cambiado';const model=fiscalPrintModel(request,record),decoded=JSON.parse(Buffer.from(new URL(model.qrUrl).searchParams.get('p'),'base64').toString('utf8'))
 assert.deepEqual(decoded,{ver:1,fecha:request.detail.CbteFch.slice(0,4)+'-'+request.detail.CbteFch.slice(4,6)+'-'+request.detail.CbteFch.slice(6,8),cuit:30712345671,ptoVta:1,tipoCmp:1,nroCmp:42,importe:242,moneda:'PES',ctz:1,tipoDocRec:80,nroDocRec:Number(request.detail.DocNro),tipoCodAut:'E',codAut:12345678901234});assert.deepEqual(request,before);assert.notEqual(model.request.snapshot.issuer.name,s.settings.name);assert.equal(model.number,'00001-00000042')
})
test('fiscal print refuses unapproved, inconsistent, unsafe or unsupported records',()=>{
 const {request,record}=printFixture()
 for(const change of [{state:'incierto'},{state:'rechazado'},{state:'conflicto'},{environment:'production'},{number:43},{cae:'00000000000000'},{expires:'2026-02-30'}])assert.throws(()=>fiscalPrintModel(request,{...record,...change}))
 for(const mutate of [r=>r.detail.ImpTotal++,r=>r.detail.MonId='DOL',r=>r.snapshot.receiver.cuit='30712345671',r=>r.snapshot.lines[0].price++,r=>r.detail.ImpNeto--,r=>r.iva[0].Importe++,r=>r.detail.CbteHasta=43]){const r=structuredClone(request);mutate(r);assert.throws(()=>fiscalPrintModel(r,record))}
})
test('fiscal A/B/C PDFs contain authorization, original identities, item detail and a QR drawing',async()=>{
 for(const letter of ['A','B','C']){const {request,record}=printFixture(letter),{doc,model}=await buildFiscalPdf(request,record),output=pdfText(doc);assert.equal(doc.getNumberOfPages(),1);assert.ok(output.includes('12345678901234'));assert.ok(output.includes('SIN VALIDEZ FISCAL'));assert.ok(output.includes('Artículo textil'));assert.ok(output.includes('00001-00000042'));assert.equal(model.payload.importe,request.detail.ImpTotal/100)}
})
test('fiscal PDF paginates long invoices and keeps authorization and totals together',async()=>{
 const {request,record}=printFixture('A',70),{doc}=await buildFiscalPdf(request,record);assert.ok(doc.getNumberOfPages()>1);const output=pdfText(doc);assert.ok(output.includes('textil 70'));assert.ok(output.includes('12345678901234'));assert.ok(output.includes('Página'));assert.equal((output.match(/HOMOLOGACI/g)||[]).length>=doc.getNumberOfPages(),true)
})

test('rendered fiscal PDF QR can be scanned and matches the preserved authorization',async()=>{
 const {request,record}=printFixture('B'),{doc,model}=await buildFiscalPdf(request,record),path=join(dir,'qr-invoice.pdf'),prefix=join(dir,'qr-invoice');writeFileSync(path,Buffer.from(doc.output('arraybuffer')))
 const rendered=spawnSync('pdftoppm',['-f','1','-singlefile','-r','200','-png',path,prefix],{maxBuffer:5*1024*1024,timeout:30000});assert.ifError(rendered.error);assert.equal(rendered.status,0,rendered.stderr?.toString())
 const {PNG}=require('pngjs'),jsQR=require('jsqr'),png=PNG.sync.read(readFileSync(prefix+'.png')),decoded=jsQR(new Uint8ClampedArray(png.data),png.width,png.height)
 assert.ok(decoded,'El QR del PDF debe poder escanearse');assert.equal(decoded.data,model.qrUrl)
})

test('invoice models keep A4, fiscal text and the same scannable QR across company colors',async()=>{
 const {request,record}=printFixture('B')
 request.environment='produccion';request.snapshot.issuer.iibbRegistration='Inscripción de ensayo';request.snapshot.issuer.activityStart='2020-01-01'
 request.snapshot.receiver.address='Domicilio de ensayo';request.snapshot.saleTerms='Contado';request.snapshot.nationalIndirect={amount:0,reference:'Declaración de ensayo'}
 const approved={...record,environment:'produccion',simulated:true},baseline=fiscalPrintModel(request,approved)
 const {PNG}=require('pngjs'),jsQR=require('jsqr'),images=[]
 for(const [model,color] of [['clasico','azul'],['moderno','verde'],['compacto','bordo']]){
  const {doc,model:printed}=await buildFiscalPdf(request,approved,{model,color})
  assert.deepEqual(printed,baseline)
  assert.ok(Math.abs(doc.internal.pageSize.getWidth()-210)<0.1)
  assert.ok(Math.abs(doc.internal.pageSize.getHeight()-297)<0.1)
  const text=pdfText(doc)
  for(const value of ['A CONSUMIDOR FINAL','IVA Contenido: 42,00 ARS','Otros Impuestos Nacionales Indirectos: 0,00 ARS','TOTAL','242,00','12345678901234','SIN VALIDEZ FISCAL'])assert.ok(text.includes(value),value)
  const prefix=join(dir,`invoice-${model}`),path=prefix+'.pdf';writeFileSync(path,Buffer.from(doc.output('arraybuffer')))
  const render=spawnSync('pdftoppm',['-f','1','-singlefile','-r','185','-png',path,prefix],{timeout:30000})
  assert.ifError(render.error);assert.equal(render.status,0,render.stderr?.toString())
  const image=readFileSync(prefix+'.png'),png=PNG.sync.read(image),decoded=jsQR(new Uint8ClampedArray(png.data),png.width,png.height)
  assert.equal(decoded?.data,baseline.qrUrl);images.push(image)
 }
 assert.equal(images.some((image,index)=>images.slice(index+1).some(other=>image.equals(other))),false)
})

test('credit note PDF carries the original associated fiscal invoice',async()=>{
 const {s,request,record}=printFixture('A'),original=s.documents.find(d=>d.id===request.documentId),note=createDocument(s,{...original,kind:'credito',sourceId:original.id},'Administrador General'),ref={issuer:request.issuer,point:1,type:1,number:42,date:original.date,receiver:request.detail.DocNro},noteRequest=numberedRequest(buildFiscalRequest(s,note.id,{},ref),43),{doc,model}=await buildFiscalPdf(noteRequest,{...record,type:3,number:43}),text=pdfText(doc)
 assert.equal(model.title,'Nota de crédito');assert.ok(text.includes('COMPROBANTE ASOCIADO'));assert.ok(text.includes('00000042'));assert.ok(text.includes('00001-00000043'));assert.equal(model.payload.tipoCmp,3)
})

test('B PDF transparency distinguishes omitted, zero and positive national indirect tax without changing totals',async()=>{
 const {request,record}=printFixture('B'),base=fiscalPrintModel(request,record)
 for(const amount of [null,0,500]){const r=structuredClone(request);r.snapshot.issuer.iibbRegistration='Inscripción sintética 123';r.snapshot.issuer.activityStart='2020-01-01';if(amount!==null)r.snapshot.nationalIndirect={amount,reference:'Declaración sintética del componente contenido'}
 const {doc,model}=await buildFiscalPdf(r,record),text=pdfText(doc);assert.ok(text.includes('Régimen de Transparencia Fiscal al Consumidor'));assert.ok(text.includes('IVA Contenido: 42,00 ARS'));assert.ok(text.includes('Inscripción sintética 123'));assert.ok(text.includes('2020-01-01'));assert.equal(model.qrUrl,base.qrUrl);assert.equal(model.payload.importe,242)
 assert.ok(text.includes(amount===null?'Otros Impuestos Nacionales Indirectos: No informado':amount===0?'Otros Impuestos Nacionales Indirectos: 0,00 ARS':'Otros Impuestos Nacionales Indirectos: 5,00 ARS'));assert.equal(model.warnings.length,amount===null?1:0)
 }
})
test('printing legacy approvals reports missing registration and rejects corrupted added metadata',()=>{
 const {request,record}=printFixture('B');delete request.snapshot.issuer.iibbRegistration;delete request.snapshot.issuer.activityStart;const model=fiscalPrintModel(request,record);assert.equal(model.warnings.length,3);assert.equal(model.nationalIndirect,null)
 for(const change of [r=>r.snapshot.issuer.activityStart='2026-02-30',r=>r.snapshot.issuer.activityStart='2099-01-01',r=>r.snapshot.nationalIndirect={amount:-1,reference:'Fuente'},r=>r.snapshot.nationalIndirect={amount:0,reference:''},r=>r.snapshot.nationalIndirect=null]){const r=structuredClone(request);change(r);assert.throws(()=>fiscalPrintModel(r,record))}
})

function statementPrintFixture(){const {state,actor}=statementsFixture(initialState);state.settings.legalForm='SAS';const i=statementsInput(state,statementDomain);i.review=statementDomain.statementReview(statementDomain.previewStatements(state,i));return statementDomain.preserveStatements(state,i,actor)}
test('financial workbook keeps four statements, numerical ARS, notes, distributions, gross flows and all journal sources',async()=>{const r=statementPrintFixture(),bytes=await statementFiles.buildStatementXlsx(r),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,10);for(const name of ['Expediente','Situación patrimonial','Resultados','Evolución patrimonio','Flujos de efectivo','Notas','Distribución de cuentas','Fuentes del diario'])assert.ok(book.getWorksheet(name));const find=(sheet,label)=>{let row;book.getWorksheet(sheet).eachRow(r=>{if(r.getCell(1).value===label)row=r});return row};assert.equal(find('Expediente','Forma jurídica').getCell(2).value,'SAS');assert.equal(find('Resultados','Resultado del período').getCell(2).value,650);assert.equal(find('Situación patrimonial','Patrimonio neto (ver evolución)').getCell(2).value,3750);assert.equal(find('Flujos de efectivo','Efectivo y equivalentes al cierre').getCell(2).value,1700);assert.equal(find('Flujos de efectivo','Efectivo y equivalentes al cierre').getCell(3).value,'Pendiente');assert.equal(book.getWorksheet('Notas').rowCount,6);assert.equal(book.getWorksheet('Fuentes del diario').rowCount,1+r.preview.source.entries.reduce((n,e)=>n+e.lines.length,0));assert.equal(book.getWorksheet('Resultados').getColumn(2).numFmt,'#,##0.00;[Red]-#,##0.00')})
test('financial PDF paginates full notes and source detail while retaining identity, nominal basis and reconciled amounts',async()=>{const r=statementPrintFixture();r.preview.notes[0].body='Información extensa sintética de la entidad y su revisión profesional. '.repeat(120)+'FINAL-NOTA-COMPLETA';const doc=await statementFiles.buildStatementPdf(r),text=pdfText(doc);assert.ok(doc.getNumberOfPages()>=10);for(const expected of ['INT-EC-00000001','SICA QA - ESTADOS CONTABLES','Forma jurídica declarada: SAS','PAPEL DE TRABAJO NOMINAL','Situación patrimonial','Resultados','Evolución patrimonio','Flujos de efectivo','Fuentes del diario','Notas','FINAL-NOTA-COMPLETA','3.750,00','650,00','1.700,00'])assert.ok(text.includes(expected),expected);assert.equal((text.match(/PAPEL DE TRABAJO NOMINAL/g)||[]).length,doc.getNumberOfPages());assert.ok(text.includes(`Página ${doc.getNumberOfPages()} de ${doc.getNumberOfPages()}`))})

test('financial exports retain prior-only rubrics, comparative movement details and their original notes',async()=>{const r=statementPrintFixture(),prior=structuredClone(r.preview);prior.position.rows.push({id:'an-intangibles',name:'Activos intangibles',section:'Activo no corriente',amount:10000,noteIds:['criteria'],accounts:[{id:'legacy-intangible',amount:10000}]});prior.results.rows.push({id:'in-other-income',name:'Otros ingresos',section:'Ingresos',amount:1000,noteIds:['criteria'],accounts:[{id:'legacy-income',amount:1000}]});r.preview.comparative.position={id:'prior',number:'INT-EC-PREVIO',from:'2025-01-01',to:'2025-12-31',value:prior.position,notes:prior.notes};r.preview.comparative.period={id:'prior-period',number:'INT-EC-PREVIO-PERIODO',from:'2025-01-01',to:'2025-10-20',results:prior.results,equity:prior.equity,cash:prior.cash,notes:prior.notes};const sheets=statementFiles.statementSheets(r.preview),asset=sheets.find(s=>s.title==='Situación patrimonial').rows.find(r=>r.label.includes('Activos intangibles')),income=sheets.find(s=>s.title==='Resultados').rows.find(r=>r.label.includes('Otros ingresos'));assert.equal(asset.current,0);assert.equal(asset.prior,100);assert.equal(income.current,0);assert.equal(income.prior,10);assert.ok(sheets.find(s=>s.title==='Patrimonio comparativo'));assert.ok(sheets.find(s=>s.title==='Flujos comparativos'));assert.ok(sheets.find(s=>s.title==='Notas comparativo patrimonio'));assert.ok(sheets.find(s=>s.title==='Notas comparativo período'));const bytes=await statementFiles.buildStatementXlsx(r),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,14);const doc=await statementFiles.buildStatementPdf(r);assert.ok(pdfText(doc).includes('Activos intangibles'))})

function inflationPrintFixture(){const {state,actor,input}=reexpressionFixture(initialState,statementDomain,inflationModel);input.review=inflationModel.reexpressionReview(inflationModel.previewReexpression(state,input));return inflationModel.preserveReexpression(state,input,actor)}
test('inflation workbook keeps numeric adjusted figures, financial residue, exact indices, origin coefficients and source ledger',async()=>{const r=inflationPrintFixture(),bytes=await inflationFiles.buildReexpressionXlsx(r),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,16);const rows=sheet=>{const list=[];book.getWorksheet(sheet).eachRow(row=>list.push(row.values));return list};assert.equal(rows('Resultados').find(row=>String(row[1]).includes('incluido RECPAM'))[2],681.83);assert.equal(rows('Resultados').find(row=>row[1]==='Resultado del período')[2],197.72);assert.equal(rows('Índices conservados')[1][2],'100');assert.equal(rows('Antigüedad y coeficientes').find(row=>String(row[1]).includes('Depreciación sintética'))[6],75);assert.equal(rows('Proceso de ajuste').find(row=>row[1]==='RECPAM por exposición monetaria mensual')[2],-681.82);assert.ok(book.getWorksheet('Fuentes del diario'));})
test('inflation PDF contains all states, preserved indices, origin proof and no nominal legend on adjusted pages',async()=>{const r=inflationPrintFixture(),doc=await inflationFiles.buildReexpressionPdf(r),text=pdfText(doc);for(const expected of ['INT-MC-00000001','MONEDA DE CIERRE','Proceso de ajuste','Índices conservados','Antigüedad y coeficientes','Exposición monetaria','197,72','681,82','75,00','sintéticos'])assert.ok(text.includes(expected),expected);assert.equal((text.match(/PAPEL DE TRABAJO EN MONEDA DE CIERRE/g)||[]).length,doc.getNumberOfPages());assert.ok(!text.includes('PAPEL DE TRABAJO NOMINAL'));})
function postingPrintFixture(){const {state,actor,input}=reexpressionFixture(initialState,statementDomain,inflationModel);state.settings.exerciseEnd='2026-10-11';input.review=inflationModel.reexpressionReview(inflationModel.previewReexpression(state,input));const source=inflationModel.preserveReexpression(state,input,actor);postingModel.prepareReexpressionPostingAccounts(state,actor);const posting=postingModel.reexpressionPostingDefaults(state,source.id);Object.assign(posting,{reference:'Ajuste anual sintético',reason:'Cuentas y reparto revisados para exportación del ajuste.',confirmed:true,syntheticConfirmed:true});posting.allocations=postingModel.reexpressionPostingTargets(state,source.id).map(t=>({targetId:t.id,parts:t.delta?[{branchId:'central',amount:t.delta,reason:'Reparto sintético revisado.'}]:[]}));posting.review=postingModel.reexpressionPostingReview(postingModel.previewReexpressionPosting(state,posting));return {state,record:postingModel.postReexpression(state,posting,actor)}}
test('posted inflation workbook retains actual journal ids, exact numeric before-after balances, branch exposure and four adjusted states',async()=>{const {state,record}=postingPrintFixture(),bytes=await postingFiles.buildPostingXlsx(state,record),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,21);const rows=sheet=>{const list=[];book.getWorksheet(sheet).eachRow(row=>list.push(row.values));return list};const journal=rows('Asientos ajuste').slice(1);assert.ok(journal.every(row=>row[2]===record.entryIds[0]));assert.equal(journal.reduce((n,row)=>n+Math.round(row[5]*100),0),200137);assert.equal(journal.reduce((n,row)=>n+Math.round(row[6]*100),0),200137);assert.equal(journal.find(row=>row[4]==='5.90')[5],681.82);assert.equal(journal.find(row=>row[4]==='5.91')[5],0.01);const fixed=rows('Saldos ajuste').find(row=>String(row[1]).startsWith('1.2.1 ·'));assert.equal(fixed[3],2000);assert.equal(fixed[4],3000);assert.equal(rows('Resultados').find(row=>row[1]==='Resultado del período')[2],197.72);assert.equal(rows('Exposición por sucursal').find(row=>row[2]==='Total RECPAM')[5],-681.82);assert.ok(book.getWorksheet('Fuentes del diario'))})
test('posted inflation PDF includes actual posting proof, balances, branch allocations, monetary origins and reviewed limitations',async()=>{const {state,record}=postingPrintFixture(),doc=await postingFiles.buildPostingPdf(state,record),text=pdfText(doc);for(const expected of ['INT-AI-00000001','Contabilización anual','Asientos ajuste','Saldos ajuste','Exposición por sucursal','Reparto por sucursal',record.entryIds[0],'197,72','681,82','3.000,00','prueba'])assert.ok(text.includes(expected),expected);assert.ok(!text.includes('No se generan asientos:'));await assert.rejects(postingFiles.buildPostingPdf({...state,reexpressions:[]},record),/antecedente/)})

test('asset currency workbook preserves numeric amounts, exact indices, per-asset sources and branch reconciliation without full statements',async()=>{const f=assetInflationFixture(),p=assetCurrencyModel.previewAssetInflation(f.state,f.input),r=assetCurrencyModel.reconcileAssetInflation(f.state,{...f.input,review:assetCurrencyModel.assetInflationReview(p)},f.actor),bytes=await assetCurrencyFiles.buildAssetInflationXlsx(r),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,13);assert.equal(book.getWorksheet('Costos').getCell('B2').value,1000);assert.equal(book.getWorksheet('Costos').getCell('C2').value,500);assert.equal(book.getWorksheet('Costos').getCell('D2').value,1500);assert.equal(book.getWorksheet('Depreciación').getCell('D2').value,540);assert.equal(book.getWorksheet('Valores y estimaciones').getCell('C2').value,960);assert.equal(book.getWorksheet('Índices conservados').getCell('B12').value,'150');assert.equal(book.getWorksheet('Fuentes por bien').getCell('F2').value,1500);assert.equal(book.getWorksheet('Mayor por sucursal').getCell('E2').value,1500);assert.equal(book.getWorksheet('Saldos ajenos').rowCount,1);assert.ok(book.getWorksheet('Constancia').getColumn(2).values.includes(r.preview.source.entryIds[0]));})

test('asset currency PDF prints every origin and the closing control and paginates long evidence without losing its tail',async()=>{const f=assetInflationFixture(),p=assetCurrencyModel.previewAssetInflation(f.state,f.input),r=assetCurrencyModel.reconcileAssetInflation(f.state,{...f.input,review:assetCurrencyModel.assetInflationReview(p)},f.actor),doc=await assetCurrencyFiles.buildAssetInflationPdf(r),content=pdfText(doc);for(const value of [r.number,r.preview.postingNumber,'1.500,00','540,00','960,00','Valores y estimaciones','Antigüedades fuente','Orígenes de estimaciones','2026-09','Índices conservados'])assert.ok(content.includes(value),value);assert.equal(doc.getNumberOfPages(),13);r.reason=('Respaldo conservado para verificar continuidad de página. ').repeat(150)+'FINAL-RESPALDO-CB';const long=await assetCurrencyFiles.buildAssetInflationPdf(r);assert.ok(long.getNumberOfPages()>13);assert.ok(pdfText(long).includes('FINAL-RESPALDO-CB'));})

test('inventory currency workbook preserves numeric amounts, six-decimal quantities, origins and account reconciliation',async()=>{const f=inventoryInflationFixture({quantity:1.123456}),p=inventoryCurrencyModel.previewInventoryInflation(f.state,f.input),r=inventoryCurrencyModel.reconcileInventoryInflation(f.state,{...f.input,review:inventoryCurrencyModel.inventoryInflationReview(p)},f.actor),bytes=await inventoryCurrencyFiles.buildInventoryInflationXlsx(r),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,9);assert.equal(book.getWorksheet('Artículo y depósito').getCell('D2').value,1.123456);assert.equal(book.getWorksheet('Artículo y depósito').getCell('E2').value,1000);assert.equal(book.getWorksheet('Artículo y depósito').getCell('G2').value,1500);assert.equal(book.getWorksheet('Fuentes asignadas').getCell('E2').value,1000);assert.equal(book.getWorksheet('Fuentes asignadas').getCell('F2').value,1500);assert.equal(book.getWorksheet('Índices conservados').getCell('B12').value,'150');assert.equal(book.getWorksheet('Mayor por sucursal').getCell('E2').value,1500);assert.equal(book.getWorksheet('Recepciones pendientes').rowCount,1)})
test('inventory currency PDF prints every closing origin and preserves fractional quantities without treating them as two-decimal amounts',async()=>{const f=inventoryInflationFixture({quantity:1.123456}),p=inventoryCurrencyModel.previewInventoryInflation(f.state,f.input),r=inventoryCurrencyModel.reconcileInventoryInflation(f.state,{...f.input,review:inventoryCurrencyModel.inventoryInflationReview(p)},f.actor),doc=await inventoryCurrencyFiles.buildInventoryInflationPdf(r),content=pdfText(doc);assert.equal(doc.getNumberOfPages(),9);for(const v of [r.number,r.preview.postingNumber,'1,123456','1.000,00','1.500,00','2026-09','Fuentes asignadas','Antigüedades fuente','Índices conservados'])assert.ok(content.includes(v),v);r.reason='Continuidad de las fuentes conservadas. '.repeat(200)+'FINAL-RESPALDO-CI';const long=await inventoryCurrencyFiles.buildInventoryInflationPdf(r);assert.ok(long.getNumberOfPages()>9);assert.ok(pdfText(long).includes('FINAL-RESPALDO-CI'))})

function inventoryRecoveryPrintFixture(){const f=inventoryInflationFixture({quantity:1.123456});inventoryCurrencyModel.reconcileInventoryInflation(f.state,{...f.input,review:inventoryCurrencyModel.inventoryInflationReview(inventoryCurrencyModel.previewInventoryInflation(f.state,f.input))},f.actor);const yi={reference:'Cierre antes del VNR',reason:'Cierre ajustado sintético.',resultsAccountId:f.posted.components.find(c=>c.componentId==='eq-unassigned').accountId,acknowledged:[]},yp=viYear.previewYearEndClose(f.state,yi);yi.acknowledged=yp.before.warnings.map(w=>w.id);yi.review=viYear.yearEndReview(yp);viYear.closeYearEnd(f.state,yi,f.actor);const oi={exerciseEnd:'2026-12-31',reference:'Continuidad para VNR',reason:'Apertura sintética después del ajuste.',acknowledged:[]},op=viOpening.previewExerciseOpening(f.state,oi);oi.acknowledged=op.warnings.map(w=>w.id);oi.review=viOpening.exerciseOpeningReview(op);viOpening.openExercise(f.state,oi,f.actor);const ci={date:'2026-10-12',reference:'Corte abierto para VNR',accounts:f.accounts};ci.review=viCosts.inventoryCostReview(viCosts.previewInventoryCost(f.state,ci,f.cut));viCosts.postInventoryCost(f.state,ci,f.actor);inventoryRecoveryModel.prepareInventoryRecoveryAccounts(f.state,f.actor);const i={date:ci.date,reference:'Recuperable sintético en cierre',reason:'Ensayo de evidencia y moneda homogénea.',scope:'Inventario completo',scopeReason:'Única partida de inventario.',currencyConfirmed:true,scopeConfirmed:true,changesReason:'',...inventoryRecoveryModel.inventoryRecoveryAccountDefaults(f.state),groups:[{id:'one',name:'Remeras',mode:'Partida individual',reason:'Venta individual de las remeras.',impracticability:'',geography:'',members:[{productId:f.product.id,depositId:'principal'}],saleValue:100000,saleCosts:10000,completionCosts:0,evidence:'Cotización y gastos sintéticos documentados.',evidenceDate:ci.date}]};return inventoryRecoveryModel.assessInventoryRecovery(f.state,{...i,review:inventoryRecoveryModel.inventoryRecoveryReview(inventoryRecoveryModel.previewInventoryRecovery(f.state,i))},f.actor)}
test('inventory VNR workbook preserves numeric gross, allowance, net, fractional units and full realization evidence',async()=>{const r=inventoryRecoveryPrintFixture(),bytes=await inventoryRecoveryFiles.buildInventoryRecoveryXlsx(r),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,7);assert.equal(book.getWorksheet('Artículo y depósito').getCell('D2').value,1.123456);assert.equal(book.getWorksheet('Artículo y depósito').getCell('E2').value,1500);assert.equal(book.getWorksheet('Artículo y depósito').getCell('G2').value,600);assert.equal(book.getWorksheet('Artículo y depósito').getCell('H2').value,900);assert.equal(book.getWorksheet('Evidencia y estimaciones').getCell('C2').value,1000);assert.equal(book.getWorksheet('Evidencia y estimaciones').getCell('D2').value,100);assert.equal(book.getWorksheet('Asientos por sucursal').getCell('C2').value,600);assert.equal(book.getWorksheet('Continuidad conservada').getCell('B2').value,'INT-CI-00000001')})
test('inventory VNR PDF prints loss, gross ceiling, origins, full evidence and long text through its last page',async()=>{const r=inventoryRecoveryPrintFixture(),doc=await inventoryRecoveryFiles.buildInventoryRecoveryPdf(r),content=pdfText(doc);assert.equal(doc.getNumberOfPages(),7);for(const v of [r.number,'INT-CI-00000001','1,123456','1.500,00','600,00','900,00','Grupos de realización','Evidencia y estimaciones','Cotización y gastos','Asientos por sucursal'])assert.ok(content.includes(v),v);r.reason='Evidencia conservada para comprobar el anexo. '.repeat(200)+'FINAL-RESPALDO-VI';const long=await inventoryRecoveryFiles.buildInventoryRecoveryPdf(r);assert.ok(long.getNumberOfPages()>7);assert.ok(pdfText(long).includes('FINAL-RESPALDO-VI'))})

function reserveCurrencyPrintFixture(){const f=inventoryReserveCurrencyFixture();return inventoryCurrencyModel.reconcileInventoryInflation(f.state,{...f.input,review:inventoryCurrencyModel.inventoryInflationReview(inventoryCurrencyModel.previewInventoryInflation(f.state,f.input))},f.actor)}
test('inventory reserve currency workbook retains numeric gross, loss, net, credit signs, origins and linked VNR proof',async()=>{const r=reserveCurrencyPrintFixture(),bytes=await inventoryCurrencyFiles.buildInventoryInflationXlsx(r),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,14);assert.equal(book.getWorksheet('Artículo y depósito').getCell('E2').value,1000);assert.equal(book.getWorksheet('Artículo y depósito').getCell('G2').value,1500);const loss=book.getWorksheet('Desvalorización por partida');assert.equal(loss.getCell('D2').value,10);assert.equal(loss.getCell('E2').value,400);assert.equal(loss.getCell('F2').value,200);assert.equal(loss.getCell('G2').value,600);assert.equal(loss.getCell('H2').value,900);assert.equal(book.getWorksheet('Mayor de desvalorización').getCell('E2').value,600);assert.equal(book.getWorksheet('Antigüedades de pérdida').getCell('D2').value,400);assert.equal(book.getWorksheet('Antigüedades de pérdida').getCell('E2').value,600);assert.equal(book.getWorksheet('Neto y comparaciones').getCell('D7').value,900);assert.equal(book.getWorksheet('Neto y comparaciones').getCell('B8').value,'INT-VI-00000001')})
test('inventory reserve currency PDF prints the regularizer and net independently and retains long source evidence',async()=>{const r=reserveCurrencyPrintFixture(),doc=await inventoryCurrencyFiles.buildInventoryInflationPdf(r),content=pdfText(doc);assert.equal(doc.getNumberOfPages(),14);for(const v of [r.number,'Desvalorización por partida','Mayor de desvalorización','Antigüedades de pérdida','400,00','600,00','900,00','1.500,00','INT-VI-00000001'])assert.ok(content.includes(v),v);r.preview.reserve.balances[0].reason='Respaldo de desvalorización y moneda de cierre. '.repeat(200)+'FINAL-RESPALDO-CI-NETO';const long=await inventoryCurrencyFiles.buildInventoryInflationPdf(r);assert.ok(long.getNumberOfPages()>14);assert.ok(pdfText(long).includes('FINAL-RESPALDO-CI-NETO'))})

function currentVnrPrintFixture(){const f=inventoryCurrentVnrFixture();currentRecoveryModel.assessInventoryRecovery(f.state,reviewedCurrentVnr(f),f.actor);return closingModel.inventoryClosingExport(f.state,f.posted.id)}
test('final inventory closing workbook carries current VNR, distinct inventory losses, reconciled balances and actual journal sources',async()=>{const r=currentVnrPrintFixture(),bytes=await finalStatementFiles.buildStatementXlsx(r),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,10);const rows=book.getWorksheet('Resultados').getSheetValues().flat(2).join(' ');assert.ok(rows.includes('Pérdidas por desvalorización de inventario'));assert.ok(rows.includes('700'));assert.equal(r.preview.position.assets,80000);assert.equal(r.preview.results.profit,-70000);assert.equal(r.preview.equity.closing,80000);assert.equal(r.preview.cash.variation,0);assert.ok(book.getWorksheet('Fuentes del diario').getSheetValues().flat(2).join(' ').includes('INT-VI-00000002'));assert.ok(book.getWorksheet('Distribución de cuentas').getSheetValues().flat(2).join(' ').includes('Pérdidas por desvalorización de inventario'))})
test('final inventory closing PDF prints all states, current VNR evidence and final rather than pre-comparison profit',async()=>{const r=currentVnrPrintFixture(),doc=await finalStatementFiles.buildStatementPdf(r),output=pdfText(doc);for(const label of ['Situación patrimonial','Resultados','Evolución patrimonio','Flujos de efectivo','VNR actual del inventario al cierre','Cotización de ensayo actual por $800','Pérdidas por desvalorización de inventario','INT-VI-00000002'])assert.ok(output.includes(label),label);assert.ok(output.includes('800,00'));assert.ok(output.includes('700,00'));assert.ok(doc.getNumberOfPages()>=9)})

function conversionPrintFixture(){const f=productionConversionFixture();return productionCostModel.postProductionCost(f.state,reviewedProductionConversion(f),f.actor)}
test('conversion workbook preserves recognized expense sources, normal activity, WIP allocation and numeric amounts across all sheets',async()=>{const r=conversionPrintFixture(),bytes=await productionCostFiles.buildProductionCostXlsx(r),{default:ExcelJS}=await import('exceljs'),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.equal(book.worksheets.length,7);assert.equal(book.getWorksheet('Costos por grupo').getCell('C3').value,60);assert.equal(book.getWorksheet('Costos por grupo').getCell('D3').value,18);assert.equal(book.getWorksheet('Costos por grupo').getCell('E3').value,42);assert.equal(book.getWorksheet('Costo por orden').getCell('D2').value,40);assert.equal(book.getWorksheet('Costo por orden').getCell('D3').value,20);assert.ok(book.getWorksheet('Gastos fuente').getSheetValues().flat(2).join(' ').includes('Fuente labor'));assert.ok(book.getWorksheet('Bases y exclusiones').getSheetValues().flat(2).join(' ').includes('Diez horas normales'))})
test('conversion PDF prints the complete review and long allocation evidence without losing the last page',async()=>{const r=conversionPrintFixture();r.preview.pools[1].normalReason+=' '+('Respaldo detallado de actividad normal y exclusiones. '.repeat(140))+' Fin del respaldo largo.';const doc=await productionCostFiles.buildProductionCostPdf(r),output=pdfText(doc).replace(/\s+/g,' ');for(const text of ['COSTOS DE CONVERSION','Fuente labor','Costo por orden','Gastos fuente','Bases y exclusiones','Asiento de conversión','Continuidad','Fin del respaldo largo.','INT-PC-00000001'])assert.ok(text==='Fin del respaldo largo.'?/\bFin\b[\s\S]*\bdel respaldo largo\./.test(output):output.includes(text),text);assert.ok(doc.getNumberOfPages()>=7)})

test('final annual statements after current process recovery export reconciled figures, separate loss and notes while preserving all nominal sources',async()=>{const f=productionCurrentClosingFixture(),old=structuredClone(f.state.reexpressions),r=processRecoveryModel.assessProductionRecovery(f.state,f.currentInput,f.actor),record=closingModel.inventoryClosingExport(f.state,f.posted.id),pdf=await finalStatementFiles.buildStatementPdf(record);assert.equal(record.preview.position.assets,23000);assert.equal(record.preview.results.profit,-2700);assert.equal(record.preview.equity.closing,12300);assert.equal(record.preview.cash.difference,0);assert.equal(record.preview.results.rows.find(r=>r.id==='ex-production-loss').amount,1000);assert.ok(record.preview.notes.some(n=>n.id==='production-closing'&&n.body.includes(r.number)));const filename=join(dir,'final-process-closing.pdf');writeFileSync(filename,Buffer.from(pdf.output('arraybuffer')));const output=spawnSync('pdftotext',['-layout',filename,'-'],{encoding:'utf8',timeout:20000});assert.equal(output.status,0);for(const value of ['230,00','27,00','123,00','INT-VP-00000001'])assert.ok(output.stdout.includes(value),value);const xlsx=await finalStatementFiles.buildStatementXlsx(record);assert.ok(xlsx.byteLength>1000);assert.deepEqual(f.state.reexpressions,old)})


test('production and simulation PDFs keep original data, sale terms, observations and differentiated environment labels',async()=>{
 for(const letter of ['A','B','C']){const {request,record}=printFixture(letter);request.environment='produccion';request.snapshot.issuer.iibbRegistration='Inscripción sintética 123';request.snapshot.issuer.activityStart='2020-01-01';request.snapshot.receiver.address='Domicilio sintético del receptor';request.snapshot.saleTerms='Cuenta corriente de ensayo';if(letter==='B')request.snapshot.nationalIndirect={amount:0,reference:'Sin otros impuestos nacionales indirectos en el ensayo'};const production={...record,environment:'produccion',messages:['Observación sintética conservada']},simulation={...production,simulated:true},real=await buildFiscalPdf(request,production),testPdf=await buildFiscalPdf(request,simulation),realText=pdfText(real.doc),testText=pdfText(testPdf.doc);assert.ok(realText.includes('ORIGINAL - COMPROBANTE'));assert.ok(!realText.includes('HOMOLOGACI'));assert.ok(testText.includes('SIMULACI'));assert.ok(testText.includes('SIN VALIDEZ FISCAL'));for(const text of [realText,testText]){assert.ok(text.includes('Condiciones de venta'));assert.ok(text.includes('Cuenta corriente de ensayo'));assert.ok(text.includes('Observación sintética conservada'));assert.ok(text.includes('12345678901234'));assert.ok(text.includes('Inscripción sintética 123'))}assert.deepEqual(real.model.payload,testPdf.model.payload);assert.throws(()=>fiscalPrintModel({...request,environment:'homologacion'},production),/ambiente/)}
})
test('monotributo A representation includes the mandatory credit legend using the frozen receptor condition',async()=>{
 const {request,record}=printFixture('A');request.snapshot.receiver.iva='Responsable Monotributo';request.detail.CondicionIVAReceptorId=6;const {doc,model}=await buildFiscalPdf(request,record),text=pdfText(doc);assert.equal(model.legends.length,1);assert.ok(text.includes('Sostenimiento e Inclusión Fiscal'));assert.ok(text.includes('27.618'));assert.ok(text.includes('crédito fiscal discriminado'));const ordinary=structuredClone(request);ordinary.snapshot.receiver.iva='Responsable Inscripto';assert.deepEqual(fiscalPrintModel(ordinary,record).legends,[])
})
test('production PDF paginates long authorization observations and retains their final restriction text',async()=>{
 const {request,record}=printFixture('A');request.environment='produccion';request.snapshot.issuer.iibbRegistration='Inscripción sintética';request.snapshot.issuer.activityStart='2020-01-01';request.snapshot.receiver.address='Domicilio sintético';request.snapshot.saleTerms='Cuenta corriente';const result={...record,environment:'produccion',simulated:true,messages:['Observación de prueba '.repeat(1200)+'FIN-DE-LA-OBSERVACION']},{doc}=await buildFiscalPdf(request,result),text=pdfText(doc);assert.ok(doc.getNumberOfPages()>1);assert.ok(text.includes('FIN-DE-LA-OBSERVACION'));assert.ok(text.includes(record.cae));assert.ok(text.includes('SIN VALIDEZ FISCAL'))
})

const receiptPrint=await import(pathToFileURL(join(dir,'receipt-print.mjs')).href),receiptPdf=await import(pathToFileURL(join(dir,'receipt-pdf.mjs')).href),receiptEngine=await import(pathToFileURL(join(dir,'engine.mjs')).href)
const receiptFonts={regular:new Uint8Array(readFileSync('public/fonts/DejaVuSans.ttf')),bold:new Uint8Array(readFileSync('public/fonts/DejaVuSans-Bold.ttf'))}
test('customer credit and debit notes follow the selected invoice layout and preserve the note details',async()=>{
 const {s,request}=printFixture('A')
 const original=s.documents.find(document=>document.id===request.documentId)
 for(const [kind,title] of [['credito','Nota de crédito'],['debito','Nota de débito']]){
  const note=createDocument(s,{...original,kind,sourceId:original.id},'Administrador General')
  for(const [model,color,accent] of [['moderno','bordo','0.624 0.071 0.224 rg'],['compacto','verde','0.086 0.396 0.204 rg']]){
   s.settings.invoiceTemplate={model,color}
   const pdf=await buildCommercialPdf(s,note,receiptFonts)
   const invoice=await buildCommercialPdf(s,original,receiptFonts)
   assert.ok(invoice.internal.pages[1].some(block=>block.includes(accent)))
   assert.ok(pdf.internal.pages[1].some(block=>block.includes(accent)))
   assert.deepEqual(pdf.internal.pages[1].slice(0,4),invoice.internal.pages[1].slice(0,4))
   const text=pdfText(pdf)
   assert.ok(text.includes(title))
   assert.ok(text.includes('SIN VALIDEZ FISCAL'))
   assert.ok(text.includes(original.number))
  }
 }
})
test('the configurable invoice example uses the real PDF with no fabricated authorization or scannable QR',async()=>{
 const file=await invoiceExamplePdfFile({model:'moderno',color:'bordo'})
 const result=spawnSync('pdftotext',['-','-'],{input:Buffer.from(await file.blob.arrayBuffer()),encoding:'utf8',timeout:20000})
 assert.equal(result.status,0)
 for(const label of ['EJEMPLO DE FACTURA - SIN VALIDEZ FISCAL','Cliente de ejemplo','24.200,00','Espacio para QR'])assert.ok(result.stdout.includes(label),label)
 assert.ok(!result.stdout.includes('12345678901234'))
})
test('gray and white fiscal invoices retain contrasting headings, table and total in all three models',async()=>{
 const {request,record}=printFixture('A')
 request.environment='produccion'
 request.snapshot.issuer.iibbRegistration='Inscripción sintética 123'
 request.snapshot.issuer.activityStart='2020-01-01'
 request.snapshot.saleTerms='Contado'
 const approval={...record,environment:'produccion',simulated:true}
 for(const model of ['clasico','moderno','compacto']){
  for(const color of ['gris','blanco']){
   const {doc}=await buildFiscalPdf(request,approval,{model,color})
   const textColor=(caption)=>{
    const block=doc.internal.pages.flat().find(command=>command.includes(`(${caption}`)&&command.startsWith('BT\n'))
    assert.ok(block,`${model} ${color}: ${caption}`)
    return block.split('\n').find(line=>/ (?:rg|g)$/.test(line))
   }
   const accent=color==='blanco'?'0.2 0.255 0.333 rg':'0.278 0.333 0.412 rg'
   const onFill=color==='blanco'?accent:'1. g'
   assert.equal(textColor('SIMULACIÓN DE PRODUCCIÓN'),'0.059 0.09 0.165 rg')
   assert.equal(textColor('Cliente'),model==='moderno'?onFill:'0.059 0.09 0.165 rg')
   assert.equal(textColor('TOTAL'),onFill)
   assert.equal(textColor('Monto IVA'),onFill)
  }
 }
})
test('internal invoice PDFs retain line items, totals and the end of long documents',async()=>{
 const {s,request}=printFixture('A',66)
 const document=s.documents.find(d=>d.id===request.documentId)
 document.observations='Observación completa de la copia interna'
 const pdf=await buildCommercialPdf(s,document,receiptFonts),text=pdfText(pdf)
 assert.ok(pdf.getNumberOfPages()>1)
 for(const label of ['COPIA INTERNA - SIN VALIDEZ FISCAL',document.number,'PRINT-0','PRINT-65','textil 66','Observación completa de la copia interna'])assert.ok(text.includes(label),label)
})
test('sales invoice PDFs print amounts in words and the VAT presentation for A, B, C and X',async()=>{
 const {s,request,record}=printFixture('A',2)
 const document=s.documents.find(item=>item.id===request.documentId)
 document.lines[1].tax='10.5'
 document.vat=6300
 document.total=46300
 const withRates=numberedRequest(buildFiscalRequest(s,document.id),record.number)
 const fiscalA=pdfText((await buildFiscalPdf(withRates,record)).doc)
 const internalA=pdfText(await buildCommercialPdf(s,document,receiptFonts))
 for(const text of [fiscalA,internalA]){
  assert.match(text,/Importe en letras[\s\S]*cuatrocientos sesenta y tres pesos/i)
  assert.match(text,/IVA 10,5\s*%\s*·\s*Base 200,00\s+ARS/)
  assert.match(text,/IVA 21\s*%\s*·\s*Base 200,00\s+ARS/)
 }
 const b=printFixture('B'),c=printFixture('C')
 const fiscalB=pdfText((await buildFiscalPdf(b.request,b.record)).doc)
 assert.match(fiscalB,/Subtotal \(IVA incluido\)/)
 assert.match(fiscalB,/IVA Contenido: 42,00 ARS/)
 const fiscalC=pdfText((await buildFiscalPdf(c.request,c.record)).doc)
 const base=c.s.documents.find(item=>item.id===c.request.documentId)
 const internalX=pdfText(await buildCommercialPdf(c.s,{...base,letter:'X',fiscalStatus:'interno'},receiptFonts))
 for(const text of [fiscalC,internalX]){
  assert.match(text,/Importe en letras[\s\S]*doscientos pesos/i)
  assert.match(text,/IVA: Sin cargo/)
  assert.doesNotMatch(text,/21\s*%|IVA Contenido/)
 }
 assert.match(internalX,/COPIA INTERNA - SIN VALIDEZ FISCAL/)
 assert.match(internalX,/Sin QR fiscal/)
})
test('a pending sales invoice uses the selected example layout without a fiscal authorization',async()=>{
 const {s,request,record}=printFixture('A')
 const document=s.documents.find(d=>d.id===request.documentId)
 document.fiscalStatus='pendiente'
 const exampleRequest=structuredClone(request)
 exampleRequest.environment='produccion'
 exampleRequest.snapshot.issuer.iibbRegistration='Inscripción sintética'
 exampleRequest.snapshot.issuer.activityStart='2020-01-01'
 exampleRequest.snapshot.receiver.address='Domicilio de ensayo'
 exampleRequest.snapshot.saleTerms='Contado'
 const drawing=doc=>doc.internal.pages[1].slice(0,doc.internal.pages[1].findIndex(command=>command.startsWith('BT\n')))
 const numberPanel=doc=>drawing(doc).some(command=>{
  const [x,,width,height,shape]=command.split(' ')
  const scale=doc.internal.scaleFactor
  return shape==='re'?Math.abs(Number(x)/scale-125)<0.01&&Math.abs(Number(width)/scale-75)<0.01&&Math.abs(Number(height)/scale+13)<0.01:command.endsWith(' m')&&Math.abs(Number(x)/scale-127)<0.01
 })
 for(const model of ['clasico','moderno','compacto']){
  for(const color of ['bordo','gris','blanco']){
   s.settings.invoiceTemplate={model,color}
   const invoice=await buildCommercialPdf(s,document,receiptFonts)
   const {doc:example}=await buildFiscalPdf(exampleRequest,{...record,environment:'produccion',simulated:true},s.settings.invoiceTemplate,true)
   const {doc:testing}=await buildFiscalPdf(request,record,s.settings.invoiceTemplate)
   assert.deepEqual(drawing(invoice),drawing(example),`${model} ${color}`)
   assert.ok(numberPanel(example))
   assert.deepEqual(drawing(testing),drawing(example),`${model} ${color}`)
   assert.equal(invoice.internal.pages[1].some(command=>command.endsWith(' c')),model!=='compacto')
   const output=pdfText(invoice)
   for(const label of ['COPIA INTERNA - SIN VALIDEZ FISCAL',document.number,'Pendiente de autorización ARCA.','Monto IVA','Condiciones de venta','Gracias por su compra','242,00'])assert.ok(output.includes(label),label)
   assert.ok(!output.includes('12345678901234'))
  }
 }
})
test('classic payroll PDF keeps pay and deductions in one table, net in words, signatures and draft status',async()=>{
 const {newPayrollTemplate,newPayrollPeriod,payrollLine,payrollReceipt}=await import(pathToFileURL(join(dir,'payroll-receipts.mjs')).href)
 const {buildPayrollPdf}=await import(pathToFileURL(join(dir,'payroll-pdf.mjs')).href)
 const model=newPayrollTemplate(initialState().settings)
 model.holder={...model.holder,name:'María Núñez',employeeNumber:'0142',email:'individual@example.com',phone:'+5493815555555'}
 model.earnings[0].base='100000';model.deductions[0].rate='10';model.contributions[1].rate='15'
 const period={...newPayrollPeriod(),month:'2026-11'}
 const doc=await buildPayrollPdf(payrollReceipt(model,period),receiptFonts),text=pdfText(doc)
 assert.equal(doc.getNumberOfPages(),1)
 for(const label of ['RECIBO DE HABERES','BORRADOR - SIN FIRMA NI CONSTANCIA DE PAGO','María Núñez','Legajo','0142','CONTRIBUCIONES PATRONALES','APORTES Y DEDUCCIONES','90.000,00','115.000,00','noventa mil pesos','Firma y aclaración del empleador','Firma y aclaración del trabajador'])assert.ok(text.includes(label),label)
 assert.ok(!text.includes('individual@example.com'))
 for(let index=0;index<36;index++)model.earnings.push({...payrollLine(`Concepto adicional ${index+1}`),base:'10',detail:'Unidad y determinación de prueba'})
 const long=await buildPayrollPdf(payrollReceipt(model,period),receiptFonts),longText=pdfText(long)
 assert.ok(long.getNumberOfPages()>1);assert.ok(longText.includes('Concepto adicional 36'));assert.ok(longText.includes('Neto a cobrar'))
})
function receiptFileFixture(){return receiptPrintFixture({initialState,loadTextileDemo,...receiptEngine})}
test('recycled invoice and receipt produce the same complete PDFs after catalogue changes',async()=>{
 const f=receiptPrintFixture({initialState,loadTextileDemo,...receiptEngine},'2026-10-18',false)
 const receipt=f.post(f.receiptInput),{state,invoice}=f
 const actor={userId:'admin',name:'Administrador',role:'Administrador General',permissions:[]}
 const now=Date.parse('2026-10-18T12:00:00Z')
 const pdfBytes=pdf=>{
  pdf.setCreationDate(new Date(now))
  pdf.setFileId('0123456789ABCDEF0123456789ABCDEF')
  return Buffer.from(pdf.output('arraybuffer'))
 }
 const originalInvoice=pdfBytes(await buildCommercialPdf(state,invoice,receiptFonts))
 const originalReceipt=pdfBytes(await receiptPdf.buildReceiptPdf(receiptPrint.receiptPrintModel(state,receipt.id),receiptFonts))
 recycleDocument(state,actor,receipt.id,now)
 recycleDocument(state,actor,invoice.id,now)
 f.customer.name='Contraparte posterior'
 state.settings.name='Empresa posterior'
 state.products.find(product=>product.id===invoice.lines[0].productId).sku='SKU-POSTERIOR'
 const details=kind=>recycleEntryDetails(state,actor,state.recycleBin.find(entry=>entry.kind===kind).id,now)
 const invoiceDetails=details('factura-venta'),receiptDetails=details('cobro')
 assert.deepEqual(pdfBytes(await buildCommercialPdf(state,invoiceDetails.entry.operation.documents[0],receiptFonts,invoiceDetails.preview.context)),originalInvoice)
 assert.deepEqual(pdfBytes(await receiptPdf.buildReceiptPdf(receiptDetails.preview.model,receiptFonts)),originalReceipt)
})
test('receipt PDF preserves original mixed collection and supplier payment methods, Unicode labels and exact applications',async()=>{
 const f=receiptFileFixture()
 for(const [document,expected]of [[f.receipt,['RECIBO DE COBRO','Comercio Núñez y Peña SRL','José Colombres 456','CH-TERC-Ñ-001','Titular Núñez de ensayo','CUPÓN-Ñ-003','CERT-IIBB-004','Ingresos Brutos','Tucumán','90,00 ARS','70,00 ARS','20,00 ARS']],[f.payment,['ORDEN DE PAGO','Proveedor Textil Ñandú SA','CH-PROP-002','Propio','CERT-GAN-002','Ganancias','70,00 ARS','60,00 ARS','10,00 ARS']]]){
  const model=receiptPrint.receiptPrintModel(f.state,document.id),doc=await receiptPdf.buildReceiptPdf(model,receiptFonts),text=pdfText(doc)
  for(const value of [...expected,document.number,'CONSTANCIA INTERNA','SIN VALIDEZ FISCAL','Datos conservados al registrar','APLICACIONES ORIGINALES','Operador de ensayo'])assert.ok(text.includes(value),value)
  assert.equal((text.match(/CONSTANCIA INTERNA - SIN VALIDEZ FISCAL/g)||[]).length,doc.getNumberOfPages()*2);assert.ok(!text.includes('afip.gob.ar/fe/qr'));assert.ok(!text.includes('CAE:'))
 }
})
test('receipt PDF remains text-identical after catalogue changes and states current catalogue provenance for legacy records',async()=>{
 const f=receiptFileFixture(),before=receiptPrint.receiptPrintModel(f.state,f.receipt.id),doc=await receiptPdf.buildReceiptPdf(before,receiptFonts),text=pdfText(doc)
 f.customer.name='Nombre posterior de catálogo';f.state.settings.name='Empresa posterior de catálogo';f.state.masters.cards.find(c=>c.id==='visa').name='Marca posterior'
 const after=receiptPrint.receiptPrintModel(f.state,f.receipt.id);assert.deepEqual(after,before);assert.equal(pdfText(await receiptPdf.buildReceiptPdf(after,receiptFonts)),text)
 delete f.receipt.receiptSnapshot;const legacy=receiptPrint.receiptPrintModel(f.state,f.receipt.id),legacyText=pdfText(await receiptPdf.buildReceiptPdf(legacy,receiptFonts));assert.ok(legacyText.includes('Nombre posterior de catálogo'));assert.ok(legacyText.includes('histórico sin datos de impresión conservados'));assert.match(legacyText,/catálogo\s+actual/i);assert.equal(f.receipt.receiptSnapshot,undefined)
})
test('receipt PDF paginates all long references and observations within page bounds without clipping or dropping final content',async()=>{
 const f=receiptFileFixture(),d=f.post({...f.receiptInput,payments:Array.from({length:22},(_,i)=>({method:'Efectivo',amount:100,treasuryId:'caja-principal',reference:`MEDIO-${String(i+1).padStart(2,'0')}-`+'referencia-'.repeat(16)})),allocations:[{documentId:f.invoice.id,amount:1500}],observations:'Detalle sintético Ñandú, José y Peña para comprobar la continuidad de las observaciones. '.repeat(85)+'FIN-OBSERVACIONES-COMPLETAS'}),doc=await receiptPdf.buildReceiptPdf(receiptPrint.receiptPrintModel(f.state,d.id),receiptFonts),text=pdfText(doc)
 assert.ok(doc.getNumberOfPages()>3);assert.ok(text.includes('MEDIO-22-'));assert.ok(text.includes('FIN-OBSERVACIONES-COMPLETAS'));assert.ok(text.includes('22,00 ARS'));assert.ok(text.includes('15,00 ARS'));assert.ok(text.includes('7,00 ARS'))
 const bounds=spawnSync('pdftotext',['-bbox-layout','-','-'],{input:Buffer.from(doc.output('arraybuffer')),maxBuffer:10*1024*1024,timeout:30000});assert.ifError(bounds.error);assert.equal(bounds.status,0)
 const xml=bounds.stdout.toString();const words=[...xml.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g)];assert.ok(words.length>100);for(const m of words){assert.ok(Number(m[1])>=35,'left margin');assert.ok(Number(m[3])<=560,'right margin');assert.ok(Number(m[2])>=10,'top margin');assert.ok(Number(m[4])<=822,'bottom margin')}
})
test('receipt PDF rejects unsupported glyphs explicitly while retaining the complete original text in its model',async()=>{
 const f=receiptFileFixture(),model=receiptPrint.receiptPrintModel(f.state,f.receipt.id);model.document.observations='Texto original con símbolo 🧵 conservado';const before=structuredClone(model);await assert.rejects(()=>receiptPdf.buildReceiptPdf(model,receiptFonts),/no representa el carácter/);assert.deepEqual(model,before)
})

test('account exports include the legal name and SICA legend in XLSX and on each PDF page',async()=>{
 const {accountReportTitle,accountReportFilename,accountStatementLegend}=await import(pathToFileURL(join(dir,'account-statements.mjs')).href)
 const {default:ExcelJS}=await import('exceljs')
 const rows=Array.from({length:85},(_,index)=>({'Comprobante':`PRUEBA-${index}`,'Saldo':'$ 33,25'}))
 const title=accountReportTitle('Comercial Álvarez / Oeste SA'),identity={title,legend:accountStatementLegend}
 assert.equal(accountReportFilename(title),'Cuenta Corriente (Comercial Álvarez Oeste SA)')
 const bytes=await buildXlsx(rows,Object.keys(rows[0]),identity)
 const workbook=new ExcelJS.Workbook()
 await workbook.xlsx.load(bytes.buffer)
 const worksheet=workbook.worksheets[0]
 assert.equal(worksheet.getRow(rows.length+2).getCell(1).value,title)
 assert.equal(worksheet.getRow(rows.length+3).getCell(1).value,accountStatementLegend)
 const pdf=await buildPdf('Cuenta corriente',rows,identity)
 assert.ok(pdf.getNumberOfPages()>1)
 const pages=pdfText(pdf).split('\f').filter(Boolean)
 assert.equal(pages.length,pdf.getNumberOfPages())
 for(const page of pages){
  assert.ok(page.includes(title))
  assert.ok(page.includes(accountStatementLegend))
 }
})

test('bundled catalog workbooks match the import contracts and accept complete rows from the original files',async()=>{
 const {default:ExcelJS}=await import('exceljs')
 const {importTemplateFile,markedImportFields,processImport}=await import(pathToFileURL(join(dir,'imports.mjs')).href)
 const state=initialState()
 for(const id of ['productos','variantes']){
  const spec=importSpecs.find(item=>item.id===id)
  const original=readFileSync(join('public','modelos-importacion',importTemplateFile(spec)))
  const contents=await readXlsx(new File([original],importTemplateFile(spec)))
  assert.deepEqual(contents.headers,importTemplateHeaders(spec))
  assert.equal(contents.rows.length,0)
  const workbook=new ExcelJS.Workbook()
  await workbook.xlsx.load(original)
  const sheet=workbook.worksheets[0]
  if(id==='productos'){
   const line=sheet.addRow(['BASE-01','Artículo de ensayo',0.105,'Textil','','000000047','2','3','','No','','','Sí'])
   line.getCell(3).numFmt='0.0%'
   sheet.addRow(['BASE-MAL','Falta rubro','',''])
  }else{
   sheet.addRow(['BASE-01','BASE-01-M','BASE-01-M-NEG','Variante negra','000000491'])
   sheet.addRow(['BASE-01','BASE-01-XXL','','','001'])
  }
  const populated=await readXlsx(new File([await workbook.xlsx.writeBuffer()],importTemplateFile(spec)))
  const headers=normalizeImportHeaders(spec,populated.headers)
  const required=markedImportFields(spec,populated.headers,headers)
  const rows=populated.rows.map(row=>Object.fromEntries([
   ...headers.map((header,index)=>[header,row[populated.headers[index]]]),['__row',row.__row],
  ]))
  const outcome=processImport(state,spec,rows,'Administrador General',true,required)
  assert.deepEqual(outcome.validRows,[2])
  assert.ok(outcome.errors.every(error=>error.row===3))
  assert.ok(outcome.errors.some(error=>error.field===(id==='productos'?'Rubro':'Descripcion')))
 }
 const mother=state.products.find(item=>item.sku==='BASE-01')
 const child=state.products.find(item=>item.sku==='BASE-01-M')
 const grandchild=state.products.find(item=>item.sku==='BASE-01-M-NEG')
 assert.equal(mother.tax,'10.5')
 assert.equal(mother.barcode,'000000047')
 assert.equal(mother.variants,'Sí')
 assert.equal(state.stockMoves.find(move=>move.productId===mother.id)?.quantity,3)
 assert.equal(child.parent,mother.id)
 assert.equal(grandchild.parent,child.id)
 assert.equal(grandchild.name,'Variante negra')
 assert.equal(grandchild.barcode,'000000491')
 assert.equal(state.products.length,3)
})

test('import reports preserve the actual first sheet, cell, product and reason in a downloadable workbook',async()=>{
 const {default:ExcelJS}=await import('exceljs')
 const {prepareImport,processImport,importErrorRows}=await import(pathToFileURL(join(dir,'imports.mjs')).href)
 const spec=importSpecs.find(item=>item.id==='productos'),s=initialState()
 const input=new ExcelJS.Workbook(),sheet=input.addWorksheet('Catálogo diciembre')
 const headers=importTemplateHeaders(spec)
 // A moved column beyond Z and a blank data row must preserve the physical Excel coordinates.
 const moved=[...headers.filter(k=>k!=='Rubro (O)'),...Array.from({length:10},(_,i)=>'Aux '+i),'Rubro (O)']
 sheet.addRow(moved)
 for(const [n,sku,category] of [[2,'BASE-OK','Textil'],[4,'BASE-MAL','']]){
  const values={'SKU Base (O)':sku,'Descripcion (O)':'Remera '+n,'Rubro (O)':category,'Acepta Stock Negativo (O)':'No','Utiliza variantes Si/No (O)':'Sí'}
  sheet.getRow(n).values=moved.map(header=>values[header]??'')
 }
 input.addWorksheet('Ignorada').addRow(['No pertenece al modelo'])
 const data=prepareImport(spec,await readXlsx(new File([await input.xlsx.writeBuffer()],'catalogo.xlsx')))
 assert.deepEqual(data.errors,[])
 const outcome=processImport(s,spec,data.records,'Administrador General',true,data.markedFields,undefined,data.source)
 assert.deepEqual(outcome.validRows,[2]);assert.deepEqual(s.products.map(item=>item.sku),['BASE-OK'])
 const report=await readXlsx(new File([await buildXlsx(importErrorRows(outcome.errors,spec))],'Errores.xlsx'))
 assert.deepEqual(report.rows,[{__row:'2',Hoja:'Catálogo diciembre',Fila:'4',Columna:'AA',Celda:'AA4',Campo:'Rubro',SKU:'BASE-MAL',Producto:'Remera 4',Motivo:'Campo obligatorio vacío.'}])
})

test('structural import problems produce XLSX-ready diagnostics before any domain write',async()=>{
 const {default:ExcelJS}=await import('exceljs')
 const {prepareImport,importErrorRows}=await import(pathToFileURL(join(dir,'imports.mjs')).href)
 const {XlsxError}=await import(pathToFileURL(join(dir,'files.mjs')).href)
 const spec=importSpecs.find(item=>item.id==='variantes')
 const b=new ExcelJS.Workbook(),sheet=b.addWorksheet('Variantes')
 const read=async()=>readXlsx(new File([await b.xlsx.writeBuffer()],'prueba.xlsx'))
 sheet.addRow(['SKU Madre (O)','Hijo (O)','Hijo (O)','Descripcion (O)'])
 await assert.rejects(read(),e=>e instanceof XlsxError&&importErrorRows(e.issues)[0].Celda==='C1')
 sheet.getCell('C1').value='SKU Hijo'
 const duplicate=prepareImport(spec,await read())
 assert.equal(importErrorRows(duplicate.errors)[0].Celda,'C1')
 sheet.getCell('C1').value='Nieto';sheet.getCell('D1').value='Faltante'
 const absent=prepareImport(spec,await read())
 assert.equal(absent.errors[0].row,1);assert.equal(absent.errors[0].field,'Descripcion')
 assert.equal(absent.records.length,0)
 sheet.getCell('D1').value='Descripcion (O)'
 assert.match(prepareImport(spec,await read()).errors[0].message,/no tiene filas/)
 sheet.getCell('B5').value={formula:'1+2',result:3}
 await assert.rejects(read(),e=>e instanceof XlsxError&&importErrorRows(e.issues)[0].Celda==='B5')
 await assert.rejects(readXlsx(new File(['dañado'],'prueba.xlsx')),/XLSX válido/)
})

test('a formula in an optional cell rejects its row without discarding independent valid rows',async()=>{
 const {default:ExcelJS}=await import('exceljs')
 const {prepareImport,processImport,importErrorRows}=await import(pathToFileURL(join(dir,'imports.mjs')).href)
 const spec=importSpecs.find(item=>item.id==='productos'),state=initialState()
 const b=new ExcelJS.Workbook(),sheet=b.addWorksheet('Catálogo')
 sheet.addRow(importTemplateHeaders(spec))
 sheet.addRow(['MALO','Fórmula en precio','','Textil','','','','','','No','','','No','',''])
 sheet.getCell('O2').value={formula:'1+2',result:3}
 sheet.addRow(['BUENO','Datos correctos','','Textil','','','','','','No','','','No'])
 const data=prepareImport(spec,await readXlsx(new File([await b.xlsx.writeBuffer()],'archivo.xlsx'),{collectCellErrors:true}))
 const preview=processImport(state,spec,data.records,'Administrador General',true,data.markedFields,undefined,JSON.parse(JSON.stringify(data.source)))
 assert.deepEqual(preview.validRows,[3])
 assert.deepEqual(state.products.map(p=>p.sku),['BUENO'])
 const [issue]=importErrorRows(preview.errors,spec)
 assert.equal(issue.Celda,'O2');assert.equal(issue.SKU,'MALO');assert.match(issue.Motivo,/fórmulas/)
})
test('invoice A places discounted row VAT between the rate and the net subtotal, leaving exempt VAT empty',async()=>{
 const {s,request,record}=printFixture('A',3)
 const d=s.documents.find(item=>item.id===request.documentId)
 d.lines=d.lines.map((line,index)=>({...line,description:'Producto '+index,price:100000,discount:10,tax:['21','10.5','Exento'][index]}))
 Object.assign(d,receiptEngine.totals(d.lines,'A'))
 const r=numberedRequest(buildFiscalRequest(s,d.id),record.number)
 for(const doc of [await buildCommercialPdf(s,d,receiptFonts),(await buildFiscalPdf(r,record,undefined,false,receiptFonts)).doc]){
  const result=spawnSync('pdftotext',['-layout','-','-'],{input:Buffer.from(doc.output('arraybuffer')),encoding:'utf8',timeout:20000})
  assert.equal(result.status,0)
  const output=result.stdout.replace(/[ \t]+/g,' ')
  assert.match(output,/Cant\. Código Descripción Precio unit\. Bonif\. IVA Monto IVA Subtotal/)
  assert.match(output,/PRINT-0 .*10 % 21 % \$ 378,00 \$ 1.800,00/)
  assert.match(output,/PRINT-1 .*10 % 10,5 % \$ 189,00 \$ 1.800,00/)
  assert.match(output,/PRINT-2 .*10 % Exento \$ 1.800,00/)
  assert.match(output,/TOTAL \$ 5.967,00/)
 }
})
