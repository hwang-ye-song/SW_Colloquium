'use strict';
// 실제 프로젝트 측정 결과 파일 하나를 요약합니다. 사용: node docs/examples/real/summarize.cjs results.json
const path = require('path');
const r = require(path.resolve(__dirname, process.argv[2] || 'results.json'));
let req = 0, hit = 0, found = 0, off = 0, idOff = 0, runs = 0;
const out = [];
for (const [name, p] of Object.entries(r.projects)) {
  for (const [i, a] of p.ai.entries()) {
    if (a.error) { out.push(`${name} ${i + 1}회 실패: ${a.error}`); continue; }
    runs++; req += p.required; hit += a.requiredHit.length; found += a.found; off += a.unmatched.length;
    const ids = a.unmatched.filter(u => u.item === '식별번호');
    idOff += ids.length;
    out.push(`${name} ${i + 1}회: 사실 ${a.requiredHit.length}/${p.required}, 찾은 ${a.found}, 정답표 밖 ${a.unmatched.length} (식별번호 오탐 ${ids.length}), ${a.seconds}초${a.missed.length ? `, 놓침 ${a.missed.join(',')}` : ''}`);
  }
}
console.log(out.join('\n'));
console.log(JSON.stringify({ model: r.model, runs, recall: `${hit}/${req}`, onTable: `${found - off}/${found}`, offTable: off, idOffTable: idOff }));
