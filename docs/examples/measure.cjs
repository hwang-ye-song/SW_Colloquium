'use strict';
// 정답을 표시한 가상 예제로 규칙 점검과 AI 심층 점검의 정밀도·재현율을 잽니다.
// 사용: node docs/examples/measure.cjs [AI 반복 횟수=3]  → docs/examples/results.json
// ONLY=예제1,예제2 로 일부만, OUT=파일명 으로 저장 위치를 바꿀 수 있습니다.
const fs = require('fs');
const path = require('path');
const privacy = require('../../dist/privacy.js');
const ROOT = __dirname;
const ENDPOINT = process.env.AI_CHECK_URL || 'https://chulsi-jeongeom.vercel.app/api/ai-check';
const RUNS = Number(process.argv[2] || 3);
const RULE_ITEM = { '비밀번호': '인증 정보', '항목 확인 필요': '기타', '계정 식별자': '기타' };
const key = f => [f.kind, f.item, f.path, f.line].join('|');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full, base);
    return [{ path: path.relative(base, full).split(path.sep).join('/'), content: fs.readFileSync(full, 'utf8').replace(/\n$/, '') }];
  });
}

function score(found, expected) {
  const want = new Set(expected.map(key));
  const got = new Set(found.map(key));
  const hit = [...got].filter(k => want.has(k)).length;
  return { found: got.size, hit, extra: [...got].filter(k => !want.has(k)), missed: [...want].filter(k => !got.has(k)) };
}

function total(scores, expectedCount) {
  const found = scores.reduce((n, s) => n + s.found, 0);
  const hit = scores.reduce((n, s) => n + s.hit, 0);
  return { expected: expectedCount, found, hit, precision: found ? hit / found : 1, recall: expectedCount ? hit / expectedCount : 1 };
}

(async () => {
  const only = (process.env.ONLY || '').split(',').filter(Boolean);
  const names = fs.readdirSync(path.join(ROOT, 'answers')).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5)).filter(name => !only.length || only.includes(name)).sort();
  const examples = names.map(name => ({ name, files: walk(path.join(ROOT, name)), ...JSON.parse(fs.readFileSync(path.join(ROOT, 'answers', `${name}.json`), 'utf8')) }));
  const expectedCount = examples.reduce((n, e) => n + e.expected.length, 0);
  const out = { measuredAt: new Date().toISOString().slice(0, 10), endpoint: ENDPOINT, runs: RUNS, examples: {}, rule: null, ai: [] };

  const ruleScores = examples.map(example => {
    const findings = privacy.analyze(example.files).findings.filter(f => f.kind !== 'review')
      .flatMap(f => f.lines.map(line => ({ kind: f.kind, item: RULE_ITEM[f.label] || f.label, path: f.path, line })));
    const s = score(findings, example.expected);
    out.examples[example.name] = { expected: example.expected.length, rule: s, ai: [] };
    return s;
  });
  out.rule = total(ruleScores, expectedCount);

  let model = '';
  for (let run = 0; run < RUNS; run++) {
    const scores = [];
    for (const example of examples) {
      await sleep(13000);
      const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: example.files }) });
      const data = await response.json();
      if (!response.ok) throw new Error(`${example.name}: ${response.status} ${data.error}`);
      model = data.model;
      const s = { ...score(data.findings, example.expected), dropped: data.dropped };
      out.examples[example.name].ai.push(s);
      scores.push(s);
      console.log(`run ${run + 1} ${example.name}: ${s.hit}/${example.expected.length} 맞음, 찾은 ${s.found}`, s.extra.length ? `과탐지 ${s.extra}` : '', s.missed.length ? `미탐지 ${s.missed}` : '');
    }
    out.ai.push(total(scores, expectedCount));
  }
  out.model = model;
  fs.writeFileSync(path.join(ROOT, process.env.OUT || 'results.json'), JSON.stringify(out, null, 1) + '\n');
  console.log('규칙', out.rule, '\nAI', out.ai);
})();
