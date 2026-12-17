(function () {
  'use strict';

  const MAX_FILE_BYTES = 256 * 1024;
  const MAX_TOTAL_BYTES = 3 * 1024 * 1024;
  const MAX_FILES = 120;
  const SOURCE_EXT = /\.(?:[cm]?[jt]sx?|html?|vue|svelte|sql|prisma|json|py|rb|php|rules)$/i;
  const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', 'vendor', 'venv']);
  const POLICY_FILE = /(?:privacy(?:[-_. ]?policy)?|개인정보|처리방침)/i;
  const LOCK_FILE = /^(?:package-lock|npm-shrinkwrap|composer\.lock|yarn\.lock|pnpm-lock)/i;

  const fields = [
    ['email', '이메일', ['email', 'emailaddress', 'usermail', 'useremail']],
    ['name', '이름', ['name', 'fullname', 'realname', 'firstname', 'lastname', 'givenname', 'familyname']],
    ['phone', '전화번호', ['phone', 'tel', 'mobile', 'phonenumber', 'mobilephone', 'telephone']],
    ['address', '주소', ['address', 'streetaddress', 'postalcode', 'zipcode', 'shippingaddress']],
    ['birthday', '생년월일', ['birthday', 'birthdate', 'birthyear', 'dateofbirth', 'dob', 'bday']],
    ['password', '비밀번호', ['password', 'passwd', 'newpassword', 'currentpassword', 'passwordhash']],
    ['freeform', '자유 입력', ['message', 'note', 'notes', 'journal', 'entry', 'diary', 'prompt', 'comment']],
    ['identifier', '계정 식별자', ['userid', 'username', 'accountid', 'customerid', 'memberid']],
    ['unknown', '항목 확인 필요', []],
  ];

  const byAlias = new Map(fields.flatMap(([id, , aliases]) => aliases.map(alias => [alias, id])));
  const fieldLabels = new Map(fields.map(([id, label]) => [id, label]));
  const kindLabels = { collection: '수집', storage: '저장', transfer: '외부 전송', review: '문서 확인' };
  const categoryOrder = ['collection', 'storage', 'transfer', 'review'];
  const IDENT = '[A-Za-z_][A-Za-z_0-9]*';
  const HTML_FIELDS = /\b(?:name|autocomplete|type)\s*=\s*["']([\w-]+)["']/gi;
  const HTML_INPUT = /<(?:input|textarea|select)\b[\s\S]{0,750}?>/gi;
  const DATA_GET = /\b[\w.]*?(?:formData|form|searchParams)\s*\.\s*get\s*\(\s*["']([\w-]+)["']\s*\)/gi;
  const BODY_FIELD = /\b(?:req|request|ctx)\s*\.\s*body\s*(?:\?\.|\.)\s*([\w-]+)\b/gi;
  const BODY_DESTRUCTURE = /\{([^{}]{1,350})\}\s*=\s*(?:await\s+)?(?:\w+\.)?(?:request|req|ctx)\.(?:body\b|json\s*\()/gi;
  const STORE_CALL = /(?:\b(?:localStorage|sessionStorage)\s*\.\s*setItem\s*\(|\.(?:insert|insertOne|insertMany|upsert|updateOne)\s*\(|\b(?:setDoc|addDoc|updateDoc)\s*\(|\b(?:prisma|db)\.[\w.]+\.(?:create|createMany|update)\s*\()/gi;
  const SQL_FIELD = /^\s*["`]?([a-z_][a-z_0-9]*)["`]?\s+(?:VARCHAR|TEXT|STRING|CHAR|DATE|TIMESTAMP|INT|UUID)\b/gim;
  const URL_CALL = /\b(?:fetch|axios(?:\.(?:post|get|put|patch|request))?|requests\.(?:post|put|patch|get))\s*\(\s*(?:["'`](?<literal>https?:\/\/[^"'`\s]+)["'`]|(?<ref>[a-z_]\w*))\s*(?=[,)])/;
  const URL_CONST = /\bconst\s+(?<name>[a-z_]\w*)\s*=\s*(?<quote>["'`])(?<url>https?:\/\/[^"'`\s\\{}]+)\k<quote>(?=[ \t]*(?:;|$))(?!\s*\+)/;
  const STRING_OR_COMMENT = /\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/;
  const REQUEST_TOKENS = new RegExp([URL_CALL, URL_CONST, STRING_OR_COMMENT, /[{}]|[a-z_$][\w$]*/]
    .map(pattern => pattern.source).join('|'), 'gim');
  const SDK_CALL = /\b(?:openai|anthropic|genAI|gemini)\s*\.\s*(?:[A-Za-z_][\w]*\s*\.\s*){0,3}(?:create|generateContent|invoke)\s*\(|\bmodel\s*\.\s*generateContent\s*\(/gi;

  function normalizeField(value) {
    return byAlias.get(value.toLowerCase().replace(/[^a-z0-9]/g, ''));
  }

  function fieldIds(value) {
    return new Set(Array.from(value.matchAll(new RegExp(IDENT, 'g')), match => normalizeField(match[0])).filter(Boolean));
  }

  function isExcludedPathPart(part) {
    return part.startsWith('.') || EXCLUDED_DIRS.has(part.toLowerCase());
  }

  function isSourceFile(path) {
    const parts = path.replace(/\\/g, '/').split('/').filter(Boolean);
    const name = parts.at(-1) || '';
    if (parts.some(isExcludedPathPart)) return false;
    if (LOCK_FILE.test(name) || /(?:\.min\.js|\.map|\.d\.ts)$/i.test(name)) return false;
    return SOURCE_EXT.test(name) || (/\.(?:md|txt)$/i.test(name) && POLICY_FILE.test(name));
  }

  function lineNumbers(source) {
    const starts = [0];
    for (let i = 0; i < source.length; i++) {
      if (source[i] === '\n') starts.push(i + 1);
    }
    return index => {
      let first = 0;
      let last = starts.length;
      while (first < last) {
        const mid = Math.floor((first + last) / 2);
        if (starts[mid] <= index) first = mid + 1;
        else last = mid;
      }
      return first;
    };
  }

  function stripComments(source) {
    return source
      .replace(/\/\*[\s\S]*?\*\//g, value => value.replace(/[^\r\n]/g, ' '))
      .replace(/^\s*(?:\/\/|<!--|--\s|#\s)[^\n]*/gm, value => value.replace(/[^\r\n]/g, ' '));
  }

  function callText(source, start) {
    const open = source.indexOf('(', start);
    if (open < 0) return '';
    const lengthLimit = Math.min(source.length, open + 1100);
    let depth = 0;
    let quote = null;
    for (let i = open; i < lengthLimit; i++) {
      const char = source[i];
      if (quote) {
        if (char === '\\') i++;
        else if (char === quote) quote = null;
        continue;
      }
      if (char === '"' || char === "'" || char === '`') quote = char;
      else if (char === '(') depth++;
      else if (char === ')' && --depth === 0) return source.slice(open + 1, i);
    }
    return source.slice(open + 1, lengthLimit).split('\n').slice(0, 6).join('\n');
  }

  function readCollection(source, add) {
    for (const tag of source.matchAll(HTML_INPUT)) {
      const names = Array.from(tag[0].matchAll(HTML_FIELDS));
      const hasExplicitField = names.some(match => /^(?:name|autocomplete)/i.test(match[0]) && normalizeField(match[1]));
      for (const match of names) {
        const id = normalizeField(match[1]);
        if (id && (!hasExplicitField || !/^type/i.test(match[0]))) add('collection', id, tag.index, '입력 요소');
      }
    }
    for (const pattern of [DATA_GET, BODY_FIELD]) {
      for (const match of source.matchAll(pattern)) {
        const id = normalizeField(match[1]);
        if (id) add('collection', id, match.index, '요청 입력');
      }
    }
    for (const match of source.matchAll(BODY_DESTRUCTURE)) {
      for (const field of match[1].matchAll(/(?:^|,)\s*([a-z_]\w*)/gi)) {
        const id = normalizeField(field[1]);
        const offset = field.index + field[0].indexOf(field[1]);
        if (id) add('collection', id, match.index + 1 + offset, '요청 입력');
      }
    }
  }

  function readStorage(source, add) {
    for (const match of source.matchAll(STORE_CALL)) {
      const ids = fieldIds(callText(source, match.index));
      const place = /(?:localStorage|sessionStorage)/.test(match[0]) ? '브라우저 저장소' : 'DB 저장 호출';
      for (const id of ids) add('storage', id, match.index, place);
    }
    for (const match of source.matchAll(SQL_FIELD)) {
      const id = normalizeField(match[1]);
      if (id) add('storage', id, match.index, '스키마 필드');
    }
  }

  function readTransfers(source, add) {
    // 같은 블록에서 먼저 선언한 상수만 사용한다. 별도 참조나 매개변수가 있으면 추정하지 않는다.
    const scopes = [new Map()];
    for (const match of source.matchAll(REQUEST_TOKENS)) {
      const { name, url, literal, ref } = match.groups;
      const scope = scopes.at(-1);
      if (match[0] === '{') { scopes.push(new Map()); continue; }
      if (match[0] === '}') { if (scopes.length > 1) scopes.pop(); continue; }
      if (name) { scope.set(name, scope.has(name) ? null : url); continue; }
      if (!literal && !ref) { scope.delete(match[0]); continue; }
      const target = literal || scope.get(ref);
      if (!target || /^https?:\/\/[^/?#]*\$\{/i.test(target)) continue;
      let hostname;
      try { hostname = new URL(target).hostname; } catch { continue; }
      const ids = fieldIds(callText(source, match.index).replace(literal || ref, ''));
      for (const id of ids.size ? ids : ['unknown']) add('transfer', id, match.index, hostname);
    }
    for (const match of source.matchAll(SDK_CALL)) {
      const sdk = match[0].split('.')[0].trim();
      const ids = fieldIds(callText(source, match.index));
      for (const id of ids.size ? ids : ['unknown']) add('transfer', id, match.index, `${sdk} SDK`);
    }
  }

  const actions = {
    collection: '이 필드가 기능에 꼭 필요한지 확인하고, 수집 목적과 이용자 안내를 실제 사용 흐름과 맞춰 주세요.',
    storage: '저장 목적, 조회 권한, 보관 기간과 삭제 경로를 확인하고 필요한 항목만 남겨 주세요.',
    transfer: '요청 본문에 들어가는 항목과 수신 서비스를 확인하고, 전송을 최소화해 주세요. 처리 위치와 보관 설정은 운영 환경에서 확인해 주세요.',
    review: '코드에서 발견한 항목을 현재 이용자 안내와 대조하고, 실제 처리 목적과 외부 서비스 사용을 최신 문서에 반영해 주세요.',
  };

  const reason = {
    collection: '입력 요소나 요청을 읽는 코드에서 이 항목을 확인했습니다.',
    storage: '저장 호출이나 스키마에 같은 이름의 항목이 있습니다.',
    transfer: '외부 요청 또는 AI SDK 호출이 있습니다. 코드만으로 실제 처리 목적과 지역을 확정할 수 없습니다.',
    review: '선택한 파일에서 처리방침을 식별하지 못했습니다. 별도로 게시한 문서도 함께 확인해 주세요.',
  };

  function fingerprint(kind, field, path, destination) {
    return JSON.stringify([kind, field, path, destination]);
  }

  function analyze(files) {
    const found = new Map();
    let policyFiles = 0;
    for (const file of files) {
      const basename = file.path.split('/').at(-1);
      if ((/\.(?:md|txt|html?)$/i.test(basename) && POLICY_FILE.test(basename))
        || /(?:^|\/)(?:privacy|privacy-policy|개인정보|처리방침)\/(?:index|page)\.[jt]sx?$/i.test(file.path)) policyFiles++;
      if (/\.(?:md|txt)$/i.test(basename)) continue;
      const source = stripComments(String(file.content || ''));
      const lineAt = lineNumbers(source);
      function add(kind, field, index, destination) {
        const key = fingerprint(kind, field, file.path, destination);
        const line = lineAt(index);
        const prior = found.get(key);
        if (prior) {
          if (!prior.lines.includes(line)) prior.lines.push(line);
        } else {
          found.set(key, { key, kind, field, path: file.path, destination, lines: [line] });
        }
      }
      readCollection(source, add);
      readStorage(source, add);
      readTransfers(source, add);
    }
    const includesPersonal = Array.from(found.values()).some(item => item.field !== 'unknown');
    if (includesPersonal && !policyFiles) {
      const key = fingerprint('review', 'unknown', '', '처리방침 대조');
      found.set(key, { key, kind: 'review', field: 'unknown', path: '', destination: '처리방침 대조', lines: [] });
    }
    const findings = Array.from(found.values(), item => ({
      ...item,
      line: item.lines[0] ?? null,
      label: item.kind === 'review' ? '처리방침 대조' : fieldLabels.get(item.field),
      reason: reason[item.kind],
      action: actions[item.kind],
    })).sort((a, b) => categoryOrder.indexOf(a.kind) - categoryOrder.indexOf(b.kind)
      || a.path.localeCompare(b.path) || (a.line ?? 0) - (b.line ?? 0));
    const counts = Object.fromEntries(categoryOrder.map(kind => [kind, findings.filter(item => item.kind === kind).length]));
    const groups = fields.map(([id, label]) => ({
      id,
      label,
      stages: Object.fromEntries(categoryOrder.slice(0, 3).map(kind => [kind, findings.filter(item => item.kind === kind && item.field === id)])),
    })).filter(group => Object.values(group.stages).some(stage => stage.length));
    return { findings, counts, groups, fileCount: files.length, policyFiles };
  }

  function compare(before, after) {
    const beforeIds = new Set(before.findings.map(item => item.key));
    const afterIds = new Set(after.findings.map(item => item.key));
    return {
      added: after.findings.filter(item => !beforeIds.has(item.key)),
      absent: before.findings.filter(item => !afterIds.has(item.key)),
      unchanged: after.findings.filter(item => beforeIds.has(item.key)),
    };
  }

  function promptFor(items) {
    if (!items.length) return '';
    const details = items.map(item => {
      const location = item.path ? `${item.path}${item.line ? `:${item.line}` : ''} · ` : '';
      return `- [${kindLabels[item.kind]}] ${location}${item.label} (${item.destination}) — ${item.action}`;
    });
    return [
      '아래는 출시 전 개인정보 처리 흐름 점검에서 찾은 코드 단서입니다.',
      '관련 코드와 운영 설정을 먼저 확인해 주세요. 수정이 필요한 이유와 수정 범위를 제안하고, 확인할 수 없는 내용은 질문으로 남겨 주세요.',
      '',
      ...details,
      '',
      '수정한 뒤 같은 입력과 파일 범위로 재점검할 수 있도록, 변경한 파일과 확인 방법을 정리해 주세요.',
    ].join('\n');
  }

  // AI 심층 점검 단서 중 사용자가 고른 것만 수정 프롬프트로 만듭니다.
  function promptForAi(items, paths) {
    if (!items.length) return '';
    const details = items.flatMap((item, index) => [
      `${index + 1}. [${kindLabels[item.kind]} · ${item.item}] ${item.path}:${item.line}${item.destination ? ` → ${item.destination}` : ''}`,
      `   코드: ${String(item.quote).trim()}`,
      `   AI 판단: ${item.reason}`,
      `   확인할 것: ${item.action}`,
    ]);
    return [
      '아래는 출시 전 개인정보 흐름 점검(AI 심층 점검)에서 고른 코드 단서입니다.',
      'AI가 찾은 단서라 틀릴 수 있습니다. 먼저 인용한 코드가 실제로 그렇게 동작하는지 확인하고, 수정이 필요하면 이유와 수정 범위를 제안해 주세요. 확인할 수 없는 내용은 질문으로 남겨 주세요.',
      '',
      ...details,
      '',
      `점검한 파일: ${(paths || []).join(', ')}`,
      '수정한 뒤 같은 파일로 다시 점검합니다. 변경한 파일과 줄, 확인 방법을 정리해 주세요.',
    ].join('\n');
  }

  // 두 번의 AI 심층 점검 결과를 비교합니다. 줄 번호는 수정하면 밀리므로 단계·항목·파일·인용 코드로 맞춥니다.
  function aiKey(item) {
    return [item.kind, item.item, item.path, String(item.quote).replace(/\s+/g, ' ').trim()].join('|');
  }
  function compareAi(before, after) {
    const beforeKeys = new Set(before.findings.map(aiKey));
    const afterKeys = new Set(after.findings.map(aiKey));
    const beforePaths = new Set(before.paths || []);
    const afterPaths = new Set(after.paths || []);
    return {
      absent: before.findings.filter(item => !afterKeys.has(aiKey(item))),
      added: after.findings.filter(item => !beforeKeys.has(aiKey(item))),
      unchanged: after.findings.filter(item => beforeKeys.has(aiKey(item))),
      pickedAbsent: (before.picked || []).filter(item => !afterKeys.has(aiKey(item))),
      addedFiles: [...afterPaths].filter(path => !beforePaths.has(path)),
      removedFiles: [...beforePaths].filter(path => !afterPaths.has(path)),
    };
  }

  const api = { analyze, compare, promptFor, promptForAi, compareAi, isSourceFile, isExcludedPathPart, kindLabels, MAX_FILE_BYTES, MAX_TOTAL_BYTES, MAX_FILES };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.ReleasePrivacy = api;
})();
