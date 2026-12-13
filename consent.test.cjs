const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { analyze } = require('./dist/privacy.js');
const { collectionEvidence, makeDraft } = require('./dist/consent.js');

test('the diary sample fills collection items and evidence both before and after the fix', () => {
  for (const version of ['before', 'after']) {
    const files = ['src/diary.html', 'src/diary-handler.js'].map(path => ({
      path,
      content: readFileSync(join(__dirname, 'mcp', 'demo', version, path), 'utf8'),
    }));
    const items = collectionEvidence(analyze(files).findings);
    assert.deepEqual(items.map(({ label }) => label).sort(), ['이메일', '자유 입력'].sort());
    for (const { label, locations } of items) {
      assert.deepEqual(Object.fromEntries(locations.map(({ path, lines }) => [path, lines])), {
        'src/diary.html': [label === '이메일' ? 2 : 3],
        'src/diary-handler.js': [1],
      });
    }
  }
});

test('collection evidence merges matching rule and AI findings and excludes other stages', () => {
  const evidence = collectionEvidence([
    { kind: 'collection', label: '이메일', path: 'src/form.js', lines: [8, 2, 8, 0] },
    { kind: 'collection', item: '이메일', path: 'src/form.js', line: 2 },
    { kind: 'collection', item: '전화번호', path: 'src/profile.js', line: 9 },
    { kind: 'collection', item: '주소', path: 'src/profile.js', line: 0 },
    { kind: 'storage', label: '주소', path: 'src/form.js', line: 11 },
    { kind: 'transfer', item: '이메일', path: 'src/send.js', line: 6 },
    { kind: 'review', label: '처리방침 대조', path: '', lines: [] },
  ]);
  assert.deepEqual(evidence, [
    { label: '이메일', locations: [{ path: 'src/form.js', lines: [2, 8] }] },
    { label: '전화번호', locations: [{ path: 'src/profile.js', lines: [9] }] },
  ]);
});

test('unconfirmed values stay marked for review and the refusal right appears', () => {
  const draft = makeDraft({ items: '', purpose: ' ', retention: '', refusal: '' });
  assert.equal(draft.match(/확인 필요/g).length, 4);
  assert.match(draft, /동의를 거부할 권리가 있습니다/);
});

test('the notice uses operator edits without duplicate items or internal paths', () => {
  const draft = makeDraft({ items: ' 이메일\r\n일기 내용\r\n이메일', purpose: ' 일기 저장 ', retention: '계정 삭제 시까지', refusal: '없음' });
  assert.match(draft, /수집·이용 목적: 일기 저장\n수집 항목: 이메일, 일기 내용\n보유 및 이용 기간: 계정 삭제 시까지/);
  assert.match(draft, /동의 거부 시 불이익: 없음/);
  assert.doesNotMatch(draft, /확인 필요|src\//);
});
