(function () {
  'use strict';

  function collectionEvidence(findings) {
    const items = new Map();
    for (const finding of findings) {
      if (finding.kind !== 'collection' || !finding.path) continue;
      const label = (finding.label ?? finding.item ?? '').trim();
      if (!label) continue;

      const lines = (finding.lines ?? [finding.line]).filter(line => Number.isInteger(line) && line > 0);
      if (!lines.length) continue;

      if (!items.has(label)) items.set(label, new Map());
      const files = items.get(label);
      if (!files.has(finding.path)) files.set(finding.path, new Set());
      const fileLines = files.get(finding.path);
      for (const line of lines) fileLines.add(line);
    }

    return Array.from(items, ([label, files]) => ({
      label,
      locations: Array.from(files, ([path, lines]) => ({ path, lines: Array.from(lines).sort((a, b) => a - b) })),
    }));
  }

  function makeDraft({ items, purpose, retention, refusal }) {
    const check = value => value.trim() || '확인 필요';
    const selectedItems = Array.from(new Set(items.split(/\r?\n/).map(item => item.trim()).filter(Boolean)));

    return [
      '개인정보 수집·이용 동의서 (초안)',
      '',
      `수집·이용 목적: ${check(purpose)}`,
      `수집 항목: ${check(selectedItems.join(', '))}`,
      `보유 및 이용 기간: ${check(retention)}`,
      '',
      '이용자는 개인정보 수집·이용에 대한 동의를 거부할 권리가 있습니다.',
      `동의 거부 시 불이익: ${check(refusal)}`,
      '',
      '□ 동의함  □ 동의하지 않음',
    ].join('\n');
  }

  const api = { collectionEvidence, makeDraft };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.ReleaseConsent = api;
})();
