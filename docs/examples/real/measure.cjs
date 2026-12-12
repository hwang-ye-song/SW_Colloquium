'use strict';
// 실제 공개 프로젝트로 규칙 점검과 AI 심층 점검을 잽니다.
// 기준: 정답표의 사실(종류·항목·파일)을 찾았는가. 줄 번호는 따지지 않습니다.
// 사용: node docs/examples/real/measure.cjs [AI 반복 횟수=3] → results.json
const fs = require('fs');
const path = require('path');
const privacy = require('../../../dist/privacy.js');
const ENDPOINT = process.env.AI_CHECK_URL || 'https://chulsi-jeongeom.vercel.app/api/ai-check';
const RUNS = Number(process.argv[2] || 3);
const RULE_ITEM = { '비밀번호': '인증 정보', '항목 확인 필요': '기타', '계정 식별자': '기타' };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function score(findings, facts) {
  const used = new Set();
  const matched = new Set();
  findings.forEach((f, index) => {
    for (const fact of facts) {
      if (fact.kind === f.kind && fact.items.includes(f.item) && fact.paths.includes(f.path)) { matched.add(fact.id); used.add(index); }
    }
  });
  const required = facts.filter(fact => !fact.optional);
  return {
    found: findings.length,
    requiredHit: required.filter(fact => matched.has(fact.id)).map(fact => fact.id),
    missed: required.filter(fact => !matched.has(fact.id)).map(fact => fact.id),
    optionalHit: facts.filter(fact => fact.optional && matched.has(fact.id)).map(fact => fact.id),
    unmatched: findings.filter((_, index) => !used.has(index)).map(f => ({ kind: f.kind, item: f.item, path: f.path, line: f.line, quote: f.quote || '', destination: f.destination || '' })),
  };
}

(async () => {
  const { projects } = JSON.parse(fs.readFileSync(path.join(__dirname, 'projects.json'), 'utf8'));
  const out = { measuredAt: new Date().toISOString().slice(0, 10), endpoint: ENDPOINT, runs: RUNS, projects: {} };
  for (const project of projects) {
    const files = [];
    for (const file of project.files) {
      const response = await fetch(`https://raw.githubusercontent.com/${project.repo}/${project.commit}/${file}`);
      if (!response.ok) throw new Error(`${project.name}/${file}: ${response.status}`);
      files.push({ path: file, content: (await response.text()).replace(/\n$/, '') });
    }
    const ruleFindings = privacy.analyze(files).findings.filter(f => f.kind !== 'review')
      .flatMap(f => f.lines.map(line => ({ kind: f.kind, item: RULE_ITEM[f.label] || f.label, path: f.path, line, destination: f.destination })));
    const entry = { files: files.length, chars: files.reduce((n, f) => n + f.content.length, 0), required: project.facts.filter(f => !f.optional).length, rule: score(ruleFindings, project.facts), ai: [] };
    out.projects[project.name] = entry;
    console.log(project.name, '규칙', entry.rule.requiredHit.length, '/', entry.required, '찾은', entry.rule.found, '정답표 밖', entry.rule.unmatched.length);
    for (let run = 0; run < RUNS; run++) {
      await sleep(13000);
      const started = Date.now();
      const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        // 실패도 결과로 남깁니다.
        entry.ai.push({ error: `${response.status} ${data.error || ''}`.trim(), seconds: Math.round((Date.now() - started) / 1000) });
        console.log(project.name, `AI ${run + 1}회 실패`, response.status, data.error);
        continue;
      }
      out.model = data.model;
      const s = { ...score(data.findings, project.facts), dropped: data.dropped, seconds: Math.round((Date.now() - started) / 1000) };
      entry.ai.push(s);
      console.log(project.name, `AI ${run + 1}회`, s.requiredHit.length, '/', entry.required, '찾은', s.found, '정답표 밖', s.unmatched.length, `${s.seconds}초`, s.missed.length ? `놓침 ${s.missed}` : '');
    }
  }
  fs.writeFileSync(path.join(__dirname, process.env.OUT || 'results.json'), JSON.stringify(out, null, 1) + '\n');
})();
