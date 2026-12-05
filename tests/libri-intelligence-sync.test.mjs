import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMarketingLayer,parseMarketingEvidence,safeThemeLabel,productIndicators} from '../scripts/libri-marketing-layer.mjs';
import {assertReadOnly,readOnlyD1,assertPrivateFile,main,classifyTheme,operationalBriefingState,summarizeBriefings,serviceBriefingState,buildPrivateCustomerIndex} from '../scripts/libri-intelligence-sync.mjs';

test('only fixed SELECT and read-only WITH are permitted',()=>{
 for(const sql of ["SELECT id FROM orders WHERE id=?","WITH a AS (SELECT 1 AS n) SELECT n FROM a","SELECT 'update' AS action"])assert.doesNotThrow(()=>assertReadOnly(sql));
 for(const sql of ["DELETE FROM orders","UPDATE orders SET x=1","SELECT 1; DROP TABLE orders","WITH x AS (SELECT 1) DELETE FROM orders","PRAGMA table_info(orders)","SELECT 1 -- comment","ATTACH DATABASE 'x' AS other"])assert.throws(()=>assertReadOnly(sql));
});
test('D1 adapter binds parameters and exposes no write method',async()=>{
 let calls=0;
 const db=readOnlyD1({account:'a'.repeat(32),database:'00000000-0000-0000-0000-000000000000',token:'fake',request:async(url,opts)=>{
  calls++;assert.match(url,/^https:\/\/api\.cloudflare\.com\//);assert.equal(opts.redirect,'error');
  assert.deepEqual(JSON.parse(opts.body),{sql:'SELECT id FROM orders WHERE id=?',params:[7]});
  return new Response(JSON.stringify({success:true,result:[{success:true,meta:{rows_read:1},results:[{id:7}]}]}));
 }});
 const stmt=db.prepare('SELECT id FROM orders WHERE id=?').bind(7);
 assert.equal(stmt.run,undefined);assert.deepEqual(await stmt.first(),{id:7});
 assert.throws(()=>db.prepare('DELETE FROM orders'));assert.equal(calls,1);
});
test('D1 adapter refuses missing metadata and excessive row reads',async()=>{
 for(const meta of [{},{rows_read:6}]){
  const db=readOnlyD1({account:'a'.repeat(32),database:'00000000-0000-0000-0000-000000000000',token:'fake',maxReads:5,request:async()=>new Response(JSON.stringify({success:true,result:[{success:true,meta,results:[]}]}))});
  await assert.rejects(db.prepare('SELECT 1').all());
 }
});
test('Drive destination must be owner-only, app-marked and private',()=>{
 const good={trashed:false,shared:false,ownedByMe:true,mimeType:'text/plain',appProperties:{libriIntelligence:'libri-intelligence-v1'},permissions:[{type:'user',role:'owner'}]};
 assert.doesNotThrow(()=>assertPrivateFile(good));
 for(const x of [{shared:true},{driveId:'drive'},{permissions:undefined},{permissions:[...good.permissions,{type:'anyone',role:'reader'}]},{appProperties:{}},{ownedByMe:false},{mimeType:'application/json'}])assert.throws(()=>assertPrivateFile({...good,...x}));
});
test('disabled mode does not require secrets or network; live mode fails closed',async()=>{
 await main({});
 await assert.rejects(main({LIBRI_INTELLIGENCE_MODE:'live'}),/Configuração Google/);
 await assert.rejects(main({LIBRI_INTELLIGENCE_MODE:'live',LIBRI_GOOGLE_CLIENT_ID:'fake',LIBRI_GOOGLE_CLIENT_SECRET:'fake',LIBRI_GOOGLE_REFRESH_TOKEN:'fake'}),/Produção desativada/);
});

test('migrated SQLite fixture produces a redacted, read-only snapshot',async()=>{
 const {database,day}=await import('./helpers.mjs');
 const {buildSnapshot}=await import('../scripts/libri-intelligence-sync.mjs');
 const {sqlite}=database();
 const now=new Date(), today=day(0);
 const customer=Number(sqlite.prepare("INSERT INTO v2_customers(name,whatsapp,email) VALUES(?,?,?)").run('FICTITIOUS PRIVATE NAME','00000000000','private@example.invalid').lastInsertRowid);
 const order=Number(sqlite.prepare("INSERT INTO v2_orders(order_code,public_token,customer_id,event_type,honoree_display_name,event_date,status,briefing_status) VALUES(?,?,?,?,?,?,?,?)").run('LIBRI-999999','private-test-token',customer,'birthday','FICTITIOUS CHILD',today,'finalized','completed').lastInsertRowid);
 sqlite.prepare("INSERT INTO v2_order_pricing(order_id,total_cents,payment_method,deposit_cents) VALUES(?,?,?,?)").run(order,15000,'pix',15000);
 sqlite.prepare("INSERT INTO v2_payments(order_id,provider,payment_type,method,status,amount_cents,paid_at) VALUES(?,?,?,?,?,?,?)").run(order,'direct_pix','full_payment','pix','approved',15000,now.toISOString());
 sqlite.prepare("INSERT INTO v2_briefings(order_id,schema_version,data_json) VALUES(?,?,?)").run(order,'test',JSON.stringify({theme_or_style:'Safari',age:5,event_time:'17:30',address:'FICTITIOUS PRIVATE ADDRESS',private_photo_authorization:'sim'}));
 const approval=now.toISOString();
 const preview=Number(sqlite.prepare("INSERT INTO v2_previews(order_id,version_number,media_type,preview_r2_key,status,expires_at) VALUES(?,1,'image','private-preview-key','approved',?)").run(order,approval).lastInsertRowid);
 sqlite.prepare("INSERT INTO v2_preview_approvals(preview_id,order_id,approved_at,evidence_json) VALUES(?,?,?,?)").run(preview,order,approval,JSON.stringify({private:'PRIVATE APPROVAL EVIDENCE'}));
 const costProduct=sqlite.prepare("SELECT code FROM v2_products ORDER BY code LIMIT 1").get()?.code;
 if(costProduct)sqlite.prepare("INSERT INTO v2_settings(key,value) VALUES('production_costs_json',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify({[costProduct]:1200,PRIVATE_UNKNOWN_PRODUCT:999}));
 const db=readOnlyD1({account:'a'.repeat(32),database:'00000000-0000-0000-0000-000000000000',token:'fake',request:async(_url,opts)=>{
  const {sql,params}=JSON.parse(opts.body);assertReadOnly(sql);
  return Response.json({success:true,result:[{success:true,meta:{rows_read:1},results:sqlite.prepare(sql).all(...params)}]});
 }});
 const snap=await buildSnapshot(db,{now,salt:'test-key-'.repeat(5)});
 const exported=snap.orders.find(o=>o.order_code==='LIBRI-999999');
 assert.ok(exported);assert.equal(exported.theme,'safari');assert.equal(exported.theme_status,'classified');assert.equal(exported.original_payment_evidence,'approved_receipt_recorded');assert.equal(exported.original_payment_status,'fully_paid');assert.equal(exported.operational_briefing_status,'closed');assert.equal(exported.paid_awaiting_briefing,false);assert.equal(snap.reconciliation.paid_briefing_not_completed,0);
 assert.equal(exported.original_total_cents,15000);assert.equal(exported.legacy_latest_preview_approved_at,approval);assert.equal(exported.first_confirmed_original_payment_at,approval);assert.equal(exported.portfolio_eligibility,false);
 assert.equal(exported.portfolio_permission,'unverified');assert.equal(exported.customer_ref.length,24);
 assert.match(snap.finance.current_month,/RELATÓRIO COMERCIAL/);
 assert.equal(snap.reconciliation.current_month.created_total,1);
 assert.equal(snap.reconciliation.current_month.in_snapshot_window,1);
 assert.equal(snap.capacity.length,30);
 assert.ok(snap.capacity.every(d=>['explicit_day','configured_default','system_default'].includes(d.capacity_source)));
 assert.ok(snap.capacity.every(d=>Number.isSafeInteger(d.free_units)));
 assert.equal(snap.funnel_coverage.channel_attribution,'not_available');
 assert.equal(snap.configured_product_costs.basis,'current_admin_standard_estimates_not_actual_costs');
 if(costProduct)assert.equal(snap.configured_product_costs.products.find(p=>p.product===costProduct)?.configured_unit_cost_cents,1200);
 const m=snap.marketing.orders.find(o=>o.order_code==='LIBRI-999999');
 assert.equal(m.theme_exact,'Safari');assert.equal(m.celebrated_age,5);assert.equal(m.event_time,'17:30');
 assert.equal(m.delivery_status,'legacy_finalized');assert.equal(m.authorization.publication_eligible,false);
 assert.equal(m.materials.private_folder_id,null);assert.equal(m.publication_history.status,'unknown');
 assert.equal(snap.marketing.orders.length,snap.orders.length);
 assert.equal(snap.marketing.event_calendar.upcoming.events[0].order_code,'LIBRI-999999');
 const identity=snap.private_customer_matching;
 assert.equal(identity.customers.length,1);
 assert.deepEqual(identity.customers[0],{customer_ref:exported.customer_ref,customer_name:'FICTITIOUS PRIVATE NAME',instagram_handle:null,order_codes:['LIBRI-999999'],name_status:'recorded_unverified_identity',match_status:'not_matched'});
 assert.ok(!JSON.stringify(snap.orders).includes('FICTITIOUS PRIVATE NAME'));
 assert.ok(!JSON.stringify(snap.marketing).includes('FICTITIOUS PRIVATE NAME'));
 const {private_customer_matching,...withoutIdentity}=snap;
 const serialized=JSON.stringify(withoutIdentity);
 for(const privateText of ['FICTITIOUS PRIVATE NAME','00000000000','private@example.invalid','private-test-token','FICTITIOUS CHILD','FICTITIOUS PRIVATE ADDRESS','private-preview-key','PRIVATE APPROVAL EVIDENCE','PRIVATE_UNKNOWN_PRODUCT'])assert.ok(!serialized.includes(privateText));
 for(const privateText of ['00000000000','private@example.invalid','private-test-token','FICTITIOUS CHILD','FICTITIOUS PRIVATE ADDRESS','private-preview-key','PRIVATE APPROVAL EVIDENCE'])assert.ok(!JSON.stringify(identity).includes(privateText));
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM v2_payments WHERE order_id=?').get(order).n,1);
 sqlite.close();
});

test('validation mode reads migrated D1 and private Drive metadata without any upload',async()=>{
 const {database}=await import('./helpers.mjs');
 const {sqlite}=database();
 const file={id:'fake-file',trashed:false,shared:false,ownedByMe:true,mimeType:'text/plain',appProperties:{libriIntelligence:'libri-intelligence-v1'},permissions:[{type:'user',role:'owner'}]};
 const env={LIBRI_INTELLIGENCE_MODE:'validate',LIBRI_GOOGLE_CLIENT_ID:'fake',LIBRI_GOOGLE_CLIENT_SECRET:'fake',LIBRI_GOOGLE_REFRESH_TOKEN:'fake',LIBRI_CF_ACCOUNT_ID:'a'.repeat(32),LIBRI_CF_DATABASE_ID:'00000000-0000-0000-0000-000000000000',LIBRI_CF_D1_READ_TOKEN:'fake',LIBRI_CUSTOMER_PSEUDONYM_KEY:'test-key-'.repeat(5)};
 let queries=0;
 const request=async(url,opts)=>{
  if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'fake',scope:'https://www.googleapis.com/auth/drive.file'});
  if(url.startsWith('https://www.googleapis.com/drive/v3/files')){
   assert.equal(opts.method??'GET','GET');
   return Response.json(url.includes('/fake-file?')?file:{files:[file]});
  }
  assert.match(url,/^https:\/\/api\.cloudflare\.com\//);
  const {sql,params}=JSON.parse(opts.body);assertReadOnly(sql);queries++;
  return Response.json({success:true,result:[{success:true,meta:{rows_read:1},results:sqlite.prepare(sql).all(...params)}]});
 };
 try{
  await main(env,{request});assert.ok(queries>5);
  const unsafe=async(url,opts)=>url==='https://oauth2.googleapis.com/token'?Response.json({access_token:'fake',scope:'https://www.googleapis.com/auth/drive'}):request(url,opts);
  await assert.rejects(main(env,{request:unsafe}),/Escopo OAuth não exclusivo/);
  const before=queries;
  const shared=async(url,opts)=>url.includes('/fake-file?')?Response.json({...file,shared:true}):request(url,opts);
  await assert.rejects(main(env,{request:shared}),/Arquivo não é privado/);
  assert.equal(queries,before);
 }finally{sqlite.close();}
});

test('theme classification only returns fixed categories, never private free text',()=>{
 assert.deepEqual(classifyTheme('Festa da FICTITIOUS PRIVATE NAME - Rei Leão'),{theme:'rei leão',theme_status:'classified'});
 assert.deepEqual(classifyTheme('Jardim Encantado'),{theme:'jardim encantado',theme_status:'classified'});
 assert.deepEqual(classifyTheme('F1','Fórmula 1'),{theme:'fórmula 1',theme_status:'classified'});
 assert.deepEqual(classifyTheme('Safari','Cinderela'),{theme:null,theme_status:'ambiguous'});
 assert.deepEqual(classifyTheme('FICTITIOUS PRIVATE NAME 123'),{theme:null,theme_status:'unclassified'});
 assert.deepEqual(classifyTheme(null,' '),{theme:null,theme_status:'missing'});
});

test('briefing backlog excludes closed and advanced orders, uses individual active services',()=>{
 const paid={approved_receipts:1,status:'briefing_pending',briefing_status:'available'};
 const pending={production_status:'pending',briefing_status:'available'};
 const delivered={production_status:'delivered',briefing_status:'available'};
 const cases=[
  [{...paid,status:'finalized'},[],'closed'],
  [{...paid,briefing_status:'in_progress'},[],'awaiting_briefing'],
  [{...paid,status:'in_production'},[],'advanced_production'],
  [{...paid,modular:1},[delivered],'closed'],
  [{...paid,modular:1},[{...delivered,briefing_status:'completed'}],'closed'],
  [{...paid,modular:1},[pending],'awaiting_briefing'],
  [{...paid,modular:1,briefing_status:'completed'},[delivered,pending],'awaiting_briefing'],
  [{...paid,modular:1},[{...pending,production_status:'cancelled'}],'closed'],
  [{...paid,modular:1},[],'unknown'],
  [{...paid,modular:1},[{...pending,briefing_status:'locked'}],'locked'],
  [{...paid,modular:1,cancellation:'pending'},[pending],'closed'],
  [{...paid,modular:1},[{...pending,briefing_status:'completed'}],'completed']
 ];
 for(const [order,services,expected] of cases)assert.equal(operationalBriefingState(order,services),expected);
 const orders=cases.map(([o],i)=>({...o,id:i+1,order_code:'TEST-'+(i+1)}));
 const services=cases.flatMap(([,s],i)=>s.map(x=>({...x,order_id:i+1})));
 const summary=summarizeBriefings(orders,services);
 assert.equal(summary.paid_briefing_not_completed,3);
 assert.deepEqual(summary.paid_briefing_pending_order_codes,['TEST-2','TEST-6','TEST-7']);
 assert.equal(summarizeBriefings([{...orders[1],approved_receipts:0}],[]).paid_briefing_not_completed,0);
 assert.equal(serviceBriefingState({...pending,delivered_at:'2026-01-01T00:00:00Z'}),'closed');
});

test('marketing calendar covers 05, 06 and 07 December without treating cancelled or scheduled events as realized',()=>{
 const base={version:'V2',order_status:'finalized',services:[],event_type:'birthday',theme:null,operational_briefing_status:'closed',paid_awaiting_briefing:false};
 const orders=[['MOCK-05','2026-12-05'],['MOCK-06','2026-12-06'],['MOCK-07','2026-12-07'],['MOCK-CANCEL','2026-12-05'],['MOCK-RECENT','2026-12-04']].map(([order_code,event_date])=>({...base,order_code,event_date,order_status:order_code==='MOCK-CANCEL'?'cancelled':'finalized'}));
 const rawOrders=orders.map((o,i)=>({id:i+1,order_code:o.order_code,legacy_theme:'Meninas Superpoderosas',legacy_age:4,legacy_time:'18:00',private_honoree:'FICTITIOUS PRIVATE NAME',source:'manual_whatsapp'}));
 const evidence=parseMarketingEvidence({schema:'libri-marketing-evidence-v1',orders:[{order_code:'MOCK-05',final_material_folder_id:'FOLDER_TEST',permission:{status:'granted',scopes:['instagram_feed'],evidence_ref:'REF_TEST',recorded_at:'2026-12-04T20:00:00-03:00'},publications:[{status:'published',post_id:'MOCKPOST',published_at:'2026-12-04T19:00:00-03:00',platform:'instagram',format:'reel'}]},{order_code:'MOCK-06',final_material_folder_id:'UNVERIFIED_FOLDER'}]});
 const args={orders,rawOrders,rawItems:[],capacity:[],finance:{},today:'2026-12-05',classifyTheme:()=>({theme:null}),evidence,privateFolderIds:new Set(['FOLDER_TEST'])};
 const result=buildMarketingLayer(args);
 assert.deepEqual(result.event_calendar.upcoming.events.map(x=>x.order_code),['MOCK-05','MOCK-06','MOCK-07']);
 assert.deepEqual(result.event_calendar.recent.events.map(x=>x.order_code),['MOCK-RECENT']);
 const first=result.orders[0];assert.equal(first.theme_exact,'Meninas Superpoderosas');assert.equal(first.theme_category,null);
 assert.equal(first.celebrated_age,4);assert.equal(first.event_time,'18:00');
 assert.equal(first.materials.private_folder_id,'FOLDER_TEST');assert.equal(result.orders[1].materials.private_folder_id,null);
 assert.equal(first.publication_history.items[0].post_id,'MOCKPOST');assert.equal(result.orders[2].publication_history.status,'unknown');
 assert.equal(first.authorization.status,'documented_grant_pending_verification');assert.equal(first.authorization.publication_eligible,false);
 assert.equal(first.sales_origin.marketing_channel,null);assert.equal(first.sales_origin.registration_source,'manual_whatsapp');
 assert.ok(result.event_calendar.upcoming.events.every(x=>x.publication_eligible===false));
 assert.throws(()=>parseMarketingEvidence({schema:'libri-marketing-evidence-v1',orders:[{order_code:'MOCK-05'},{order_code:'MOCK-05'}]}));
});
test('marketing projection withholds names, contact data, conflicting fields and non-explicit evidence',()=>{
 assert.equal(safeThemeLabel('Safari da FICTITIOUS PRIVATE NAME',['FICTITIOUS PRIVATE NAME']),null);
 assert.equal(safeThemeLabel('Safari 61999999999'),null);
 assert.equal(safeThemeLabel('Safari https://example.invalid'),null);
 assert.equal(safeThemeLabel('Enviar foto para cliente'),null);
 assert.equal(safeThemeLabel('Meninas Superpoderosas'), 'Meninas Superpoderosas');
 const row={order_code:'TEST',version:'V3',order_status:'briefing_pending',event_type:'birthday',event_date:'2026-12-05',services:[{production_status:'delivered',delivered_at:'2026-12-04T19:00:00Z'},{production_status:'pending',delivered_at:null}]};
 const result=buildMarketingLayer({orders:[row],rawOrders:[{order_code:'TEST',shared_theme:'Safari',legacy_theme:'Cinderela',shared_age:4,legacy_age:5,shared_time:'19:00',legacy_time:'20:00'}],rawItems:[],capacity:[],finance:{},today:'2026-12-05',classifyTheme:()=>({theme:null})});
 const out=result.orders[0];assert.equal(out.theme_exact,null);assert.equal(out.theme_status,'conflict');assert.equal(out.celebrated_age,null);assert.equal(out.event_time,null);
 assert.equal(out.delivery_status,'partially_delivered');assert.equal(out.authorization.status,'unverified');assert.equal(out.publication_history.status,'unknown');
});

test('official per-product indicators keep contractual allocation, cents and no-sales semantics',()=>{
 const report=['PRODUTOS CONTRATADOS (primeiro pagamento no período)','Produto A: 2 contratação(ões) | R$ 1.234,50','Produto B: 1 contratação(ões) | R$ 99,90','','ADICIONAIS E COMPLEMENTOS'].join('\n');
 const p=productIndicators(report);
 assert.equal(p.status,'official_report');assert.deepEqual(p.products,[{product_name:'Produto A',contracts:2,contracted_cents:123450,average_contract_cents:61725},{product_name:'Produto B',contracts:1,contracted_cents:9990,average_contract_cents:9990}]);
 assert.equal(productIndicators('bad').status,'unavailable');
 assert.deepEqual(productIndicators(['PRODUTOS CONTRATADOS (primeiro pagamento no período)','Sem contratações registradas.','ADICIONAIS E COMPLEMENTOS'].join('\n')).products,[]);
});
test('authorized private evidence and snapshot round-trip using only simulated Drive',async()=>{
 const {database}=await import('./helpers.mjs');
 const {sqlite}=database();
 const dest={id:'mock-destination',trashed:false,shared:false,ownedByMe:true,mimeType:'text/plain',appProperties:{libriIntelligence:'libri-intelligence-v1'},permissions:[{type:'user',role:'owner'}]};
 const source={...dest,id:'mock-source',appProperties:{libriMarketingEvidence:'libri-marketing-evidence-v1'}};
 const privateFolder={...dest,id:'mock-folder',mimeType:'application/vnd.google-apps.folder'};
 const evidence={schema:'libri-marketing-evidence-v1',orders:[{order_code:'MOCK-05',final_material_folder_id:'mock-folder'},{order_code:'MOCK-06',final_material_folder_id:'mock-shared-folder'}]};
 const env={LIBRI_INTELLIGENCE_MODE:'live',LIBRI_INTELLIGENCE_ENABLED:'true',LIBRI_MARKETING_EVIDENCE_FILE_ID:source.id,LIBRI_GOOGLE_CLIENT_ID:'fake',LIBRI_GOOGLE_CLIENT_SECRET:'fake',LIBRI_GOOGLE_REFRESH_TOKEN:'fake',LIBRI_CF_ACCOUNT_ID:'a'.repeat(32),LIBRI_CF_DATABASE_ID:'00000000-0000-0000-0000-000000000000',LIBRI_CF_D1_READ_TOKEN:'fake',LIBRI_CUSTOMER_PSEUDONYM_KEY:'test-key-'.repeat(5)};
 let uploads=0,uploaded='',corrupt=false,sourceShared=false;
 const request=async(url,opts)=>{
  if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'fake',scope:'https://www.googleapis.com/auth/drive.file'});
  if(url.startsWith('https://www.googleapis.com/upload/drive/v3/files/')){
   assert.equal(opts.method,'PATCH');assert.match(url,/mock-destination/);uploads++;uploaded=opts.body;return Response.json({id:dest.id});
  }
  if(url.startsWith('https://www.googleapis.com/drive/v3/files')){
   assert.equal(opts.method??'GET','GET');
   if(url.includes('/mock-source?alt=media'))return Response.json(evidence);
   if(url.includes('/mock-source?'))return Response.json({...source,shared:sourceShared});
   if(url.includes('/mock-folder?'))return Response.json(privateFolder);
   if(url.includes('/mock-shared-folder?'))return Response.json({...privateFolder,shared:true});
   if(url.includes('/mock-destination?alt=media'))return new Response(corrupt?'tampered':uploaded);
   if(url.includes('/mock-destination?'))return Response.json(dest);
   return Response.json({files:[dest]});
  }
  assert.match(url,/^https:\/\/api\.cloudflare\.com\//);
  const {sql,params}=JSON.parse(opts.body);assertReadOnly(sql);
  return Response.json({success:true,result:[{success:true,meta:{rows_read:1},results:sqlite.prepare(sql).all(...params)}]});
 };
 try{
  await main({...env,LIBRI_INTELLIGENCE_MODE:'validate'},{request});
  assert.equal(uploads,0);
  await main(env,{request});assert.equal(uploads,1);
  assert.equal(JSON.parse(uploaded).marketing.coverage.evidence_source,'structured_evidence_connected');
  corrupt=true;await assert.rejects(main(env,{request}),/Leitura de confirmação falhou/);
  const before=uploads;sourceShared=true;
  await assert.rejects(main(env,{request}),/Fonte de marketing não privada/);assert.equal(uploads,before);
 }finally{sqlite.close();}
});

