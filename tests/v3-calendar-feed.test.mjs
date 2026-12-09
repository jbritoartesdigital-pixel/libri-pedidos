import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers.mjs';
import {buildCalendarFeed,calendarFeedStatus,rotateCalendarFeed,revokeCalendarFeed,serveCalendarFeed} from '../src/lib/v3-calendar-feed.js';
test('calendar export has stable ids, exclusive end dates and no customer names',()=>{
 const rows=[{code:'LIBRI-1',day:'2026-12-31',kind:'delivery',family:'convite',name:'NOME-SIGILOSO-TESTE'},{code:'LIBRI-1',day:'2026-12-31',kind:'delivery',family:'convite'},{code:'LIBRI-2',day:'2026-02-30',kind:'party'}];
 const result=buildCalendarFeed(rows,new Date('2026-12-09T00:00:00Z'));
 assert.match(result,/DTEND;VALUE=DATE:20270101/);assert.equal((result.match(/BEGIN:VEVENT/g)||[]).length,1);assert.doesNotMatch(result,/NOME-SIGILOSO-TESTE/);
});
test('calendar subscription uses a revocable secret, not plaintext storage',async()=>{
 const db=database();assert.equal((await calendarFeedStatus(db)).active,false);
 const a=await rotateCalendarFeed(db);const url=t=>new URL('https://pedidos.libriconvites.com.br/api/v3/calendar/'+t+'.ics');
 const get=t=>serveCalendarFeed(new Request(url(t)),db,url(t));
 assert.equal((await get(a.token)).status,200);assert.notEqual(db.sqlite.prepare('SELECT token_hash FROM v3_calendar_feed').get().token_hash,a.token);
 const b=await rotateCalendarFeed(db);assert.equal((await get(a.token)).status,404);assert.equal((await get(b.token)).status,200);
 await revokeCalendarFeed(db);assert.equal((await get(b.token)).status,404);
});