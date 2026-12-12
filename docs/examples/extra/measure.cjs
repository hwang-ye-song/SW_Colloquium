// 추가 점검(비밀 키 노출 · 로그인 없이 조회) 규칙 측정. AI 호출 없음.
// 사용: node docs/examples/extra/measure.cjs [실제 프로젝트 폴더 …]
// 1) 정답을 먼저 정한 가상 사례(있어야 할 것 / 없어야 할 것)로 잡은 수·놓친 수·잘못 잡은 수를 셉니다.
// 2) 폴더를 주면 그 안의 소스 파일을 같은 규칙으로 점검해 단서 목록을 출력합니다.
// 가짜 키는 실행할 때 조립합니다. 저장소에 진짜처럼 보이는 키 문자열을 남기지 않기 위해서입니다.
const fs = require('fs');
const path = require('path');
const { isSourceFile } = require('../../../dist/privacy.js');
const { analyzeExtra } = require('../../../dist/extra.js');

const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = role => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'supabase', ref: 'demoref0123', role })}.${'s1gN4tur3'.repeat(5)}`;
const k = (...parts) => parts.join('');
const openai = k('sk-', 'proj-', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8');
const anthropic = k('sk-', 'ant-', 'api03-', 'Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2Rr1Qq0');
const stripe = k('sk_', 'live_', '9Zy8Xw7Vu6Ts5Rq4Po3Nm2Lk1');
const github = k('gh', 'p_', 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789');
const aws = k('AK', 'IA', 'Q3EGRT5YHU7IJK9L');
const sbSecret = k('sb_', 'secret_', 'N0tAR3alK3yJustF0rT3sts');

// [이름, 파일들, 있어야 할 단서(check:id:path:line)]
const cases = [
  ['브라우저 컴포넌트의 service_role 키', [['src/components/Admin.jsx', `'use client';\nexport const db = createClient(URL, "${jwt('service_role')}");`]], ['secret:supabase-service-role:src/components/Admin.jsx:2']],
  ['HTML의 OpenAI 키', [['public/index.html', `<script>\nconst key = "${openai}";\n</script>`]], ['secret:openai:public/index.html:2']],
  ['VITE_ 접두사 OpenAI 키', [['src/chat.js', 'const key = import.meta.env.VITE_OPENAI_API_KEY;']], ['secret:public-env:src/chat.js:1']],
  ['NEXT_PUBLIC_ service role', [['src/lib/admin.ts', 'createClient(url, process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY!)']], ['secret:public-env:src/lib/admin.ts:1']],
  ['REACT_APP_ Stripe 비밀', [['src/pay.js', 'const s = process.env.REACT_APP_STRIPE_SECRET_KEY;']], ['secret:public-env:src/pay.js:1']],
  ['서버 코드의 Anthropic 키', [['api/chat.js', `import fs from 'fs';\nconst client = new Anthropic({ apiKey: "${anthropic}" });`]], ['secret:anthropic:api/chat.js:2']],
  ['서버 코드의 Stripe 키', [['server/pay.js', `const stripe = require('stripe')("${stripe}");`]], ['secret:stripe:server/pay.js:1']],
  ['GitHub 토큰', [['scripts/deploy.js', `const token = "${github}";`]], ['secret:github:scripts/deploy.js:1']],
  ['AWS 액세스 키', [['server/s3.js', `const id = "${aws}";`]], ['secret:aws:server/s3.js:1']],
  ['Supabase 비밀 키', [['src/supabase.js', `export const supabase = createClient(url, "${sbSecret}");`]], ['secret:supabase-secret:src/supabase.js:1']],
  ['DB 주소의 비밀번호', [['server/db.js', 'const url = "postgres://app:S3cretPw9x@db.prod-example.net:5432/app";']], ['secret:db-url:server/db.js:1']],
  ['PEM 개인 키', [['server/sign.js', `const pem = "${k('-----BEGIN ', 'PRIVATE KEY-----')}\nMIIEv...";`]], ['secret:private-key:server/sign.js:1']],
  ['이름이 비밀인 무작위 문자열', [['src/config.js', 'export const clientSecret = "q8W2e4R6t8Y0u2I4o6P8a1S3d5F7";']], ['secret:generic:src/config.js:1']],
  ['로그인 없는 Express 고객 목록', [['server/routes.js', "router.get('/customers', async (req, res) => {\n  res.json(await db.query('SELECT name, email, phone FROM customers'));\n});"]], ['open:route:server/routes.js:1']],
  ['로그인 없는 route→controller', [['src/routes/user.route.js', "router\n  .route('/:id')\n  .get(validate(schema), userController.getUser);"]], ['open:route:src/routes/user.route.js:3']],
  ['로그인 없는 Next.js 주문 API', [['app/api/orders/route.ts', 'export async function GET() {\n  return Response.json(await prisma.order.findMany({ select: { address: true } }));\n}']], ['open:route:app/api/orders/route.ts:1']],
  ['로그인 없는 Flask 회원 목록', [['app/views.py', "@app.route('/members')\ndef members():\n    return jsonify([m.email for m in Member.query.all()])"]], ['open:route:app/views.py:1']],
  ['RLS 없는 Supabase 고객 테이블', [['supabase/migrations/1.sql', 'create table customers (\n  id bigint primary key,\n  email text,\n  phone text\n);']], ['open:rls:supabase/migrations/1.sql:1']],
  ['누구나 읽는 Supabase 정책', [['supabase/migrations/1.sql', 'create table profiles (id uuid primary key, phone text);\nalter table profiles enable row level security;\ncreate policy "all" on profiles for select using (true);']], ['open:policy:supabase/migrations/1.sql:3']],
  ['Firestore 누구나 읽기', [['firestore.rules', 'match /users/{id} {\n  allow read: if true;\n}']], ['open:rules:firestore.rules:2']],
  // 아래는 단서가 없어야 하는 사례
  ['anon 키(공개용)', [['src/supabase.js', `export const supabase = createClient(url, "${jwt('anon')}");`]], []],
  ['publishable 키(공개용)', [['src/app.js', "const KEY = 'sb_publishable_8wzrtT95fxYEVuKHiTr1IQ_xe95G0VO';"]], []],
  ['Stripe 공개 키', [['src/pay.js', "const stripe = Stripe('pk_live_51AbCdEfGhIjKlMnOpQrStUv');"]], []],
  ['자리표시 키', [['src/config.js', 'export const apiKey = "your-openai-api-key-here-123";']], []],
  ['서버 환경변수로 읽기', [['api/chat.js', 'const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });']], []],
  ['공개 URL 변수', [['src/lib.ts', 'const url = process.env.NEXT_PUBLIC_SUPABASE_URL;']], []],
  ['로컬 DB 주소', [['server/db.js', 'const url = "postgres://postgres:postgres@localhost:5432/app";']], []],
  ['테스트 파일의 가짜 키', [['api/chat.test.js', `const apiKey = "${openai}";`]], []],
  ['로그인 확인한 Express 경로', [['server/routes.js', "router.get('/me', requireAuth, async (req, res) => res.json(await User.findById(req.user.id)));"]], []],
  ['전역 router.use(auth)', [['server/routes.js', "router.use(authenticate);\nrouter.get('/users', async (req, res) => res.json(await User.find()));"]], []],
  ['개인정보 없는 공개 상품 목록', [['server/routes.js', "router.get('/products', async (req, res) => res.json(await Product.find()));"]], []],
  ['login_required Flask', [['app/views.py', "@app.route('/profile')\n@login_required\ndef profile():\n    return jsonify(User.query.get(current_user.id).email)"]], []],
  ['RLS + 본인 행 정책', [['supabase/migrations/1.sql', 'create table profiles (id uuid primary key, phone text);\nalter table profiles enable row level security;\ncreate policy "own" on profiles for select using (auth.uid() = id);']], []],
  ['Supabase가 아닌 Postgres', [['db/init.sql', 'create table customers (id int primary key, email text);']], []],
  ['로그인 필요한 Firestore 규칙', [['firestore.rules', 'match /users/{id} {\n  allow read: if request.auth != null && request.auth.uid == id;\n}']], []],
];

function keyOf(item) { return `${item.check}:${item.id}:${item.path}:${item.line}`; }

const rows = [];
let hit = 0, miss = 0, extra = 0, expectedTotal = 0;
for (const [name, files, expected] of cases) {
  const report = analyzeExtra(files.map(([p, content]) => ({ path: p, content })));
  const got = [...report.secrets, ...report.open].map(keyOf);
  const h = expected.filter(e => got.includes(e)).length;
  const m = expected.length - h;
  const x = got.filter(g => !expected.includes(g)).length;
  hit += h; miss += m; extra += x; expectedTotal += expected.length;
  rows.push({ name, expected: expected.length, hit: h, miss: m, extra: x, got });
}

const real = [];
function walk(root) {
  const out = [];
  (function go(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (entry.isDirectory()) go(full);
      else if (isSourceFile(rel) && fs.statSync(full).size <= 256 * 1024) out.push({ path: rel, content: fs.readFileSync(full, 'utf8') });
    }
  })(root);
  return out;
}
for (const root of process.argv.slice(2)) {
  const files = walk(root);
  const report = analyzeExtra(files);
  real.push({ project: path.basename(root), files: files.length, counts: report.counts,
    findings: [...report.secrets, ...report.open].map(item => `${item.check} ${item.id} ${item.path}:${item.line} ${item.label}`) });
}

const negatives = cases.filter(c => !c[2].length).length;
console.log(`가상 사례 ${cases.length}개 (단서가 있어야 하는 ${cases.length - negatives}개, 없어야 하는 ${negatives}개)`);
console.log(`정답 단서 ${expectedTotal}개 중 ${hit}개 찾음, ${miss}개 놓침 · 정답에 없는 단서 ${extra}개`);
for (const row of rows) if (row.miss || row.extra) console.log('  확인:', row.name, row.got);
for (const r of real) {
  console.log(`실제 프로젝트 ${r.project}: 파일 ${r.files}개 · 단서 ${r.findings.length}개`);
  for (const f of r.findings) console.log('   ', f);
}
fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify({
  measuredAt: new Date().toISOString().slice(0, 10), cases: cases.length, negatives, expected: expectedTotal, hit, miss, extra, rows, real,
}, null, 1) + '\n');
