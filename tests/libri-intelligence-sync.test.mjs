import test from 'node:test';
import assert from 'node:assert/strict';
import {assertReadOnly,readOnlyD1,assertPrivateFile,main,classifyTheme,operationalBriefingState,summarizeBriefings,serviceBriefingState} from '../scripts/libri-intelligence-sync.mjs';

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
 sqlite.prepare("INSERT INTO v2_briefings(order_id,schema_version,data_json) VALUES(?,?,?)").run(order,'test',JSON.stringify({theme_or_style:'Safari',address:'FICTITIOUS PRIVATE ADDRESS',private_photo_authorization:'sim'}));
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
 const serialized=JSON.stringify(snap);
 for(const privateText of ['FICTITIOUS PRIVATE NAME','00000000000','private@example.invalid','private-test-token','FICTITIOUS CHILD','FICTITIOUS PRIVATE ADDRESS','private-preview-key','PRIVATE APPROVAL EVIDENCE','PRIVATE_UNKNOWN_PRODUCT'])assert.ok(!serialized.includes(privateText));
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
