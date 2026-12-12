const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyzeExtra, scanSecrets, scanOpenAccess, extraPrompt, deliveryOf } = require('./dist/extra.js');

// 가짜 키는 실행할 때 조립합니다. 저장소에 진짜처럼 보이는 키 문자열을 남기지 않기 위해서입니다.
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = role => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'supabase', ref: 'demoref0123', role, iat: 1700000000 })}.${'s1gN4tur3'.repeat(5)}`;
const fakeOpenAi = ['sk', 'proj', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'].join('-');
const fakeStripe = ['sk', 'live', '9Zy8Xw7Vu6Ts5Rq4Po3Nm2Lk1'].join('_');
const file = (path, content) => ({ path, content });

test('service_role JWT in a browser file is exposed, anon JWT is not', () => {
  const found = scanSecrets([
    file('src/components/Admin.jsx', `'use client';\nconst supabase = createClient(URL, "${jwt('service_role')}");`),
    file('src/lib/public.js', `export const anonKey = "${jwt('anon')}";`),
  ]);
  assert.equal(found.length, 1);
  assert.equal(found[0].id, 'supabase-service-role');
  assert.equal(found[0].where, 'browser');
  assert.equal(found[0].line, 2);
  assert.ok(!found[0].masked.includes(jwt('service_role').slice(10)), 'value is masked');
});

test('public env prefix with a secret name is flagged; publishable names are not', () => {
  const found = scanSecrets([file('src/ai.js', [
    'const key = import.meta.env.VITE_OPENAI_API_KEY;',
    'const url = process.env.NEXT_PUBLIC_SUPABASE_URL;',
    'const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;',
    'const admin = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;',
  ].join('\n'))]);
  assert.deepEqual(found.map(item => [item.id, item.line]), [['public-env', 1], ['public-env', 4]]);
  assert.ok(found.every(item => item.where === 'browser'));
});

test('server-side hard-coded keys count as repo exposure; placeholders, publishable keys and tests are skipped', () => {
  const found = scanSecrets([
    file('api/chat.js', `import fs from 'fs';\nconst openai = new OpenAI({ apiKey: "${fakeOpenAi}" });\nconst stripe = Stripe("${fakeStripe}");`),
    file('src/config.js', 'export const apiKey = "your-api-key-here-0000000000";\nconst RECORD_KEY = "sb_publishable_8wzrtT95fxYEVuKHiTr1IQ";'),
    file('api/chat.test.js', `const apiKey = "${fakeOpenAi}";`),
    file('server/db.js', 'const url = "postgres://postgres:postgres@localhost:5432/app";'),
  ]);
  assert.deepEqual(found.map(item => [item.path, item.id, item.where]), [
    ['api/chat.js', 'openai', 'repo'], ['api/chat.js', 'stripe', 'repo'],
  ]);
});

test('delivery guess separates browser and server files', () => {
  assert.equal(deliveryOf('src/page.html', ''), 'browser');
  assert.equal(deliveryOf('app/dashboard/page.tsx', "'use client';"), 'browser');
  assert.equal(deliveryOf('pages/api/users.js', ''), 'server');
  assert.equal(deliveryOf('src/lib/x.js', "import express from 'express';"), 'server');
  assert.equal(deliveryOf('src/lib/x.js', 'export const a = 1;'), 'unknown');
});

test('Express GET route reading customers without login is flagged; guarded routes are not', () => {
  const routes = [
    "const router = express.Router();",
    "router.get('/customers', async (req, res) => {",
    "  const rows = await db.query('SELECT name, email, phone FROM customers');",
    "  res.json(rows);",
    "});",
    "router.get('/me', requireAuth, async (req, res) => {",
    "  res.json(await User.findById(req.user.id));",
    "});",
    "router.get('/products', async (req, res) => res.json(await Product.find()));",
  ].join('\n');
  const found = scanOpenAccess([file('server/routes.js', routes)]);
  assert.deepEqual(found.map(item => [item.label, item.line, item.certainty]), [['GET /customers', 2, 'review']]);
});

test('router.use(auth) before routes protects them', () => {
  const found = scanOpenAccess([file('server/routes.js', [
    'router.use(authenticate);',
    "router.get('/users', async (req, res) => res.json(await User.find({}, 'email')));",
  ].join('\n'))]);
  assert.equal(found.length, 0);
});

test('Next.js route handler and Flask view without login are flagged; login_required is not', () => {
  const found = scanOpenAccess([
    file('app/api/orders/route.ts', [
      'export async function GET() {',
      '  const orders = await prisma.order.findMany({ select: { address: true, phone: true } });',
      '  return Response.json(orders);',
      '}',
      'export async function POST(request) { return Response.json({}); }',
    ].join('\n')),
    file('app/views.py', [
      "@app.route('/members')",
      'def members():',
      '    return jsonify([m.email for m in Member.query.all()])',
      '',
      "@app.route('/profile')",
      '@login_required',
      'def profile():',
      '    return jsonify(User.query.get(current_user.id).email)',
    ].join('\n')),
  ]);
  assert.deepEqual(found.map(item => [item.path, item.label]), [
    ['app/api/orders/route.ts', 'GET /api/orders'], ['app/views.py', 'GET /members'],
  ]);
});

test('Supabase table with personal columns and no RLS is flagged; RLS + open policy is flagged as a policy', () => {
  const client = file('src/supabase.js', "import { createClient } from '@supabase/supabase-js';");
  const noRls = file('supabase/migrations/1_init.sql', 'create table public.customers (\n  id bigint primary key,\n  email text,\n  phone text\n);');
  const openPolicy = file('supabase/migrations/1_init.sql', [
    'create table customers (id bigint primary key, email text);',
    'alter table customers enable row level security;',
    'create policy "read all" on customers for select to anon using (true);',
  ].join('\n'));
  const safe = file('supabase/migrations/1_init.sql', [
    'create table customers (id bigint primary key, user_id uuid, email text);',
    'alter table public.customers enable row level security;',
    'create policy "own" on customers for select to authenticated using (auth.uid() = user_id);',
    '-- alter table nothing enable row level security;',
  ].join('\n'));
  assert.deepEqual(scanOpenAccess([client, noRls]).map(item => item.id), ['rls']);
  assert.deepEqual(scanOpenAccess([client, openPolicy]).map(item => [item.id, item.line]), [['policy', 3]]);
  assert.equal(scanOpenAccess([client, safe]).length, 0);
  assert.equal(scanOpenAccess([noRls]).length, 1, 'supabase/ folder alone marks a Supabase project');
  assert.equal(scanOpenAccess([file('db/init.sql', noRls.content)]).length, 0, 'plain Postgres is not judged');
});

test('Firebase rules that allow reading without login are flagged', () => {
  const found = scanOpenAccess([
    file('firestore.rules', "match /users/{id} {\n  allow read, write: if true;\n}\nmatch /me/{id} {\n  allow read: if request.auth != null;\n}"),
    file('database.rules.json', '{ "rules": { ".read": true, ".write": false } }'),
  ]);
  assert.deepEqual(found.map(item => [item.path, item.line]), [['database.rules.json', 1], ['firestore.rules', 2]]);
});

test('prompt never contains the raw key and counts split browser/repo', () => {
  const report = analyzeExtra([
    file('public/app.js', `fetch(url, { headers: { Authorization: "Bearer ${fakeOpenAi}" } });`),
    file('server/pay.js', `import fs from 'fs';\nconst s = "${fakeStripe}";`),
  ]);
  assert.deepEqual(report.counts, { secretBrowser: 1, secretRepo: 1, open: 0 });
  const prompt = extraPrompt([...report.secrets, ...report.open]);
  assert.ok(!prompt.includes(fakeOpenAi) && !prompt.includes(fakeStripe));
  assert.match(prompt, /재발급/);
});
