'use strict';
// results*.json → docs/examples/RESULTS.md (측정 결과 표)
const fs = require('fs');
const path = require('path');
const load = name => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));
const pct = n => `${Math.round(n * 100)}%`;
const range = (list, pick) => { const v = list.map(pick); const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? pct(lo) : `${pct(lo)}~${pct(hi)}`; };
const mean = (list, pick) => pct(list.reduce((n, x) => n + pick(x), 0) / list.length);
const rounds = [
  ['1차', 'results-v1.json', '처음 프롬프트 · 예제 8개'],
  ['2차', 'results-v2.json', '과탐지 보정 후 · 예제 10개 (새 예제 2개 포함)'],
  ['3차 (최종)', 'results.json', '폼 입력 누락 보정, 추론 수준 상향 · 예제 10개'],
].filter(([, file]) => fs.existsSync(path.join(__dirname, file))).map(([label, file, note]) => ({ label, note, data: load(file) }));
const last = rounds.at(-1).data;
const lines = ['# 정확도 측정 결과', '',
  `측정일 ${last.measuredAt} · 대상 ${last.endpoint} · 모델 ${last.model} · AI 점검은 회차마다 ${last.runs}번 반복`, '',
  '정답은 실행 전에 `answers/<예제>.json`으로 고정했습니다. 단계·항목·파일·줄이 모두 같아야 맞은 것으로 셉니다.', '',
  '## 회차별 요약', '',
  '| 회차 | 조건 | 정답 수 | 규칙 정밀도 | 규칙 재현율 | AI 정밀도 (평균, 범위) | AI 재현율 (평균, 범위) |',
  '| --- | --- | ---: | ---: | ---: | --- | --- |',
  ...rounds.map(({ label, note, data }) => `| ${label} | ${note} | ${data.rule.expected} | ${pct(data.rule.precision)} (${data.rule.hit}/${data.rule.found}) | ${pct(data.rule.recall)} (${data.rule.hit}/${data.rule.expected}) | ${mean(data.ai, x => x.precision)} (${range(data.ai, x => x.precision)}) | ${mean(data.ai, x => x.recall)} (${range(data.ai, x => x.recall)}) |`),
  '', `## 예제별 결과 (${rounds.at(-1).label})`, '',
  '| 예제 | 정답 | 규칙: 맞음/찾음 | AI: 맞음/찾음 (1회 · 2회 · 3회) |', '| --- | ---: | ---: | --- |',
  ...Object.entries(last.examples).map(([name, e]) => `| \`${name}\` | ${e.expected} | ${e.rule.hit}/${e.rule.found} | ${e.ai.map(a => `${a.hit}/${a.found}`).join(' · ')} |`),
  '', '## AI 점검이 틀린 곳 (최종 회차)', ''];
const misses = Object.entries(last.examples).flatMap(([name, e]) => e.ai.flatMap((a, i) => [...a.extra.map(k => `- \`${name}\` ${i + 1}회: 과탐지 ${k.split('|').join(' · ')}`), ...a.missed.map(k => `- \`${name}\` ${i + 1}회: 미탐지 ${k.split('|').join(' · ')}`)]));
lines.push(...(misses.length ? misses : ['- 없음']), '', '다시 재려면 `node docs/examples/measure.cjs 3` 후 `node docs/examples/report.cjs`를 실행합니다. 실제 AI 호출이 일어납니다.', '');
fs.writeFileSync(path.join(__dirname, 'RESULTS.md'), lines.join('\n'));
console.log(lines.join('\n'));
