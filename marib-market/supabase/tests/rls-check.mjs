// اختبار صلاحيات RLS على Postgres محلي (PGlite) بمخطط مطابق مع stubs لـ auth.
// التشغيل: cd supabase/tests && npm install && node rls-check.mjs
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const db = new PGlite();
await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key, phone text, raw_user_meta_data jsonb default '{}'::jsonb);
  create role authenticated; create role anon;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create publication supabase_realtime;
`);
await db.exec(fs.readFileSync(path.join(here, '../migrations/0001_init_schema.sql'),'utf8').replace('create extension if not exists pgcrypto;',''));
await db.exec(`grant usage on schema public to authenticated, anon; grant all on all tables in schema public to authenticated, anon; grant execute on all functions in schema public to authenticated, anon;`);
const A='11111111-1111-1111-1111-111111111111', B='22222222-2222-2222-2222-222222222222', ADM='33333333-3333-3333-3333-333333333333';
await db.exec(`insert into auth.users(id) values ('${A}'),('${B}'),('${ADM}');`);
await db.exec(`alter table public.profiles disable trigger profiles_guard_role; update public.profiles set role='admin' where id='${ADM}'; update public.profiles set role='shop_owner' where id='${B}'; alter table public.profiles enable trigger profiles_guard_role;`);
const as = async (uid, q) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false);`);
  try { const r = await db.query(q); await db.exec('reset role'); return {ok:true, rows:r.rows}; }
  catch(e){ await db.exec('reset role'); return {ok:false, err:e.message}; }
};
const cat = (await db.query("select id from public.categories limit 1")).rows[0].id;
// 1) customer tries to become shop_owner
const r1 = await as(A, `update public.profiles set role='admin' where id='${A}' returning role`);
console.log('  result:', r1.ok ? 'UPDATED (BAD)' : 'blocked: '+r1.err);
// 2) customer (A) creates shop -> should be denied (role not shop_owner)
const r2 = await as(A, `insert into public.shops(owner_id,category_id,name,phone) values ('${A}','${cat}','x','1') returning status`);
console.log('2 customer insert shop:', r2.ok ? 'allowed (BAD?)' : 'denied: '+r2.err);
// 3) shop owner B inserts shop; forced pending even if they try approved
const r3 = await as(B, `insert into public.shops(owner_id,category_id,name,phone,status) values ('${B}','${cat}','Shop1','777','approved') returning status`);
console.log('3 owner insert approved-attempt:', r3.ok ? 'status='+r3.rows[0].status : 'err '+r3.err);
const shopId = (await db.query(`select id from public.shops where owner_id='${B}'`)).rows[0].id;
// 4) owner tries to self-approve
const r4 = await as(B, `update public.shops set status='approved' where id='${shopId}' returning status`);
console.log('4 owner self-approve:', r4.ok ? 'UPDATED (BAD)' : 'blocked: '+r4.err);
// 5) admin approves
const r5 = await as(ADM, `update public.shops set status='approved' where id='${shopId}' returning status`);
console.log('5 admin approve:', r5.ok ? 'status='+r5.rows[0].status : 'err '+r5.err);
// 6) public (customer) sees approved shop; sees nothing pending
await db.exec(`insert into public.shops(owner_id,category_id,name,phone) values ('${B}','${cat}','Pending1','888');`);
const r6 = await as(A, `select name from public.shops order by name`);
console.log('6 customer sees shops:', r6.ok ? JSON.stringify(r6.rows.map(x=>x.name)) : 'err '+r6.err);
// 7) customer places order + item, owner sees it, other customer does not
const o = await as(A, `insert into public.orders(customer_id,delivery_method,status,total) values ('${A}','pickup','new',0) returning id`);
console.log('7a customer creates order:', o.ok ? 'ok' : 'err '+o.err);
const oid = o.rows?.[0]?.id;
const p = await db.query(`insert into public.products(shop_id,name,price,quantity) values ('${shopId}','P',10,5) returning id`);
const pid = p.rows[0].id;
const it = await as(A, `insert into public.order_items(order_id,shop_id,product_id,name,unit_price,quantity) values ('${oid}','${shopId}','${pid}','P',10,1) returning id`);
console.log('7b customer adds item:', it.ok ? 'ok' : 'err '+it.err);
const ownerSees = await as(B, `select id from public.orders`);
console.log('7c owner sees orders:', ownerSees.ok ? ownerSees.rows.length : 'err '+ownerSees.err);
const other = await as('44444444-4444-4444-4444-444444444444', `select id from public.orders`);
console.log('7d stranger sees orders:', other.ok ? other.rows.length+' (expect 0)' : 'err '+other.err);
// 8) stock auto-sync
const stock = await db.query(`update public.products set quantity=0 where id='${pid}' returning stock`);
console.log('8 stock auto-sync:', stock.rows[0].stock);
