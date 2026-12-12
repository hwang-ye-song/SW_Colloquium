const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyze, compare, isSourceFile, promptFor, promptForAi, compareAi } = require('./dist/privacy.js');

const source = (path, content) => ({ path, content });
const form = source('src/diary.html', '<input name="email" type="email"><textarea name="journal"></textarea>');
const handler = [
  'const { email, journal } = await request.json();',
  'await db.from("diary").insert({ email, journal });',
  'await fetch("https://model.example/api/summary", {',
  '  method: "POST", body: JSON.stringify({ journal })',
  '});',
].join('\n');

test('manual scenario distinguishes form, storage, and the journal-only transfer', () => {
  const report = analyze([form, source('src/diary-handler.js', handler)]);
  assert.deepEqual(report.counts, { collection: 4, storage: 2, transfer: 1, review: 1 });
  const transfer = report.findings.find(item => item.kind === 'transfer');
  assert.equal(transfer.field, 'freeform');
  assert.equal(transfer.destination, 'model.example');
  assert.equal(transfer.line, 3);
  assert.equal(report.groups.find(group => group.id === 'email').stages.transfer.length, 0);
});

test('rescan tracks removing an external call and adding the review document', () => {
  const before = analyze([form, source('src/diary-handler.js', handler)]);
  const revised = handler.split('\n').slice(0, 2).join('\n');
  const after = analyze([form, source('src/diary-handler.js', revised),
    source('docs/privacy-policy.md', '# Example privacy notice')]);
  const result = compare(before, after);
  assert.equal(result.added.length, 0);
  assert.deepEqual(result.absent.map(item => item.kind), ['transfer', 'review']);
  assert.equal(result.unchanged.length, 6);
});

test('transport hostname and prompt do not reveal URL credentials, query tokens or raw code', () => {
  const report = analyze([source('server.ts', 'fetch("https://u:secret@api.example/save?k=private-token", { body: JSON.stringify({ email }) });')]);
  const text = JSON.stringify(report) + promptFor(report.findings);
  assert.match(text, /api\.example/);
  assert.doesNotMatch(text, /private-token|secret|JSON\.stringify/);
});

test('relative requests and commented-out examples do not count as external calls', () => {
  const report = analyze([source('app.js', '// fetch("https://comment.example", { body: { email } });\nfetch("/save", { body: { email } });\nprocess({ name: 1 });')]);
  assert.equal(report.findings.length, 0);
});

test('blank lines do not change a comparison fingerprint', () => {
  const before = analyze([source('app.js', handler)]);
  const after = analyze([source('app.js', '\n\n' + handler)]);
  assert.deepEqual(compare(before, after).added, []);
  assert.deepEqual(compare(before, after).absent, []);
  assert.equal(after.findings.find(item => item.kind === 'transfer').line, 5);
});

test('missing payload field and SQL schema evidence are described separately', () => {
  const report = analyze([source('schema.sql', 'CREATE TABLE users (\n  email_address TEXT,\n  id UUID\n);'),
    source('client.ts', 'fetch("https://mail.example/subscribe", options);')]);
  assert.equal(report.findings.find(item => item.kind === 'storage').field, 'email');
  assert.equal(report.findings.find(item => item.kind === 'transfer').field, 'unknown');
});

test('environment files, dependencies, build output and locks are excluded', () => {
  for (const file of ['app/.env.local', 'app/.git/config', 'app/node_modules/mod/index.js',
    'app/build/bundle.js', 'package-lock.json', 'types.d.ts', 'assets/source.min.js']) {
    assert.equal(isSourceFile(file), false, file);
  }
  for (const file of ['src/index.tsx', 'src/form.vue', 'docs/privacy-policy.md', 'db/schema.sql']) {
    assert.equal(isSourceFile(file), true, file);
  }
});

const aiItem = (kind, item, path, line, quote, extra = {}) => ({ kind, item, path, line, quote, destination: '', confidence: 'high', reason: '이유', action: '조치', ...extra });

test('AI 단서 중 고른 것만 파일·줄·인용 코드와 함께 수정 프롬프트로 만든다', () => {
  const send = aiItem('transfer', '자유 입력', 'src/diary-handler.js', 3, 'await fetch("https://model.example/api/summary", {', { destination: 'model.example' });
  const text = promptForAi([send], ['src/diary.html', 'src/diary-handler.js']);
  assert.match(text, /1\. \[외부 전송 · 자유 입력\] src\/diary-handler\.js:3 → model\.example/);
  assert.match(text, /코드: await fetch/);
  assert.match(text, /점검한 파일: src\/diary\.html, src\/diary-handler\.js/);
  assert.doesNotMatch(text, /2\. /);
  assert.equal(promptForAi([], []), '');
});

test('두 번의 AI 점검을 줄 번호가 아니라 인용 코드로 비교한다', () => {
  const collect = aiItem('collection', '이메일', 'a.js', 1, 'const { email } = req.body;');
  const send = aiItem('transfer', '이메일', 'a.js', 3, 'await fetch(url, { body: email });');
  const before = { paths: ['a.js'], findings: [collect, send], picked: [send] };
  const after = { paths: ['a.js', 'policy.md'], findings: [{ ...collect, line: 2 }, aiItem('storage', '이메일', 'a.js', 4, 'db.save(email)')] };
  const delta = compareAi(before, after);
  assert.equal(delta.unchanged.length, 1);
  assert.deepEqual(delta.absent, [send]);
  assert.deepEqual(delta.pickedAbsent, [send]);
  assert.equal(delta.added.length, 1);
  assert.deepEqual(delta.addedFiles, ['policy.md']);
  assert.deepEqual(delta.removedFiles, []);
});
