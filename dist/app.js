(function () {
  'use strict';

  const privacy = window.ReleasePrivacy;
  const extra = window.ReleaseExtra;
  const consent = window.ReleaseConsent;
  const get = id => document.getElementById(id);
  const box = {
    source: get('source-code'), input: get('file-input'), folder: get('folder-input'),
    drop: get('drop-area'), fileList: get('file-list'), sourceStatus: get('source-status'),
    scan: get('scan'), exampleTools: get('example-tools'), before: get('example-before'), after: get('example-after'),
    summary: get('result-summary'), empty: get('empty-results'), report: get('report'),
    stats: get('stats'), flow: get('flow-list'), findings: get('findings'), filters: get('filters'),
    compare: get('comparison'), baselineName: get('baseline-name'), delta: get('delta'), deltaDetail: get('delta-detail'),
    save: get('save-report'), copy: get('copy-all'), action: get('action-status'),
    keep: get('keep-baseline'), record: get('save-record'),
    ai: get('ai-check'), aiSection: get('ai-section'), aiSummary: get('ai-summary'), aiStats: get('ai-stats'), aiFindings: get('ai-findings'),
    aiCompare: get('ai-compare'), aiCopy: get('ai-copy'), aiSelectAll: get('ai-select-all'), aiNext: get('ai-next'),
    dialog: get('prompt-dialog'), prompt: get('prompt-text'),
    shopBefore: get('shop-before'), shopAfter: get('shop-after'),
    extraStats: get('extra-stats'), extraSummary: get('extra-summary'), extraFindings: get('extra-findings'),
    extraCopy: get('extra-copy'), extraShop: get('extra-shop'), extraLimits: get('extra-limits'),
    repoUrl: get('repo-url'), repoFetch: get('repo-fetch'), siteUrl: get('site-url'), siteFetch: get('site-fetch'),
    consentSection: get('consent-section'), consentDetails: get('consent-details'),
    consentEvidence: get('consent-evidence-list'), consentEmpty: get('consent-evidence-empty'),
    consentPreview: get('consent-preview'), consentCopy: get('consent-copy'), consentStatus: get('consent-copy-status'),
  };
  const consentFields = {
    items: get('consent-items'), purpose: get('consent-purpose'),
    retention: get('consent-retention'), refusal: get('consent-refusal'),
  };

  // 가상 쇼핑몰 예시에 쓰는 가짜 service_role 키. 실행할 때 조립하며 실제로 쓸 수 있는 키가 아닙니다.
  const fakeJwt = role => [{ alg: 'HS256', typ: 'JWT' }, { iss: 'supabase', ref: 'demo-shop', role }]
    .map(part => btoa(JSON.stringify(part)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')).join('.') + '.demo' + 'S1gnature0nly4Sample';

  const examples = {
    before: [
      { path: 'src/diary.html', content: '<form><input name="email" type="email"><textarea name="journal"></textarea></form>' },
      { path: 'src/diary-handler.js', content: [
        'const { email, journal } = await request.json();',
        'await db.from("diary").insert({ email, journal });',
        'await fetch("https://model.example/api/summary", {',
        '  method: "POST", body: JSON.stringify({ journal })',
        '});',
      ].join('\n') },
    ],
    after: [
      { path: 'src/diary.html', content: '<form><input name="email" type="email"><textarea name="journal"></textarea></form>' },
      { path: 'src/diary-handler.js', content: [
        'const { email, journal } = await request.json();',
        'await db.from("diary").insert({ email, journal });',
        'return { saved: true };',
      ].join('\n') },
      { path: 'docs/privacy-policy.md', content: '# 가상 일기 앱의 개인정보 안내 문서 예시\n이메일과 일기를 사용자 계정 및 보관 기능에 사용합니다.' },
    ],
    shopBefore: [
      { path: 'src/components/AdminOrders.jsx', content: [
        "'use client';",
        "import { createClient } from '@supabase/supabase-js';",
        `const supabase = createClient(SUPABASE_URL, "${fakeJwt('service_role')}");`,
        "export const loadOrders = () => supabase.from('orders').select('*');",
      ].join('\n') },
      { path: 'src/lib/ask.js', content: [
        `const key = import.meta.env.${'VITE_'}OPENAI_API_KEY;`, // 이 앱 자체를 사이트 점검할 때 잡히지 않게 나눠 씀
        'export const ask = question => fetch("/api/ask", { method: "POST", headers: { "x-key": key }, body: question });',
      ].join('\n') },
      { path: 'server/orders.js', content: [
        "router.get('/orders', async (req, res) => {",
        "  const rows = await db.query('SELECT name, phone, address FROM orders');",
        '  res.json(rows);',
        '});',
      ].join('\n') },
      { path: 'supabase/migrations/001_orders.sql', content: [
        'create table orders (',
        '  id bigint primary key,',
        '  user_id uuid,',
        '  name text,',
        '  phone text,',
        '  address text',
        ');',
      ].join('\n') },
    ],
    shopAfter: [
      { path: 'src/components/AdminOrders.jsx', content: [
        "'use client';",
        "export const loadOrders = () => fetch('/api/orders').then(res => res.json());",
      ].join('\n') },
      { path: 'src/lib/ask.js', content: 'export const ask = question => fetch("/api/ask", { method: "POST", body: question });' },
      { path: 'server/orders.js', content: [
        "router.get('/orders', requireAuth, async (req, res) => {",
        "  const rows = await db.query('SELECT name, phone, address FROM orders WHERE user_id = $1', [req.user.id]);",
        '  res.json(rows);',
        '});',
      ].join('\n') },
      { path: 'supabase/migrations/001_orders.sql', content: [
        'create table orders (',
        '  id bigint primary key,',
        '  user_id uuid,',
        '  name text,',
        '  phone text,',
        '  address text',
        ');',
        'alter table orders enable row level security;',
        'create policy "own orders" on orders for select to authenticated using (auth.uid() = user_id);',
      ].join('\n') },
    ],
  };
  const demoLabels = {
    before: '가상 일기 앱 · 수정 전', after: '가상 일기 앱 · 수정 후',
    shopBefore: '가상 쇼핑몰 · 수정 전', shopAfter: '가상 쇼핑몰 · 수정 후',
  };
  const demoKind = version => (version && version.startsWith('shop') ? 'shop' : 'sample');

  const files = new Map();
  const encoder = new TextEncoder();
  const FILTERS = ['collection', 'storage', 'transfer', 'review'];
  const FLOW = FILTERS.slice(0, 3);
  const stageLabel = { collection: '수집', storage: '저장', transfer: '외부 전송', review: '문서 확인' };
  let demo = null;
  let lastScan = null;
  const baselines = { sample: null, own: null, shop: null };
  let activeFilter = 'all';
  let loadingFiles = false;
  let sourceInfo = null; // 주소로 가져온 경우 { type: 'github' | 'site', label }
  let consentItemsEdited = false;

  function make(tag, className, value) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value !== undefined) el.textContent = value;
    return el;
  }

  function button(label, className, action) {
    const item = make('button', className, label);
    item.type = 'button';
    item.addEventListener('click', action);
    return item;
  }

  function renderedLocation(item) {
    if (!item.path) return '';
    return `${item.path}${item.line ? `:${item.line}` : ''}`;
  }

  function syncInputs() {
    const list = demo ? examples[demo] : Array.from(files.values());
    box.fileList.replaceChildren();
    box.fileList.hidden = list.length === 0;
    for (const item of list) {
      const row = make('div', 'file-row');
      row.append(make('span', '', item.path));
      if (!demo) {
        const remove = button('제외', 'text-button', () => {
          files.delete(item.path);
          invalidate();
          syncInputs();
        });
        remove.setAttribute('aria-label', `${item.path} 제외`);
        row.append(remove);
      }
      box.fileList.append(row);
    }
    box.exampleTools.hidden = !demo;
    box.before.setAttribute('aria-pressed', String(demo === 'before'));
    box.after.setAttribute('aria-pressed', String(demo === 'after'));
    box.shopBefore.setAttribute('aria-pressed', String(demo === 'shopBefore'));
    box.shopAfter.setAttribute('aria-pressed', String(demo === 'shopAfter'));
    box.scan.disabled = loadingFiles || (!demo && !files.size && !box.source.value.trim());
    box.repoFetch.disabled = loadingFiles;
    box.siteFetch.disabled = loadingFiles;
  }

  function invalidate() {
    if (!lastScan) return;
    lastScan = null;
    box.empty.hidden = false;
    box.report.hidden = true;
    box.save.hidden = true;
    box.summary.textContent = '입력이 바뀌었습니다. 점검 버튼을 눌러 결과를 갱신하세요.';
    box.action.textContent = '';
    box.keep.disabled = true;
    box.copy.disabled = true;
    box.save.disabled = true;
    box.record.disabled = true;
    box.ai.disabled = true;
    box.aiSection.hidden = true;
    box.extraCopy.disabled = true;
    box.consentSection.hidden = true;
  }

  async function receiveFiles(selected, { fromFolder = false } = {}) {
    if (loadingFiles) return;
    loadingFiles = true;
    demo = null;
    sourceInfo = null;
    // 폴더는 현재 파일 목록 전체를 대체한다. 삭제된 파일은 용량 계산과 재점검에서 모두 빠진다.
    if (fromFolder) files.clear();
    invalidate();
    syncInputs();
    let loaded = 0;
    let skipped = 0;
    let bytes = Array.from(files.values()).reduce((total, file) => total + file.bytes, 0);
    try {
      for (const file of selected) {
        const path = file.webkitRelativePath || file.name;
        const previous = files.get(path);
        const nextSize = bytes - (previous?.bytes ?? 0) + file.size;
        if (!privacy.isSourceFile(path) || file.size > privacy.MAX_FILE_BYTES
          || nextSize > privacy.MAX_TOTAL_BYTES || (!previous && files.size >= privacy.MAX_FILES)) {
          skipped++;
          continue;
        }
        try {
          const content = await file.text();
          if (content.includes('\0')) {
            skipped++;
            continue;
          }
          files.set(path, { path, content, bytes: file.size });
          bytes = nextSize;
          loaded++;
        } catch {
          skipped++;
        }
      }
    } finally {
      loadingFiles = false;
      const ignored = skipped ? ` ${skipped}개 제외(지원 형식·용량·개수 제한 또는 읽기 오류).` : '';
      if (fromFolder) {
        const pasted = Boolean(box.source.value.trim());
        const message = loaded
          ? `선택한 폴더의 소스 파일 ${loaded}개로 목록을 갱신했습니다.${pasted ? ' 붙여넣은 코드도 함께 점검합니다.' : ''}`
          : `선택한 폴더에 점검할 소스 파일이 없습니다. 이전 파일 목록을 비웠습니다. ${pasted ? '붙여넣은 코드만 점검합니다.' : '다른 폴더나 파일을 선택하세요.'}`;
        box.sourceStatus.textContent = message + ignored;
      } else {
        box.sourceStatus.textContent = `소스 파일 ${loaded}개를 준비했습니다.${ignored}`;
      }
      invalidate();
      syncInputs();
    }
  }

  function inputFiles() {
    if (demo) return examples[demo];
    const selected = Array.from(files.values());
    const pasted = box.source.value;
    if (!pasted.trim()) return selected;
    const bytes = encoder.encode(pasted).length;
    const selectedBytes = selected.reduce((total, file) => total + file.bytes, 0);
    if (bytes > privacy.MAX_FILE_BYTES || selectedBytes + bytes > privacy.MAX_TOTAL_BYTES) {
      throw new Error('붙여넣은 코드가 크기 제한을 넘었습니다. 256 KB 이하로 줄이거나 파일 수를 줄여 주세요.');
    }
    return [...selected, { path: '붙여넣은 코드', content: pasted }];
  }

  function showStats(summary) {
    box.stats.replaceChildren(...FILTERS.map(kind => {
      const stat = make('div', 'stat');
      stat.dataset.kind = kind;
      stat.append(make('small', '', stageLabel[kind]), make('strong', '', String(summary.counts[kind])));
      return stat;
    }));
  }

  function showFlow(summary) {
    if (!summary.groups.length) {
      box.flow.replaceChildren(make('p', 'finding-empty', '선택한 코드에서 수집·저장·외부 전송 단서를 찾지 못했습니다.'));
      return;
    }
    box.flow.replaceChildren(...summary.groups.map(group => {
      const row = make('div', 'flow-row');
      row.append(make('strong', '', group.label));
      for (const stage of FLOW) {
        const count = group.stages[stage].length;
        const entry = make('span', `flow-cell${count ? ' is-found' : ''}`, count ? `${stageLabel[stage]} ${count}` : `${stageLabel[stage]} —`);
        entry.dataset.kind = stage;
        row.append(entry);
      }
      return row;
    }));
  }

  function findingCard(item) {
    const card = make('article', 'finding');
    const title = make('h4');
    title.append(make('span', 'tag', stageLabel[item.kind]), make('span', '', item.label));
    card.append(title);
    const where = [renderedLocation(item), item.destination].filter(Boolean).join(' · ');
    if (where) card.append(make('p', 'location', where));
    card.append(make('p', '', item.reason), make('p', 'next-action', item.action));
    return card;
  }

  function showFindings() {
    const summary = lastScan.summary;
    box.filters.replaceChildren(...['all', ...FILTERS].map(kind => {
      const label = kind === 'all' ? `전체 ${summary.findings.length}` : `${stageLabel[kind]} ${summary.counts[kind]}`;
      const tab = button(label, 'filter', () => {
        activeFilter = kind;
        showFindings();
        box.filters.querySelector('[aria-pressed="true"]')?.focus();
      });
      tab.setAttribute('aria-pressed', String(kind === activeFilter));
      return tab;
    }));
    const visible = summary.findings.filter(item => activeFilter === 'all' || item.kind === activeFilter);
    box.findings.replaceChildren(...(visible.length ? visible.map(findingCard) : [
      make('p', 'finding-empty', '이 범위에서 표시할 단서가 없습니다. 실제 설정과 다른 코드 경로는 별도로 확인하세요.'),
    ]));
  }

  function showDelta() {
    const baseline = baselines[lastScan.kind];
    box.compare.hidden = !baseline;
    if (!baseline) return;
    const delta = privacy.compare(baseline.summary, lastScan.summary);
    box.baselineName.textContent = `기준: ${baseline.label} (${baseline.summary.fileCount}개 파일)`;
    const counts = make('div', 'delta-counts');
    counts.append(
      make('strong', '', `새 단서 ${delta.added.length}`),
      make('strong', '', `이번에 안 보인 단서 ${delta.absent.length}`),
      make('span', '', `변화 없음 ${delta.unchanged.length}`),
    );
    box.delta.replaceChildren(counts);
    const list = make('ul', 'delta-list');
    if (baseline.paths) {
      const currentPaths = new Set(lastScan.paths);
      const missing = baseline.paths.filter(path => !currentPaths.has(path));
      if (missing.length) {
        const names = missing.slice(0, 3).join(', ') + (missing.length > 3 ? ` 외 ${missing.length - 3}개` : '');
        list.append(make('li', '', `이번 점검에서 빠진 파일: ${names}. 파일이 빠져 단서가 줄었을 수 있습니다.`));
      }
    }
    if (delta.absent.some(item => item.kind === 'review') && lastScan.summary.policyFiles) {
      list.append(make('li', '', '파일 이름이나 경로에서 개인정보 안내 문서를 찾았습니다. 문서 내용은 확인하지 않았습니다.'));
    }
    for (const [label, items] of [['추가', delta.added], ['이번에 안 보임', delta.absent]]) {
      for (const item of items.slice(0, 4)) {
        const location = renderedLocation(item);
        list.append(make('li', '', [label, stageLabel[item.kind], item.label, location].filter(Boolean).join(' · ')));
      }
      if (items.length > 4) list.append(make('li', '', `외 ${items.length - 4}개는 저장한 리포트에서 볼 수 있습니다.`));
    }
    box.deltaDetail.replaceChildren(...(list.childElementCount ? [list] : []));
  }

  function renderResult(keepDraft) {
    const summary = lastScan.summary;
    box.empty.hidden = true;
    box.report.hidden = false;
    box.save.hidden = false;
    box.save.disabled = false;
    box.keep.disabled = false;
    box.record.disabled = false;
    box.ai.disabled = false;
    box.aiSection.hidden = true;
    box.copy.disabled = summary.findings.length === 0;
    box.action.textContent = '';
    box.summary.textContent = `${lastScan.label} · ${summary.fileCount}개 파일 · 코드 단서 ${summary.findings.length}개`;
    showStats(summary);
    showFlow(summary);
    showDelta();
    showFindings();
    showExtra();
    if (!keepDraft) {
      for (const field of Object.values(consentFields)) field.value = '';
      consentItemsEdited = false;
      box.consentDetails.open = false;
    }
    box.consentSection.hidden = false;
    showConsentEvidence();
  }

  function showConsentEvidence() {
    const aiFindings = lastAi?.scan === lastScan ? lastAi.findings : [];
    const evidence = consent.collectionEvidence([...lastScan.summary.findings, ...aiFindings]);
    box.consentEvidence.replaceChildren(...evidence.map(({ label, locations }) => {
      const row = make('li');
      row.append(make('strong', '', label));
      for (const { path, lines } of locations) row.append(make('code', '', `${path}:${lines.join(', ')}`));
      return row;
    }));
    box.consentEvidence.hidden = evidence.length === 0;
    box.consentEmpty.hidden = evidence.length > 0;
    if (!consentItemsEdited) consentFields.items.value = evidence.map(({ label }) => label).join('\n');
    showConsentPreview();
  }

  function showConsentPreview() {
    const details = Object.fromEntries(Object.entries(consentFields).map(([key, input]) => [key, input.value]));
    box.consentPreview.value = consent.makeDraft(details);
    box.consentStatus.textContent = '';
  }

  async function copyConsent() {
    const scan = lastScan;
    const preview = box.consentPreview.value;
    const missing = Object.values(consentFields).filter(field => !field.value.trim()).length;
    try {
      await navigator.clipboard.writeText(preview);
      if (scan !== lastScan || box.consentSection.hidden || preview !== box.consentPreview.value) return;
      box.consentStatus.textContent = missing
        ? `초안을 복사했습니다. 확인이 필요한 항목이 ${missing}개 남았습니다.`
        : '초안을 복사했습니다.';
    } catch {
      if (scan !== lastScan || box.consentSection.hidden || preview !== box.consentPreview.value) return;
      box.consentPreview.focus();
      box.consentPreview.select();
      box.consentStatus.textContent = '선택한 미리보기를 Ctrl+C 또는 ⌘C로 복사하세요.';
    }
  }

  // 추가 점검(유료 기능 · 데모 무료): 비밀 키 노출과 로그인 없이 고객 정보 조회.
  function extraCard(item) {
    const card = make('article', 'finding extra-finding');
    const title = make('h4');
    title.append(
      make('span', `tag ${item.check === 'secret' ? 'tag-secret' : 'tag-open'}`, item.check === 'secret' ? (item.where === 'browser' ? '브라우저 노출 키' : '코드에 적힌 키') : '로그인 없이 조회'),
      make('span', '', item.label),
      make('span', `tag ${item.certainty === 'high' ? 'tag-sure' : 'tag-review'}`, item.certainty === 'high' ? '확실' : '확인 필요'),
    );
    card.append(title, make('p', 'location', renderedLocation(item)));
    if (item.masked) card.append(make('p', 'masked', `값: ${item.masked}`));
    card.append(make('p', '', item.reason), make('p', 'next-action', item.action));
    if (item.note) card.append(make('p', '', item.note));
    return card;
  }

  function extraItems(result) {
    return [...result.secrets, ...result.open];
  }

  function showExtra() {
    const result = lastScan.extra;
    const tiles = [['브라우저 노출 키', result.counts.secretBrowser], ['코드에 적힌 키', result.counts.secretRepo], ['로그인 없이 조회', result.counts.open]];
    box.extraStats.replaceChildren(...tiles.map(([label, count]) => {
      const stat = make('div', 'stat');
      stat.dataset.zero = String(count === 0);
      if (count === null) stat.dataset.skip = 'true';
      stat.append(make('small', '', label), make('strong', '', count === null ? '—' : String(count)));
      return stat;
    }));
    const items = extraItems(result);
    let summary = items.length
      ? `단서 ${items.length}개 · 키 값은 앞부분만 보여 주고, 수정 프롬프트에도 넣지 않습니다.`
      : '비밀 키 노출과 로그인 없이 조회되는 곳의 단서를 찾지 못했습니다. 아래 ‘보지 못하는 것’도 확인하세요.';
    if (lastScan.kind === 'shop' && demo === 'shopAfter') {
      const before = extraItems(extra.analyzeExtra(examples.shopBefore)).length;
      summary = `수정 전 예시 ${before}개 → 수정 후 ${items.length}개. ${summary}`;
    }
    if (result.site) summary += ' 사이트 주소 점검은 서버 코드를 볼 수 없어 ‘로그인 없이 조회’는 판단하지 않았습니다.';
    box.extraSummary.textContent = summary;
    box.extraFindings.replaceChildren(...items.map(extraCard));
    box.extraCopy.disabled = items.length === 0;
    box.extraShop.hidden = lastScan.kind === 'shop';
  }

  function run() {
    let selected;
    try {
      selected = inputFiles();
    } catch (error) {
      box.sourceStatus.textContent = error.message;
      return;
    }
    if (!selected.length) return;
    const label = demo ? demoLabels[demo] : sourceInfo ? sourceInfo.label : '내 프로젝트';
    const siteOnly = !demo && sourceInfo && sourceInfo.type === 'site' && selected.every(file => file.delivery === 'browser');
    // 입력 변경과 새 가져오기는 invalidate()로 구분하고, 예시는 버전까지 비교합니다.
    const keepDraft = lastScan?.label === label;
    lastScan = { label, kind: demo ? demoKind(demo) : 'own', paths: selected.map(file => file.path),
      summary: privacy.analyze(selected), extra: extra.analyzeExtra(selected, { site: siteOnly }) };
    activeFilter = 'all';
    renderResult(keepDraft);
  }

  function sample(version, includeBaseline = false) {
    demo = version;
    if (includeBaseline) baselines.sample = { label: '가상 일기 앱 · 수정 전', summary: privacy.analyze(examples.before) };
    box.sourceStatus.textContent = '가상 예시만 점검합니다. 입력해 둔 내 코드는 분석에 섞이지 않습니다.';
    syncInputs();
    run();
    if (demoKind(version) === 'shop') get('extra-section').scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  // ---- 주소로 가져오기 ----
  function importFiles(list, info, message) {
    invalidate();
    demo = null;
    files.clear();
    for (const file of list) files.set(file.path, { ...file, bytes: encoder.encode(file.content).length });
    sourceInfo = info;
    box.consentSection.hidden = true;
    syncInputs();
    box.sourceStatus.textContent = message;
    run();
  }

  async function mapLimit(items, limit, work) {
    const results = new Array(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await work(items[index]);
      }
    }));
    return results;
  }

  // GitHub 공개 저장소: 브라우저가 GitHub에서 직접 받습니다(출시전검 서버를 거치지 않음).
  async function importRepo() {
    if (loadingFiles) return;
    const match = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([^/\s]+)(?:\/([^\s]*?))?)?\/?$/i.exec(box.repoUrl.value.trim());
    if (!match) {
      box.sourceStatus.textContent = 'https://github.com/소유자/저장소 형식의 공개 저장소 주소를 넣어 주세요.';
      return;
    }
    const [, owner, repo, givenRef, subPath = ''] = match;
    loadingFiles = true;
    syncInputs();
    box.sourceStatus.textContent = `GitHub ${owner}/${repo}에서 파일 목록을 가져오는 중입니다.`;
    const api = path => fetch(`https://api.github.com/repos/${owner}/${repo}${path}`, { headers: { Accept: 'application/vnd.github+json' } });
    try {
      let ref = givenRef;
      if (!ref) {
        const info = await api('');
        if (!info.ok) throw new Error(info.status === 404 ? '공개 저장소를 찾지 못했습니다. 비공개 저장소는 파일 선택으로 올려 주세요.' : info.status === 403 ? 'GitHub 요청 한도(시간당 60회)에 걸렸습니다. 잠시 후 다시 시도하세요.' : `GitHub가 ${info.status} 응답을 돌려줬습니다.`);
        ref = (await info.json()).default_branch;
      }
      const treeResponse = await api(`/git/trees/${encodeURIComponent(ref)}?recursive=1`);
      if (!treeResponse.ok) throw new Error(treeResponse.status === 403 ? 'GitHub 요청 한도(시간당 60회)에 걸렸습니다. 잠시 후 다시 시도하세요.' : '저장소의 파일 목록을 가져오지 못했습니다. 브랜치 이름을 확인하세요.');
      const tree = await treeResponse.json();
      const prefix = subPath.replace(/\/+$/, '');
      const testLike = path => /(?:^|\/)(?:__tests__|tests?|spec|e2e|fixtures?|examples?|docs?)\//i.test(path) || /\.(?:test|spec)\./i.test(path);
      const candidates = tree.tree
        .filter(item => item.type === 'blob' && (!prefix || item.path.startsWith(`${prefix}/`)) && privacy.isSourceFile(item.path))
        .sort((a, b) => Number(testLike(a.path)) - Number(testLike(b.path)) || a.path.localeCompare(b.path));
      const picked = [];
      let bytes = 0;
      let skipped = 0;
      for (const item of candidates) {
        if (item.size > privacy.MAX_FILE_BYTES || picked.length >= privacy.MAX_FILES || bytes + item.size > privacy.MAX_TOTAL_BYTES) { skipped++; continue; }
        picked.push(item);
        bytes += item.size;
      }
      if (!picked.length) throw new Error('점검할 소스 파일을 찾지 못했습니다.');
      box.sourceStatus.textContent = `GitHub ${owner}/${repo}에서 파일 ${picked.length}개를 받는 중입니다.`;
      const loaded = await mapLimit(picked, 6, async item => {
        const url = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${item.path.split('/').map(encodeURIComponent).join('/')}`;
        try {
          const response = await fetch(url);
          if (!response.ok) return null;
          const content = await response.text();
          return content.includes('\0') ? null : { path: item.path, content };
        } catch {
          return null;
        }
      });
      const list = loaded.filter(Boolean);
      if (!list.length) throw new Error('GitHub에서 점검할 파일을 받지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.');
      const failed = picked.length - list.length;
      const notes = [skipped && `개수·크기 제한으로 ${skipped}개 제외`, failed && `받지 못한 파일 ${failed}개`, tree.truncated && '저장소가 커서 목록 일부만 받음'].filter(Boolean);
      loadingFiles = false;
      importFiles(list, { type: 'github', label: `GitHub ${owner}/${repo}${prefix ? `/${prefix}` : ''}` },
        `GitHub ${owner}/${repo}(${ref})에서 소스 파일 ${list.length}개를 가져와 점검했습니다${notes.length ? ` · ${notes.join(' · ')}` : ''}.`);
    } catch (error) {
      box.sourceStatus.textContent = error instanceof TypeError ? 'GitHub에 연결하지 못했습니다. 네트워크를 확인하세요.' : error.message;
    } finally {
      loadingFiles = false;
      syncInputs();
    }
  }

  // 배포된 사이트(유료 기능 · 데모 무료): 다른 사이트 파일은 브라우저가 직접 못 읽어 서버 함수가 일반 방문처럼 가져옵니다.
  async function importSite() {
    if (loadingFiles) return;
    const url = box.siteUrl.value.trim();
    if (!url) {
      box.sourceStatus.textContent = '점검할 사이트 주소를 넣어 주세요.';
      return;
    }
    loadingFiles = true;
    syncInputs();
    box.sourceStatus.textContent = '사이트의 첫 페이지와 스크립트를 가져오는 중입니다.';
    try {
      const response = await fetch('/api/fetch-site', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || '사이트를 가져오지 못했습니다.');
      if (!Array.isArray(data.files) || !data.files.length) throw new Error('사이트에서 점검할 파일을 받지 못했습니다.');
      const skip = data.skipped || {};
      const notes = [skip.otherSite && `다른 사이트 스크립트 ${skip.otherSite}개 건너뜀`, skip.tooLarge && `너무 큰 파일 ${skip.tooLarge}개 제외`,
        skip.failed && `받지 못한 파일 ${skip.failed}개`, skip.overLimit && `개수 제한으로 ${skip.overLimit}개 제외`].filter(Boolean);
      const host = new URL(data.site).host;
      loadingFiles = false;
      importFiles(data.files, { type: 'site', label: `사이트 ${host}` },
        `${host}에서 화면 파일 ${data.files.length}개(페이지 1 · 스크립트 ${data.files.length - 1})를 가져와 점검했습니다${notes.length ? ` · ${notes.join(' · ')}` : ''}. 서버 코드는 볼 수 없습니다.`);
    } catch (error) {
      box.sourceStatus.textContent = error instanceof TypeError ? '사이트 가져오기 기능에 연결하지 못했습니다. 공개 웹앱에서 시도하세요.' : error.message;
    } finally {
      loadingFiles = false;
      syncInputs();
    }
  }

  function saveReport() {
    if (!lastScan) return;
    const baseline = baselines[lastScan.kind];
    const snapshot = {
      title: '출시전검 점검 기록',
      source: lastScan.label,
      scopes: lastScan.summary.counts,
      fileCount: lastScan.summary.fileCount,
      evidence: lastScan.summary.findings.map(({ key, ...item }) => item),
      comparison: baseline ? privacy.compare(baseline.summary, lastScan.summary) : undefined,
      // 인용문뿐 아니라 AI 설명에도 원문이 들어갈 수 있어 위치와 분류만 내보냅니다.
      aiFindings: lastAi?.scan === lastScan
        ? lastAi.findings.map(({ kind, item, path, line, destination, confidence }) => ({ kind, item, path, line, destination, confidence }))
        : undefined,
      extraChecks: {
        plan: '유료 기능(로그인 사용자 전용) · 데모에서는 무료',
        counts: lastScan.extra.counts,
        findings: extraItems(lastScan.extra).map(({ reason, action, ...item }) => item),
        limits: extra.LIMITS,
      },
      limits: '문자열과 코드 패턴을 기준으로 찾은 단서입니다. 적용 범위, 데이터 이동 및 설정은 직접 확인해야 합니다.',
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json;charset=utf-8' }));
    const anchor = make('a');
    anchor.href = url;
    anchor.download = '출시전검_점검리포트.json';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    box.action.textContent = '점검 리포트를 저장했습니다.';
  }

  // 점검 기록 저장: 코드 분석은 브라우저에서만 하고, 날짜와 항목별 단서 수만 보냅니다.
  const RECORD_ENDPOINT = 'https://tsdpfnutbqhfhvgeovte.supabase.co/rest/v1/check_records';
  const RECORD_KEY = 'sb_publishable_8wzrtT95fxYEVuKHiTr1IQ_xe95G0VO';

  function localDate() {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-');
  }

  async function saveRecord() {
    const scan = lastScan;
    if (!scan) return;
    const { counts } = scan.summary;
    const record = {
      checked_on: localDate(),
      collection_count: counts.collection,
      storage_count: counts.storage,
      transfer_count: counts.transfer,
      review_count: counts.review,
    };
    // 같은 점검에서 AI 심층 점검을 했다면 AI가 찾은 단계별 개수만 함께 남깁니다.
    const ai = lastAi?.scan === scan ? lastAi.findings : null;
    if (ai) {
      for (const kind of FLOW) record[`ai_${kind}_count`] = ai.filter(item => item.kind === kind).length;
    }
    box.record.disabled = true;
    box.action.textContent = '점검 기록을 저장하는 중입니다.';
    try {
      const response = await fetch(RECORD_ENDPOINT, {
        method: 'POST',
        headers: { apikey: RECORD_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(record),
      });
      if (!response.ok) throw new Error(String(response.status));
      if (scan === lastScan) box.action.textContent = `점검 기록을 저장했습니다. (${record.checked_on} · 단서 ${scan.summary.findings.length}개${ai ? ` · AI 단서 ${ai.length}개` : ''})`;
    } catch {
      if (scan === lastScan) box.action.textContent = '점검 기록을 저장하지 못했습니다. 잠시 후 다시 시도하세요.';
    } finally {
      if (scan === lastScan) box.record.disabled = false;
    }
  }

  // AI 심층 점검: 누르고 동의했을 때만 선택한 코드를 /api/ai-check로 보냅니다.
  const AI_MAX_FILES = 20;
  const AI_MAX_CHARS = 60000;
  const confidenceLabel = { high: '확신 높음', medium: '확신 보통', low: '확신 낮음' };

  // AI 결과와 비교 기준: 수정 프롬프트를 복사한 시점의 AI 결과를 같은 종류(가상 예시/내 코드)의 기준으로 둡니다.
  let lastAi = null;
  const aiBaselines = { sample: null, own: null, shop: null };
  const picked = new Set();

  function updateAiCopy() {
    box.aiCopy.disabled = picked.size === 0;
    box.aiCopy.textContent = picked.size ? `선택한 단서 ${picked.size}개로 수정 프롬프트 복사` : '선택한 단서로 수정 프롬프트 복사';
    const all = lastAi && lastAi.findings.length && picked.size === lastAi.findings.length;
    box.aiSelectAll.textContent = all ? '모두 해제' : '모두 선택';
    box.aiSelectAll.disabled = !lastAi || !lastAi.findings.length;
  }

  // 측정 스크립트와 같은 분류로 맞추고 규칙이 한 카드에 묶은 줄도 각각 대조합니다.
  const ruleItemNames = { '비밀번호': '인증 정보', '항목 확인 필요': '기타', '계정 식별자': '기타' };
  function evidenceKey(finding, line = finding.line) {
    const item = finding.item ?? ruleItemNames[finding.label] ?? finding.label;
    return JSON.stringify([finding.kind, item, finding.path, line]);
  }

  function aiCard(item, onlyAi) {
    const card = make('article', 'finding ai-finding');
    const pick = make('label', 'pick');
    const check = make('input');
    check.type = 'checkbox';
    check.checked = picked.has(item);
    card.classList.toggle('is-picked', check.checked);
    check.addEventListener('change', () => {
      if (check.checked) picked.add(item); else picked.delete(item);
      card.classList.toggle('is-picked', check.checked);
      updateAiCopy();
    });
    pick.append(check, make('span', '', '수정 프롬프트에 넣기'));
    card.append(pick);
    const title = make('h4');
    title.append(make('span', 'tag', stageLabel[item.kind]), make('span', '', item.item));
    title.append(make('span', `tag tag-${item.confidence}`, confidenceLabel[item.confidence]));
    if (onlyAi) title.append(make('span', 'tag tag-new', 'AI만 찾음'));
    card.append(title);
    card.append(make('p', 'location', [`${item.path}:${item.line}`, item.destination].filter(Boolean).join(' · ')));
    card.append(make('code', 'quote', item.quote));
    card.append(make('p', '', item.reason), make('p', 'next-action', item.action));
    return card;
  }

  async function aiCheck() {
    if (!lastScan) return;
    let selected;
    try { selected = inputFiles(); } catch (error) { box.action.textContent = error.message; return; }
    const chars = selected.reduce((total, file) => total + file.content.length, 0);
    if (selected.length > AI_MAX_FILES || chars > AI_MAX_CHARS) {
      box.action.textContent = `AI 심층 점검은 파일 ${AI_MAX_FILES}개, 코드 ${AI_MAX_CHARS.toLocaleString('ko-KR')}자까지 보낼 수 있습니다. (현재 ${selected.length}개 · ${chars.toLocaleString('ko-KR')}자)`;
      return;
    }
    if (!window.confirm(`선택한 코드 ${selected.length}개 파일(${chars.toLocaleString('ko-KR')}자)을 AI 분석 서버로 보냅니다.\n코드는 분석에만 쓰고 저장하지 않습니다. 비밀번호·API 키가 들어 있다면 지우고 보내세요.\n\n계속할까요?`)) return;
    const scan = lastScan;
    box.ai.disabled = true;
    const started = Date.now();
    const waiting = () => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      box.action.textContent = `AI가 코드를 읽고 있습니다 · ${seconds}초 경과 (보통 30초~1분)`;
    };
    waiting();
    const timer = setInterval(() => { if (scan === lastScan) waiting(); }, 1000);
    try {
      const response = await fetch('/api/ai-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: selected.map(({ path, content }) => ({ path, content })) }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || !Array.isArray(data.findings)) throw new Error((data && data.error) || 'AI 심층 점검에 실패했습니다. 잠시 후 다시 시도하세요.');
      if (scan !== lastScan) return;
      lastAi = { scan, kind: scan.kind, label: scan.label, paths: selected.map(file => file.path), findings: data.findings, picked: [] };
      if (!box.consentSection.hidden) showConsentEvidence();
      picked.clear();
      const ruleKeys = new Set(scan.summary.findings.flatMap(item => item.lines.map(line => evidenceKey(item, line))));
      const onlyAi = new Set(data.findings.filter(item => !ruleKeys.has(evidenceKey(item))));
      box.aiSummary.textContent = `AI 단서 ${data.findings.length}개 · 규칙 점검에 없던 단서 ${onlyAi.size}개${data.dropped ? ` · 근거를 확인하지 못해 제외 ${data.dropped}개` : ''}${data.effort === 'low' ? ' · 답이 길어 간단히 다시 분석함' : ''}`;
      box.aiStats.replaceChildren(...FLOW.map(kind => {
        const stat = make('div', 'stat');
        stat.dataset.kind = kind;
        stat.append(make('small', '', stageLabel[kind]), make('strong', '', String(data.counts[kind] || 0)));
        return stat;
      }));
      box.aiFindings.replaceChildren(...(data.findings.length
        ? data.findings.map(item => aiCard(item, onlyAi.has(item)))
        : [make('p', 'finding-empty', 'AI가 수집·저장·외부 전송 단서를 찾지 못했습니다.')]));
      showAiCompare();
      updateAiCopy();
      box.aiNext.textContent = box.aiCompare.hidden
        ? '고칠 단서를 골라 수정 프롬프트로 복사하세요. 복사한 시점의 결과가 다음 AI 점검의 비교 기준이 됩니다.'
        : '위 비교에서 고친 단서가 사라졌는지 확인하세요. 남은 단서를 골라 다시 복사할 수 있습니다.';
      box.aiSection.hidden = false;
      box.action.textContent = `AI 심층 점검을 마쳤습니다 (${Math.round((Date.now() - started) / 1000)}초). 아래 결과를 확인하세요.`;
    } catch (error) {
      if (scan === lastScan) box.action.textContent = error.message;
    } finally {
      clearInterval(timer);
      if (scan === lastScan) box.ai.disabled = false;
    }
  }

  function showAiCompare() {
    const baseline = aiBaselines[lastAi.kind];
    box.aiCompare.hidden = !baseline || baseline === lastAi;
    if (box.aiCompare.hidden) return;
    const delta = privacy.compareAi(baseline, lastAi);
    const counts = make('div', 'delta-counts');
    counts.append(
      make('strong', '', `이번에 안 보인 단서 ${delta.absent.length}`),
      make('strong', '', `새 단서 ${delta.added.length}`),
      make('span', '', `유지 ${delta.unchanged.length}`),
    );
    const parts = [make('h4', '', `이전 AI 점검과 비교 · ${baseline.findings.length}개 → ${lastAi.findings.length}개`), counts];
    if (baseline.picked.length) {
      parts.push(make('p', '', `프롬프트로 보낸 단서 ${baseline.picked.length}개 중 ${delta.pickedAbsent.length}개가 이번에 보이지 않습니다.`));
    }
    const list = make('ul', 'delta-list');
    for (const [label, items] of [['이번에 안 보임', delta.absent], ['새 단서', delta.added]]) {
      for (const item of items.slice(0, 5)) list.append(make('li', '', `${label} · ${stageLabel[item.kind]} · ${item.item} · ${item.path}:${item.line}`));
      if (items.length > 5) list.append(make('li', '', `${label} 외 ${items.length - 5}개`));
    }
    if (list.childElementCount) parts.push(list);
    if (delta.addedFiles.length || delta.removedFiles.length) {
      parts.push(make('p', '', `파일 범위가 달라졌습니다.${delta.addedFiles.length ? ` 추가: ${delta.addedFiles.join(', ')}.` : ''}${delta.removedFiles.length ? ` 빠짐: ${delta.removedFiles.join(', ')}.` : ''}`));
    }
    parts.push(make('p', '', '같은 코드에서도 AI가 찾는 단서 수는 달라질 수 있습니다. 선택한 단서와 실제로 수정한 코드를 함께 확인하세요.'));
    box.aiCompare.replaceChildren(...parts);
  }

  async function copyAiPrompt() {
    if (!lastAi || !picked.size) return;
    const items = lastAi.findings.filter(item => picked.has(item));
    lastAi.picked = items;
    aiBaselines[lastAi.kind] = lastAi;
    await copyPrompt(privacy.promptForAi(items, lastAi.paths), box.aiNext);
    box.aiNext.textContent = lastAi.kind === 'sample'
      ? `단서 ${items.length}개로 수정 프롬프트를 복사하고, 지금 결과를 비교 기준으로 두었습니다. 위의 ‘수정 후’를 눌러 고친 코드로 바꾼 뒤 다시 AI 심층 점검을 누르세요.`
      : `단서 ${items.length}개로 수정 프롬프트를 복사하고, 지금 결과를 비교 기준으로 두었습니다. 코드를 고친 뒤 같은 파일을 다시 선택해 점검하고 AI 심층 점검을 누르세요.`;
  }

  async function copyPrompt(prompt, status) {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      status.textContent = '수정 프롬프트를 복사했습니다.';
    } catch {
      box.prompt.value = prompt;
      box.dialog.showModal();
      box.prompt.focus();
      box.prompt.select();
    }
  }

  const demoSteps = [...document.querySelectorAll('[data-demo-step]')];
  const demoTitles = {
    input: '점검할 파일', findings: '수정 전 개인정보 흐름',
    fix: '수정 요청', compare: '수정 전후 비교',
  };
  const demoReports = new Map();

  function getDemoReport(version) {
    if (!demoReports.has(version)) demoReports.set(version, privacy.analyze(examples[version]));
    return demoReports.get(version);
  }

  const routeVersions = [...document.querySelectorAll('[data-flow-version]')];
  const routeRows = [...document.querySelectorAll('[data-flow-field]')];

  function showRoute(version) {
    const report = getDemoReport(version);
    for (const button of routeVersions) {
      button.setAttribute('aria-pressed', String(button.dataset.flowVersion === version));
    }
    for (const row of routeRows) {
      const group = report.groups.find(item => item.id === row.dataset.flowField);
      for (const cell of row.querySelectorAll('[data-flow-kind]')) {
        const findings = group?.stages[cell.dataset.flowKind].length ?? 0;
        cell.dataset.present = String(findings > 0);
        cell.firstElementChild.textContent = findings ? `${findings}개` : '없음';
      }
    }
    get('route-summary').textContent = version === 'before'
      ? `단서 ${report.findings.length}개 · 일기만 외부 요약 요청에 포함`
      : `단서 ${report.findings.length}개 · 외부 요약 요청 제거`;
  }

  function showDemoStep(selected) {
    const stage = selected.dataset.demoStep;
    get('demo-stage-title').textContent = demoTitles[stage];
    get('demo-step-number').textContent = `${demoSteps.indexOf(selected) + 1} / ${demoSteps.length}`;
    for (const step of demoSteps) {
      step.setAttribute('aria-pressed', String(step === selected));
      get(step.getAttribute('aria-controls')).hidden = step !== selected;
    }
    if (stage === 'findings') {
      get('demo-total').textContent = `단서 ${getDemoReport('before').findings.length}개`;
    }
    if (stage === 'compare') {
      const before = getDemoReport('before');
      const after = getDemoReport('after');
      const delta = privacy.compare(before, after);
      get('demo-comparison-total').textContent = `${before.findings.length}개 → ${after.findings.length}개`;
      get('demo-comparison-counts').textContent = `새 단서 ${delta.added.length}개 · 이번에 안 보인 단서 ${delta.absent.length}개 · 유지 ${delta.unchanged.length}개`;
      get('demo-comparison-absent').replaceChildren(...delta.absent.map(item => {
        const row = make('li');
        row.append(make('strong', '', stageLabel[item.kind]), make('code', '', renderedLocation(item) || item.label));
        return row;
      }));
    }
  }

  routeVersions.forEach(button => button.addEventListener('click', () => showRoute(button.dataset.flowVersion)));
  showRoute('before');
  demoSteps.forEach(step => step.addEventListener('click', () => showDemoStep(step)));
  get('demo-copy').addEventListener('click', () => {
    void copyPrompt(privacy.promptFor(getDemoReport('before').findings), get('demo-copy-status'));
  });

  get('pick-files').addEventListener('click', () => box.input.click());
  get('pick-folder').addEventListener('click', () => box.folder.click());
  for (const picker of [box.input, box.folder]) {
    picker.addEventListener('change', () => {
      const received = Array.from(picker.files);
      picker.value = '';
      const fromFolder = picker === box.folder;
      if (fromFolder || received.length) void receiveFiles(received, { fromFolder });
    });
  }
  box.drop.addEventListener('dragover', event => {
    event.preventDefault();
    box.drop.classList.add('is-dragged');
  });
  box.drop.addEventListener('dragleave', () => box.drop.classList.remove('is-dragged'));
  box.drop.addEventListener('drop', event => {
    event.preventDefault();
    box.drop.classList.remove('is-dragged');
    void receiveFiles(Array.from(event.dataTransfer.files));
  });
  box.source.addEventListener('input', () => {
    demo = null;
    box.sourceStatus.textContent = '';
    invalidate();
    syncInputs();
  });
  box.scan.addEventListener('click', run);
  box.repoFetch.addEventListener('click', () => { void importRepo(); });
  box.siteFetch.addEventListener('click', () => { void importSite(); });
  box.repoUrl.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); void importRepo(); } });
  box.siteUrl.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); void importSite(); } });
  document.querySelectorAll('[data-start-example]').forEach(control => {
    control.addEventListener('click', () => {
      sample('before', true);
      get('workspace').scrollIntoView({ block: 'start', behavior: 'instant' });
    });
  });
  box.before.addEventListener('click', () => sample('before'));
  box.shopBefore.addEventListener('click', () => sample('shopBefore'));
  box.shopAfter.addEventListener('click', () => sample('shopAfter'));
  box.extraShop.addEventListener('click', () => sample('shopBefore'));
  box.extraCopy.addEventListener('click', () => {
    if (!lastScan) return;
    const items = extraItems(lastScan.extra);
    void copyPrompt(extra.extraPrompt(items), box.extraSummary).then(() => {
      if (lastScan.kind === 'shop' && demo === 'shopBefore') box.extraSummary.textContent += ' 위의 가상 쇼핑몰 ‘수정 후’를 눌러 고친 코드를 확인하세요.';
    });
  });
  box.extraLimits.replaceChildren(...extra.LIMITS.map(text => make('li', '', text)));
  box.after.addEventListener('click', () => sample('after'));
  get('return-own').addEventListener('click', () => {
    demo = null;
    invalidate();
    box.sourceStatus.textContent = '';
    syncInputs();
    box.source.focus();
  });
  box.keep.addEventListener('click', () => {
    if (!lastScan) return;
    baselines[lastScan.kind] = lastScan;
    showDelta();
    box.action.textContent = '현재 결과를 비교 기준으로 저장했습니다.';
  });
  get('clear-baseline').addEventListener('click', () => {
    baselines[lastScan.kind] = null;
    showDelta();
  });
  box.save.addEventListener('click', saveReport);
  box.record.addEventListener('click', () => { void saveRecord(); });
  box.ai.addEventListener('click', () => { void aiCheck(); });
  box.aiCopy.addEventListener('click', () => { void copyAiPrompt(); });
  box.aiSelectAll.addEventListener('click', () => {
    if (!lastAi) return;
    const all = picked.size === lastAi.findings.length;
    picked.clear();
    if (!all) lastAi.findings.forEach(item => picked.add(item));
    box.aiFindings.querySelectorAll('.ai-finding').forEach((card, index) => {
      const on = picked.has(lastAi.findings[index]);
      card.querySelector('input').checked = on;
      card.classList.toggle('is-picked', on);
    });
    updateAiCopy();
  });
  box.copy.addEventListener('click', () => {
    if (lastScan) void copyPrompt(privacy.promptFor(lastScan.summary.findings), box.action);
  });
  for (const field of Object.values(consentFields)) {
    field.addEventListener('input', () => {
      if (field === consentFields.items) consentItemsEdited = true;
      showConsentPreview();
    });
  }
  box.consentCopy.addEventListener('click', () => { void copyConsent(); });
  get('close-prompt').addEventListener('click', () => box.dialog.close());
  syncInputs();
})();
