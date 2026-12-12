'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ai = require('./dist/api/ai-check.js');

const files = () => ai.normalizeFiles([
  { path: 'api/signup.js', content: 'const { mail, memo } = req.body;\nawait db.users.insert({ mail });\n// fetch("https://old.example/x")\nawait fetch("https://sms.vendor.example/send", { body: mail });' },
]);

const finding = extra => ({ kind: 'collection', item: '이메일', path: 'api/signup.js', line: 1, quote: 'const { mail, memo } = req.body;', destination: '', confidence: 'high', reason: '요청에서 이메일을 받습니다.', action: '수집 목적을 확인하세요.', ...extra });

test('줄 번호를 붙여 모델에 전달한다', () => {
  const message = ai.buildUserMessage(files());
  assert.match(message, /^=== FILE: api\/signup\.js ===\n1\|const \{ mail, memo \}/);
  assert.match(message, /\n4\|await fetch/);
});

test('인용한 코드가 파일에 없으면 제외한다', () => {
  const result = ai.validate({ findings: [finding(), finding({ quote: 'await sendToMars(mail)', line: 2 })] }, files());
  assert.equal(result.findings.length, 1);
  assert.equal(result.dropped, 1);
});

test('양식에 없는 값과 없는 파일은 제외한다', () => {
  const result = ai.validate({ findings: [finding({ kind: 'leak' }), finding({ item: '혈액형' }), finding({ path: 'nope.js' }), null] }, files());
  assert.equal(result.findings.length, 0);
  assert.equal(result.dropped, 4);
});

test('줄 번호가 틀리면 인용이 있는 줄로 고친다', () => {
  const result = ai.validate({ findings: [finding({ kind: 'storage', quote: 'db.users.insert({ mail })', line: 9 })] }, files());
  assert.equal(result.findings[0].line, 2);
});

test('외부 전송 목적지는 호스트만 남긴다', () => {
  const result = ai.validate({ findings: [finding({ kind: 'transfer', quote: 'fetch("https://sms.vendor.example/send"', line: 4, destination: 'https://user:pw@sms.vendor.example/send?key=1' })] }, files());
  assert.equal(result.findings[0].destination, 'sms.vendor.example');
  assert.deepEqual(result.counts, { collection: 0, storage: 0, transfer: 1 });
});

test('같은 단서는 한 번만 세고 단계 순서로 정렬한다', () => {
  const result = ai.validate({ findings: [
    finding({ kind: 'storage', quote: 'db.users.insert({ mail })', line: 2 }),
    finding(), finding(),
  ] }, files());
  assert.deepEqual(result.findings.map(item => item.kind), ['collection', 'storage']);
});

test('크기 제한과 빈 입력을 거절한다', () => {
  assert.throws(() => ai.normalizeFiles([]), { status: 400 });
  assert.throws(() => ai.normalizeFiles([{ path: 'a.js', content: 'x'.repeat(60001) }]), { status: 413 });
  assert.throws(() => ai.normalizeFiles(Array.from({ length: 21 }, (_, i) => ({ path: `f${i}.js`, content: 'x' }))), { status: 413 });
});

test('모델 응답이 JSON 앞뒤에 글을 붙여도 읽는다', () => {
  assert.deepEqual(ai.parseModelJson('결과입니다 {"findings":[]} 끝'), { findings: [] });
  assert.equal(ai.parseModelJson('죄송합니다'), null);
});

test('게이트웨이 응답을 검증된 결과로 바꾼다', async () => {
  let sent;
  const fetchImpl = async (url, options) => {
    sent = { url, body: JSON.parse(options.body), auth: options.headers.Authorization };
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ findings: [finding()] }) } }] }) };
  };
  const result = await ai.analyze(files(), 'token', fetchImpl);
  assert.equal(result.findings.length, 1);
  assert.equal(sent.auth, 'Bearer token');
  assert.equal(sent.url, 'https://ai-gateway.vercel.sh/v1/chat/completions');
  await ai.analyze(files(), 'sk-test', fetchImpl);
  assert.equal(sent.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(sent.body.model, 'gpt-5.4-mini');
  assert.equal(sent.body.messages[0].role, 'system');
  assert.equal(sent.body.response_format.type, 'json_schema');
});

test('게이트웨이 오류는 사용자용 메시지로 바꾼다', async () => {
  await assert.rejects(ai.analyze(files(), 'token', async () => ({ ok: false, status: 403, json: async () => ({}) })), { status: 503 });
  await assert.rejects(ai.analyze(files(), 'token', async () => ({ ok: false, status: 500, json: async () => ({}) })), { status: 502 });
});

test('분당 요청 수를 제한한다', () => {
  const now = Date.now();
  const results = Array.from({ length: 6 }, () => ai.limited('1.2.3.4', now));
  assert.deepEqual(results, [false, false, false, false, false, true]);
});

test('답이 잘리면 추론 수준을 낮춰 한 번 다시 부른다', async () => {
  const efforts = [];
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    efforts.push(body.reasoning_effort);
    if (body.reasoning_effort === 'medium') return { ok: true, json: async () => ({ choices: [{ finish_reason: 'length', message: { content: '' } }] }) };
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ findings: [finding()] }) } }] }) };
  };
  const original = console.error;
  console.error = () => {};
  try {
    const result = await ai.analyze(files(), 'sk-test', fetchImpl);
    assert.deepEqual(efforts, ['medium', 'low']);
    assert.equal(result.effort, 'low');
    assert.equal(result.findings.length, 1);
  } finally {
    console.error = original;
  }
});

test('낮춰 다시 불러도 잘리면 그 이유를 알려 준다', async () => {
  const cut = async () => ({ ok: true, json: async () => ({ choices: [{ finish_reason: 'length', message: { content: '' } }], usage: { completion_tokens: 32000 } }) });
  const original = console.error;
  console.error = () => {};
  try {
    await assert.rejects(ai.analyze(files(), 'sk-test', cut), error => error.status === 502 && /길이 한도/.test(error.message));
  } finally {
    console.error = original;
  }
});

test('가장 새로운 mini 모델을 고른다', () => {
  assert.equal(ai.pickMiniModel(['gpt-4o-mini', 'gpt-5-mini', 'gpt-5.1-mini', 'gpt-5.1', 'gpt-5.1-mini-2026-01-01', 'text-embedding-3-small']), 'gpt-5.1-mini');
  assert.equal(ai.pickMiniModel(['openai/gpt-5-mini', 'openai/gpt-6-mini']), 'openai/gpt-6-mini');
  assert.equal(ai.pickMiniModel(['gpt-5', 'o3']), null);
});

test('모델이 없다는 답을 받으면 목록에서 다른 mini 모델을 골라 한 번 다시 부른다', async () => {
  const models = [];
  const fetchImpl = async (url, options) => {
    if (url.endsWith('/v1/models')) return { ok: true, json: async () => ({ data: [{ id: 'gpt-5-mini' }, { id: 'gpt-7-mini' }] }) };
    const body = JSON.parse(options.body);
    models.push(body.model);
    if (body.model !== 'gpt-7-mini') return { ok: false, status: 404, json: async () => ({ error: { code: 'model_not_found' } }) };
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ findings: [finding()] }) } }] }) };
  };
  const original = console.error;
  console.error = () => {};
  try {
    const result = await ai.analyze(files(), 'sk-test', fetchImpl);
    assert.equal(result.model, 'gpt-7-mini');
    assert.deepEqual(models, ['gpt-5.4-mini', 'gpt-7-mini']);
  } finally {
    console.error = original;
  }
});