test('private purchaser index deduplicates by stable customer reference and flags homonyms without inferring Instagram',()=>{
 const rawOrders=[
 {order_code:'MOCK-A',private_customer:'  Ána   Silva  ',private_honoree:'CHILD A',email:'private@example.invalid'},
 {order_code:'MOCK-B',private_customer:'Ána Silva',private_honoree:'CHILD B'},
 {order_code:'MOCK-C',private_customer:'Ana Silva',private_honoree:'CHILD C'},
 {order_code:'MOCK-D',private_customer:'contact@example.invalid'},
 {order_code:'MOCK-E',private_customer:'11999999999'},
 {order_code:'MOCK-F',private_customer:null},
 {order_code:'MOCK-G',private_customer:'Ana Souza'},
 {order_code:'MOCK-H',private_customer:'Different Name'}
 ];
 const refs=['REF-A','REF-A','REF-B','REF-C','REF-D','REF-E','REF-F','REF-F'];
 const orders=rawOrders.map((r,i)=>({order_code:r.order_code,customer_ref:refs[i]}));
 const result=buildPrivateCustomerIndex(rawOrders,orders);
 assert.equal(result.customers.length,6);
 assert.deepEqual(result.customers[0].order_codes,['MOCK-A','MOCK-B']);
 assert.equal(result.customers[0].customer_name,'Ána Silva');
 assert.equal(result.customers[0].name_status,'homonym_review');
 assert.equal(result.customers[1].name_status,'homonym_review');
 assert.ok(result.customers.slice(2).every(x=>x.customer_name===null&&x.name_status==='missing_or_withheld'));
 assert.ok(result.customers.every(x=>x.instagram_handle===null&&x.match_status==='not_matched'));
 const json=JSON.stringify(result);
 for(const value of ['CHILD A','CHILD B','private@example.invalid','contact@example.invalid','11999999999'])assert.ok(!json.includes(value));
});
