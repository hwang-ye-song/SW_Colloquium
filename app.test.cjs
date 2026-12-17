const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const dist = join(__dirname, 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const onNextTurn = () => new Promise(resolve => setImmediate(resolve));
const jsonResponse = data => ({ ok: true, json: async () => data });
const simpleForm = '<form><input name="phone" type="tel"></form>';

function createApp(t, options = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  const { window } = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/', virtualConsole });
  t.after(() => {
    window.close();
    assert.deepEqual(errors, []);
  });
  window.TextEncoder = TextEncoder;
  window.Blob = Blob;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.confirm = () => options.confirm ?? true;
  const requests = [];
  window.fetch = async (url, init) => {
    requests.push({ url, init });
    return options.fetch?.(url, init) ?? { ok: false, status: 404 };
  };
  const copies = [];
  window.navigator.clipboard = { writeText: async text => { copies.push(text); } };
  const downloads = [];
  window.URL.createObjectURL = blob => { downloads.push(blob); return 'blob:http://localhost/report'; };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = () => {};

  const { document } = window;
  for (const script of document.querySelectorAll('script[src]')) {
    window.eval(readFileSync(join(dist, script.getAttribute('src')), 'utf8'));
  }

  const get = id => document.getElementById(id);
  const pick = (id, files) => {
    const picker = get(id);
    Object.defineProperty(picker, 'files', { configurable: true, value: files });
    picker.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  return {
    get, requests, copies, downloads,
    startDiary: () => document.querySelector('[data-start-example]').click(),
    edit: (id, value) => {
      get(id).value = value;
      get(id).dispatchEvent(new window.Event('input', { bubbles: true }));
    },
    pressEnter: id => get(id).dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    pickFiles: (...files) => pick('file-input', files),
    pickFolder: (...files) => pick('folder-input', files),
  };
}

function sampleAiResult() {
  const findings = [
    { kind: 'collection', item: '이메일', path: 'src/diary.html', line: 1, quote: '<input name="email"', confidence: 'high' },
    { kind: 'collection', item: '전화번호', path: 'src/diary.html', line: 1, quote: '<form>', confidence: 'medium' },
  ];
  return jsonResponse({ findings, counts: { collection: findings.length } });
}

test('붙여넣은 내 코드와 일기 앱 비교 기준은 서로 섞이지 않는다', t => {
  const app = createApp(t);
  assert.equal(app.get('scan').disabled, true);
  app.edit('source-code', simpleForm);
  app.get('scan').click();
  app.get('keep-baseline').click();
  assert.match(app.get('baseline-name').textContent, /내 프로젝트/);
  app.startDiary();
  assert.match(app.get('result-summary').textContent, /단서 8개/);
  app.get('example-after').click();
  assert.match(app.get('result-summary').textContent, /단서 6개/);
  assert.match(app.get('baseline-name').textContent, /가상 일기 앱/);
  app.get('return-own').click();
  assert.equal(app.get('source-code').value, simpleForm);
  assert.equal(app.get('save-report').disabled, true);
  app.get('scan').click();
  assert.match(app.get('baseline-name').textContent, /내 프로젝트/);
  assert.equal(app.requests.length, 0);
});

test('파일 선택은 지원 파일을 표시하고 다시 고른 파일은 교체하며 JSON에 소스 본문을 넣지 않는다', async t => {
  const app = createApp(t);
  const file = (name, content) => ({ name, size: content.length, text: async () => content });
  app.pickFiles(file('form.html', '<input name="email">'), file('notes.txt', 'not a source file'));
  await onNextTurn();
  assert.match(app.get('file-list').textContent, /form.html/);
  assert.doesNotMatch(app.get('file-list').textContent, /notes.txt/);
  app.pickFiles(file('form.html', simpleForm));
  await onNextTurn();
  app.get('scan').click();
  app.get('save-report').click();
  const text = await app.downloads[0].text();
  const report = JSON.parse(text);
  assert.equal(report.fileCount, 1);
  assert.deepEqual(report.evidence.filter(item => item.kind === 'collection').map(item => item.label), ['전화번호']);
  assert.doesNotMatch(text, /<form>|<input|notes\.txt/);
  assert.equal(app.requests.length, 0);
});

function folderFile(path, content) {
  return { name: path.split('/').at(-1), webkitRelativePath: path, size: Buffer.byteLength(content), text: async () => content };
}

test('폴더를 다시 고르면 삭제된 파일이 점검에서 빠지고 파일 선택은 목록에 추가한다', async t => {
  const app = createApp(t);
  const form = folderFile('src/form.html', simpleForm);
  app.pickFolder(form, folderFile('src/removed.html', '<input name="email">'));
  await onNextTurn();
  app.get('scan').click();
  app.get('keep-baseline').click();
  assert.match(app.get('consent-items').value, /이메일/);

  app.pickFolder(form);
  await onNextTurn();
  assert.doesNotMatch(app.get('file-list').textContent, /removed/);
  app.get('scan').click();
  assert.match(app.get('result-summary').textContent, /1개 파일/);
  assert.equal(app.get('consent-items').value, '전화번호');
  assert.match(app.get('delta-detail').textContent, /src\/removed\.html/);

  app.pickFiles({ name: 'other.js', size: 2, text: async () => '42' });
  await onNextTurn();
  app.get('scan').click();
  assert.match(app.get('result-summary').textContent, /2개 파일/);
  assert.equal(app.requests.length, 0);
});

test('빈 폴더나 읽을 수 있는 소스가 없는 폴더를 고르면 이전 파일과 결과가 남지 않는다', async t => {
  const app = createApp(t);
  for (const selection of [[], [folderFile('src/.env', 'ignored'), folderFile('src/binary.js', '\0')]]) {
    app.pickFolder(folderFile('src/form.html', simpleForm));
    await onNextTurn();
    app.get('scan').click();
    app.pickFolder(...selection);
    await onNextTurn();
    assert.equal(app.get('file-list').childElementCount, 0);
    assert.equal(app.get('scan').disabled, true);
    assert.equal(app.get('save-report').disabled, true);
    assert.equal(app.get('report').hidden, true);
    assert.match(app.get('source-status').textContent, /폴더.*점검할.*파일이 없/);
  }
});

test('폴더 파일을 모두 제외해도 붙여넣은 코드는 보존하고 점검 범위를 안내한다', async t => {
  const app = createApp(t);
  app.edit('source-code', simpleForm);
  app.pickFolder(folderFile('src/mail.html', '<input name="email">'));
  await onNextTurn();
  app.pickFolder(folderFile('src/too-big.js', 'x'.repeat(256 * 1024 + 1)));
  await onNextTurn();
  assert.match(app.get('source-status').textContent, /붙여넣은 코드만/);
  app.get('scan').click();
  assert.equal(app.get('consent-items').value, '전화번호');
  assert.match(app.get('result-summary').textContent, /1개 파일/);
});

test('폴더 교체 시 이전 용량을 비우고 새 폴더에만 총 용량과 개수 제한을 적용한다', async t => {
  const app = createApp(t);
  app.pickFolder(folderFile('old/form.html', simpleForm));
  await onNextTurn();
  const chunk = 'x'.repeat(256 * 1024);
  app.pickFolder(...Array.from({ length: 13 }, (_, i) => folderFile(`src/${i}.js`, chunk)));
  await onNextTurn();
  assert.equal(app.get('file-list').childElementCount, 12);
  assert.doesNotMatch(app.get('file-list').textContent, /old\/|src\/12\.js/);
  app.pickFolder(...Array.from({ length: 121 }, (_, i) => folderFile(`next/${i}.js`, '1')));
  await onNextTurn();
  assert.equal(app.get('file-list').childElementCount, 120);
  assert.doesNotMatch(app.get('file-list').textContent, /src\/|next\/120\.js/);
});

test('AI 전송을 취소하면 네트워크 요청이 발생하지 않는다', t => {
  const app = createApp(t, { confirm: false });
  app.startDiary();
  app.get('ai-check').click();
  assert.equal(app.requests.length, 0);
  assert.equal(app.get('ai-section').hidden, true);
});

test('AI 오류 뒤 재시도할 수 있고 선택한 근거만 수정 프롬프트에 들어간다', async t => {
  let attempt = 0;
  const app = createApp(t, { fetch: () => ++attempt === 1
    ? { ok: false, json: async () => ({ error: '일시 오류' }) }
    : sampleAiResult() });
  app.startDiary();
  app.get('ai-check').click();
  await onNextTurn();
  assert.match(app.get('action-status').textContent, /일시 오류/);
  assert.equal(app.get('ai-check').disabled, false);
  app.get('ai-check').click();
  await onNextTurn();
  assert.equal(app.get('ai-section').hidden, false);
  app.get('ai-findings').querySelector('input').click();
  app.get('ai-copy').click();
  await onNextTurn();
  assert.match(app.copies[0], /이메일/);
  assert.doesNotMatch(app.copies[0], /전화번호/);
});

test('입력을 바꾼 뒤 늦게 끝난 AI 점검은 이전 결과를 다시 보여 주지 않는다', async t => {
  let complete;
  const response = new Promise(resolve => { complete = resolve; });
  const app = createApp(t, { fetch: () => response });
  app.startDiary();
  app.get('ai-check').click();
  app.edit('source-code', simpleForm);
  complete(sampleAiResult());
  await onNextTurn();
  assert.equal(app.get('ai-section').hidden, true);
  assert.equal(app.get('ai-check').disabled, true);
  assert.equal(app.get('consent-section').hidden, true);
  app.get('scan').click();
  assert.equal(app.get('consent-items').value, '전화번호');
});

test('점검 기록 요청에는 집계만 들어가고 실패 뒤 다시 저장할 수 있다', async t => {
  let saves = 0;
  const app = createApp(t, { fetch: url => url === '/api/ai-check' ? sampleAiResult() : { ok: ++saves > 1, status: 503 } });
  app.startDiary();
  app.get('ai-check').click();
  await onNextTurn();
  app.get('save-record').click();
  await onNextTurn();
  assert.match(app.get('action-status').textContent, /저장하지 못했습니다/);
  assert.equal(app.get('save-record').disabled, false);
  app.get('save-record').click();
  await onNextTurn();
  assert.match(app.get('action-status').textContent, /저장했습니다/);
  const writes = app.requests.filter(({ url }) => url.endsWith('/check_records'));
  assert.equal(writes.length, 2);
  const { checked_on, ...counts } = JSON.parse(writes[1].init.body);
  assert.match(checked_on, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(counts, { collection_count: 4, storage_count: 2, transfer_count: 1, review_count: 1,
    ai_collection_count: 2, ai_storage_count: 0, ai_transfer_count: 0 });
});

test('다시 점검하는 중에 이전 기록의 저장 응답이 현재 결과 메시지를 바꾸지 않는다', async t => {
  let complete;
  const response = new Promise(resolve => { complete = resolve; });
  const app = createApp(t, { fetch: () => response });
  app.startDiary();
  app.get('save-record').click();
  app.get('example-after').click();
  complete({ ok: true });
  await onNextTurn();
  assert.match(app.get('result-summary').textContent, /단서 6개/);
  assert.equal(app.get('action-status').textContent, '');
});

test('GitHub 가져오기는 성공한 소스만 점검하고 파일 다운로드가 모두 실패하면 기존 결과를 유지한다', async t => {
  let succeed = true;
  const app = createApp(t, { fetch: url => {
    if (url.includes('/git/trees/main')) return jsonResponse({ tree: [
      { type: 'blob', path: 'src/form.html', size: 60 }, { type: 'blob', path: '.env', size: 20 },
    ] });
    return succeed ? { ok: true, text: async () => simpleForm } : { ok: false, status: 503 };
  } });
  app.edit('repo-url', 'https://github.com/fixture/sample/tree/main');
  app.get('repo-fetch').click();
  await onNextTurn();
  assert.match(app.get('result-summary').textContent, /GitHub fixture\/sample/);
  assert.equal(app.get('consent-items').value, '전화번호');
  assert.ok(app.requests.every(({ url }) => !url.endsWith('.env')));
  succeed = false;
  app.get('repo-fetch').click();
  await onNextTurn();
  assert.match(app.get('file-list').textContent, /src\/form.html/);
  assert.match(app.get('source-status').textContent, /파일을 받지 못했습니다/);
});

test('배포 사이트 응답은 브라우저 공개 코드로 처리하고 서버 접근 제어 결과는 미판정으로 표시한다', async t => {
  const app = createApp(t, { fetch: () => jsonResponse({
    site: 'https://shop.example', files: [{ path: 'shop.example/index.html', content: simpleForm, delivery: 'browser' }],
  }) });
  app.edit('site-url', 'https://shop.example');
  app.get('site-fetch').click();
  await onNextTurn();
  assert.equal(app.requests[0].url, '/api/fetch-site');
  assert.deepEqual(JSON.parse(app.requests[0].init.body), { url: 'https://shop.example' });
  assert.match(app.get('extra-stats').querySelector('[data-skip="true"]').textContent, /로그인 없이 조회.*—/);
  assert.equal(app.get('consent-items').value, '전화번호');
});

test('주소를 가져오는 중 Enter를 눌러도 중복 가져오기를 시작하지 않는다', async t => {
  let complete;
  const response = new Promise(resolve => { complete = resolve; });
  const app = createApp(t, { fetch: url => url.includes('/git/trees/') ? response : { ok: true, text: async () => simpleForm } });
  app.edit('repo-url', 'https://github.com/fixture/sample/tree/main');
  app.edit('site-url', 'https://shop.example');
  app.get('repo-fetch').click();
  app.pressEnter('repo-url');
  app.pressEnter('site-url');
  assert.equal(app.requests.length, 1);
  complete(jsonResponse({ tree: [{ type: 'blob', path: 'src/form.html', size: 60 }] }));
  await onNextTurn();
  assert.equal(app.requests.length, 2);
  assert.match(app.get('result-summary').textContent, /GitHub fixture\/sample/);
});

test('가상 쇼핑몰 추가 점검의 수정 프롬프트와 수정 후 화면이 현재 결과를 사용한다', async t => {
  const app = createApp(t);
  app.startDiary();
  app.get('extra-shop').click();
  assert.match(app.get('extra-summary').textContent, /단서 4개/);
  app.get('extra-copy').click();
  await onNextTurn();
  assert.ok(app.copies[0].length > 0);
  assert.doesNotMatch(app.copies[0], /demoS1gnature0nly4Sample/);
  app.get('shop-after').click();
  assert.match(app.get('extra-summary').textContent, /4개 → 수정 후 0개/);
  assert.equal(app.get('extra-copy').disabled, true);
  assert.equal(app.requests.length, 0);
});

test('작업창에서 예시를 바로 실행하고 새 입력을 넣으면 이전 결과를 숨긴다', t => {
  const app = createApp(t);
  const empty = app.get('empty-results');
  empty.querySelector('[data-start-example]').click();
  assert.equal(empty.hidden, true);
  assert.match(app.get('result-summary').textContent, /코드 단서 8개/);
  app.edit('source-code', simpleForm);
  assert.equal(empty.hidden, false);
  assert.equal(app.get('report').hidden, true);
});

test('같은 입력을 재점검하면 동의서 편집을 유지하고 다른 예시나 새 입력에는 넘기지 않는다', t => {
  const app = createApp(t);
  app.startDiary();
  app.get('consent-details').open = true;
  app.edit('consent-items', '이메일\n일기 본문');
  app.edit('consent-purpose', '일기 작성과 조회');
  app.edit('consent-retention', '탈퇴 시까지');
  app.edit('consent-refusal', '없음');
  const edited = app.get('consent-preview').value;
  app.get('scan').click();
  assert.equal(app.get('consent-preview').value, edited);
  assert.equal(app.get('consent-details').open, true);
  app.get('example-after').click();
  assert.equal(app.get('consent-purpose').value, '');
  assert.doesNotMatch(app.get('consent-preview').value, /일기 본문|탈퇴 시까지/);

  app.edit('source-code', simpleForm);
  app.get('scan').click();
  app.edit('consent-purpose', '예약 확인');
  app.get('scan').click();
  assert.equal(app.get('consent-purpose').value, '예약 확인');
  app.edit('source-code', '<input name="email">');
  app.get('scan').click();
  assert.equal(app.get('consent-purpose').value, '');
  assert.equal(app.get('consent-items').value, '이메일');
});

test('비교에서 빠진 파일명과 안내 파일 내용 미검증을 구분해 표시한다', async t => {
  const app = createApp(t);
  app.pickFiles({ name: 'old.js', size: 15, text: async () => 'const n = 1;' });
  await onNextTurn();
  app.edit('source-code', simpleForm);
  app.get('scan').click();
  app.get('keep-baseline').click();
  app.get('file-list').querySelector('button').click();
  app.get('scan').click();
  assert.match(app.get('delta-detail').textContent, /빠진 파일.*old\.js/);
  app.startDiary();
  app.get('example-after').click();
  assert.match(app.get('delta-detail').textContent, /문서 내용은 확인하지/);
  assert.doesNotMatch(app.get('delta-detail').textContent, /old\.js/);
});

test('동의서 초안 복사 시 비어 있는 항목 수를 알리고 모두 입력하면 경고를 지운다', async t => {
  const app = createApp(t);
  app.startDiary();
  app.edit('consent-purpose', '일기 저장');
  app.get('consent-copy').click();
  await onNextTurn();
  assert.match(app.get('consent-copy-status').textContent, /확인이 필요한 항목이 2개/);
  app.edit('consent-retention', '탈퇴 시까지');
  app.edit('consent-refusal', '없음');
  app.get('consent-copy').click();
  await onNextTurn();
  assert.equal(app.get('consent-copy-status').textContent, '초안을 복사했습니다.');
});

test('동의서 초안은 AI 수집 근거를 추가하고 운영자 편집과 내부 근거를 구분한다', async t => {
  const app = createApp(t, { fetch: () => sampleAiResult() });
  app.startDiary();
  assert.match(app.get('consent-heading').textContent, /유료 기능 · 데모 무료/);
  assert.equal(app.get('consent-preview').value.match(/확인 필요/g).length, 3);
  app.get('ai-check').click();
  await onNextTurn();
  assert.match(app.get('consent-items').value, /전화번호/);
  app.edit('consent-items', '이메일\n일기 내용');
  app.edit('consent-purpose', '일기 저장');
  app.edit('consent-retention', '계정 삭제 시까지');
  app.edit('consent-refusal', '없음');
  app.get('ai-check').click();
  await onNextTurn();
  assert.equal(app.get('consent-items').value, '이메일\n일기 내용');
  assert.match(app.get('consent-evidence-list').textContent, /src\/diary\.html:1/);
  app.get('consent-copy').click();
  await onNextTurn();
  assert.match(app.copies[0], /수집 항목: 이메일, 일기 내용/);
  assert.doesNotMatch(app.copies[0], /src\/|확인 필요/);
  app.edit('source-code', 'const count = 1;');
  assert.equal(app.get('consent-section').hidden, true);
  app.get('scan').click();
  assert.equal(app.get('consent-evidence-empty').hidden, false);
  assert.match(app.get('consent-preview').value, /수집 항목: 확인 필요/);
});

test('AI 점검 뒤 JSON 리포트에는 코드 인용과 자유 문구를 제외하고 위치와 분류만 저장한다', async t => {
  const quote = 'const { email } = req.body;';
  const metadata = { kind: 'collection', item: '이메일', path: '붙여넣은 코드', line: 1, destination: '', confidence: 'high' };
  const app = createApp(t, { fetch: () => jsonResponse({
    findings: [{ ...metadata, quote, reason: quote, action: quote, source: quote }],
    counts: { collection: 1 },
  }) });
  app.edit('source-code', quote);
  app.get('scan').click();
  app.get('ai-check').click();
  await onNextTurn();
  app.get('save-report').click();
  const text = await app.downloads[0].text();
  assert.deepEqual(JSON.parse(text).aiFindings, [metadata]);
  assert.equal(text.includes(quote), false);
  assert.equal(app.get('ai-findings').querySelector('.quote').textContent, quote);
});

test('AI만 찾은 단서는 같은 줄의 서로 다른 항목을 구분하고 규칙에 묶인 모든 줄과 항목 별칭을 대조한다', async t => {
  const lines = ['const { email, password, studentNo } = req.body;', 'const backup = req.body.email;'];
  const findings = [[1, '이메일'], [1, '인증 정보'], [1, '식별번호'], [2, '이메일']].map(([line, item]) => ({
    kind: 'collection', item, path: '붙여넣은 코드', line, quote: lines[line - 1], confidence: 'high',
  }));
  const app = createApp(t, { fetch: () => jsonResponse({ findings, counts: { collection: findings.length } }) });
  app.edit('source-code', lines.join('\n'));
  app.get('scan').click();
  app.get('ai-check').click();
  await onNextTurn();
  assert.match(app.get('ai-summary').textContent, /규칙 점검에 없던 단서 1개/);
  const tags = app.get('ai-findings').querySelectorAll('.tag-new');
  assert.equal(tags.length, 1);
  assert.match(tags[0].closest('h4').textContent, /식별번호/);
});
