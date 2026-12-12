// 추가 점검(유료 기능 · 데모에서는 무료): 서버 비밀 키 노출, 로그인 없이 고객 정보 조회.
// 브라우저 안에서 코드 패턴만 읽습니다. 실제 서버에 요청을 보내 확인하지 않고, 찾은 키 값은 가려서만 보여 줍니다.
(function () {
  'use strict';

  const TEST_PATH = /(?:^|\/)(?:__tests__|__mocks__|tests?|spec|specs|fixtures?|mocks?|e2e)\/|\.(?:test|spec)\.[a-z]+$/i;
  const SERVER_PATH = /(?:^|\/)(?:api|server|servers|backend|functions|lambda|lambdas|controllers|services|middlewares?|models|migrations|db|database)\/|(?:^|\/)pages\/api\/|(?:^|\/)route\.[cm]?[jt]s$|\.server\.[cm]?[jt]sx?$|(?:^|\/)\+server\.[jt]s$|\.(?:py|rb|php|sql|prisma)$/i;
  const BROWSER_PATH = /(?:^|\/)(?:public|static|assets|client|frontend|www|components|hooks|views)\/|\.(?:html?|vue|svelte)$/i;
  const SERVER_CODE = /\bfrom\s+['"](?:express|fastify|koa|@nestjs\/[\w-]+|next\/server|node:[\w/]+|fs|crypto|child_process)['"]|\brequire\(\s*['"](?:express|fastify|koa|fs|crypto|child_process)['"]\s*\)|^\s*['"]use server['"]/m;
  const BROWSER_CODE = /^\s*['"]use client['"]|\b(?:document|window)\.\w|\blocalStorage\.|\buse(?:State|Effect)\s*\(/m;

  // 파일이 브라우저로 전달되는지 대략 판단합니다. 모르면 'unknown'으로 둡니다.
  function deliveryOf(path, source) {
    if (/^\s*['"]use client['"]/m.test(source)) return 'browser';
    if (/\.server\.[cm]?[jt]sx?$|(?:^|\/)\+(?:page|layout)\.server\.[jt]s$/i.test(path)) return 'server';
    if (/\.(?:html?|vue|svelte)$/i.test(path)) return 'browser';
    if (SERVER_PATH.test(path) || SERVER_CODE.test(source)) return 'server';
    if (BROWSER_PATH.test(path) || BROWSER_CODE.test(source)) return 'browser';
    return 'unknown';
  }

  function lineAt(source, index) {
    let line = 1;
    for (let i = 0; i < index && i < source.length; i++) if (source[i] === '\n') line++;
    return line;
  }

  function mask(value) {
    const shown = value.slice(0, Math.min(6, Math.max(2, value.length - 8)));
    return `${shown}…(${value.length}자)`;
  }

  function decodeJwtPart(part) {
    try {
      const base = part.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base + '='.repeat((4 - (base.length % 4)) % 4);
      const text = typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('binary');
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  const PLACEHOLDER = /your|example|sample|placeholder|changeme|change_me|dummy|xxxx|\*{3}|<[^>]*>|\$\{|todo|redacted|replace/i;
  const PUBLIC_KEY_VALUE = /^(?:sb_publishable_|pk_(?:live|test)_|AIza|G-|UA-|phc_)/;

  // 알려진 형식의 비밀 키. 순서가 중요합니다(앞에서 잡힌 위치는 뒤에서 다시 세지 않습니다).
  const SECRET_PATTERNS = [
    { id: 'private-key', label: '개인 키(PEM)', re: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/g, provider: '서명·접속용 개인 키' },
    { id: 'anthropic', label: 'Anthropic API 키', re: /\bsk-ant-[A-Za-z0-9_-]{24,}/g, provider: 'Anthropic' },
    { id: 'openai', label: 'OpenAI API 키', re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}/g, provider: 'OpenAI' },
    { id: 'stripe', label: 'Stripe 비밀 키', re: /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{20,}/g, provider: 'Stripe' },
    { id: 'aws', label: 'AWS 액세스 키', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, provider: 'AWS' },
    { id: 'github', label: 'GitHub 토큰', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/g, provider: 'GitHub' },
    { id: 'slack', label: 'Slack 토큰', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/g, provider: 'Slack' },
    { id: 'supabase-secret', label: 'Supabase 비밀 키', re: /\bsb_secret_[A-Za-z0-9_-]{20,}/g, provider: 'Supabase' },
    { id: 'supabase-service-role', label: 'Supabase service_role 키', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, provider: 'Supabase',
      accept: value => (decodeJwtPart(value.split('.')[1]) || {}).role === 'service_role' },
    { id: 'db-url', label: 'DB 접속 주소(비밀번호 포함)', re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?):\/\/[^:\s'"`/@]+:([^@\s'"`]{4,})@([^\s'"`/:]+)/g, provider: '데이터베이스',
      accept: (value, match) => !PLACEHOLDER.test(match[1]) && !/^(?:password|passwd|pass|secret|postgres|root|admin)$/i.test(match[1])
        && !/^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|host\.docker\.internal|db|postgres|mysql|mongo|redis)$/i.test(match[2]) },
  ];

  // 빌드할 때 브라우저 코드에 그대로 들어가는 환경변수 접두사와, 비밀로 보이는 이름.
  const PUBLIC_ENV = /\b(?:NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC|GATSBY|PUBLIC)_([A-Z0-9_]+)/g;
  const SECRET_NAME = /SECRET|SERVICE_?ROLE|PRIVATE|PASSWORD|PASSWD|DB_?URL|DATABASE_?URL|OPENAI|ANTHROPIC|CLAUDE|GEMINI|STRIPE_?(?:SECRET|SK)|SK_LIVE|AWS_?SECRET|ADMIN_?(?:KEY|TOKEN)|ACCESS_?TOKEN|AUTH_?TOKEN/;
  const PUBLIC_NAME = /PUBLISHABLE|ANON|PUBLIC_?KEY|SITE_?KEY|_URL$|MEASUREMENT|CLIENT_?ID/;
  const SECRET_ASSIGN = /\b([A-Za-z_][A-Za-z0-9_]*?(?:secret|private_?key|service_?role(?:_?key)?|api_?key|access_?token|auth_?token|client_?secret))\s*[:=]\s*["'`]([^"'`\s]{20,})["'`]/gi;

  function looksRandom(value) {
    return /[A-Za-z]/.test(value) && /\d/.test(value) && new Set(value).size >= 12 && !PLACEHOLDER.test(value) && !PUBLIC_KEY_VALUE.test(value);
  }

  const secretText = {
    browser: {
      reason: '브라우저로 전달되는 코드에 서버 비밀 키가 들어 있습니다. 누구나 개발자 도구나 번들 파일에서 꺼내 쓸 수 있습니다.',
      action: '키를 즉시 폐기·재발급하고, 서버(API 라우트·서버 함수) 환경변수로 옮긴 뒤 브라우저는 그 서버를 거쳐 호출하게 바꾸세요.',
    },
    env: {
      reason: '이 환경변수 이름은 빌드할 때 브라우저 코드에 그대로 들어가는 접두사를 씁니다. 비밀 키를 담으면 공개됩니다.',
      action: '접두사를 뺀 서버 전용 변수로 바꾸고, 이 값이 필요한 호출은 서버 쪽 코드로 옮기세요. 이미 배포했다면 키를 재발급하세요.',
    },
    repo: {
      reason: '비밀 키가 코드에 직접 적혀 있습니다. 서버 코드라도 저장소가 공개되거나 공유되면 그대로 새어 나갑니다.',
      action: '키를 재발급하고 값은 배포 환경변수(.env, Vercel 환경변수 등)로 옮기세요. 커밋 기록에 남았다면 기록에서도 지우세요.',
    },
  };

  function scanSecrets(files) {
    const findings = [];
    for (const file of files) {
      const path = String(file.path || '');
      if (TEST_PATH.test(path) || /\.(?:md|txt)$/i.test(path)) continue;
      const source = String(file.content || '');
      const delivery = file.delivery === 'browser' ? 'browser' : deliveryOf(path, source);
      const taken = [];
      const overlaps = (start, end) => taken.some(([a, b]) => start < b && end > a);
      const push = (item, index, length) => {
        taken.push([index, index + length]);
        findings.push({ check: 'secret', path, line: lineAt(source, index), delivery, ...item });
      };
      for (const pattern of SECRET_PATTERNS) {
        for (const match of source.matchAll(pattern.re)) {
          const value = match[0];
          if (overlaps(match.index, match.index + value.length)) continue;
          if (pattern.accept && !pattern.accept(value, match)) continue;
          if (!['private-key', 'db-url', 'supabase-service-role'].includes(pattern.id) && PLACEHOLDER.test(value)) continue;
          const where = delivery === 'browser' ? 'browser' : 'repo';
          push({ id: pattern.id, label: pattern.label, certainty: 'high', masked: pattern.id === 'private-key' ? '키 본문 생략' : mask(value),
            where, reason: secretText[where].reason, action: secretText[where].action }, match.index, value.length);
        }
      }
      for (const match of source.matchAll(PUBLIC_ENV)) {
        const rest = match[1];
        if (!SECRET_NAME.test(rest) || PUBLIC_NAME.test(rest)) continue;
        if (overlaps(match.index, match.index + match[0].length)) continue;
        push({ id: 'public-env', label: `브라우저 공개 환경변수 ${match[0]}`, certainty: 'high', masked: '', note: '값은 코드에 없고, 변수 이름으로 판단했습니다.',
          where: 'browser', reason: secretText.env.reason, action: secretText.env.action }, match.index, match[0].length);
      }
      for (const match of source.matchAll(SECRET_ASSIGN)) {
        const value = match[2];
        const start = match.index + match[0].lastIndexOf(value);
        if (overlaps(start, start + value.length) || !looksRandom(value)) continue;
        if (/^eyJ/.test(value) && (decodeJwtPart(value.split('.')[1]) || {}).role !== 'service_role') continue;
        const where = delivery === 'browser' ? 'browser' : 'repo';
        push({ id: 'generic', label: `비밀 값으로 보이는 문자열(${match[1]})`, certainty: 'review', masked: mask(value),
          where, reason: secretText[where].reason, action: secretText[where].action }, start, value.length);
      }
    }
    return findings.sort((a, b) => (a.where === b.where ? 0 : a.where === 'browser' ? -1 : 1) || a.path.localeCompare(b.path) || a.line - b.line);
  }

  // ---- 로그인 없이 고객 정보 조회 ----
  const SENSITIVE = /\b(?:e-?mail\w*|phone\w*|mobile\w*|tel|telephone|address\w*|street\w*|zip_?code|postal_?code|birth\w*|dob|password\w*|passwd|ssn|resident\w*|rrn|jumin\w*|card_?(?:number|no)|account_?(?:number|no)|full_?name|real_?name|first_?name|last_?name)\b/i;
  const PERSON_WORD = /\b(?:users?|customers?|members?|accounts?|profiles?|patients?|students?|applicants?|employees?|orders?|reservations?|bookings?|subscribers?|contacts?|clients?|guests?|buyers?)\b/i;
  const DB_READ = /\.(?:find|findOne|findMany|findAll|findById|findUnique|findFirst|findByPk|findUniqueOrThrow|findFirstOrThrow|aggregate|select|query|filter_by|scalars|scalar|execute|rpc|get_or_404|first_or_404|one_or_404|get_object_or_404)\s*\(|\bSELECT\b[\s\S]{0,200}?\bFROM\b|\.from\(\s*['"`]\w+['"`]\s*\)|\.(?:objects|query)\.(?:all|filter|get)\b|\bcollection\(\s*['"`]\w+['"`]\s*\)/i;
  const AUTH_MARK = /\b(?:auth|authenticate\w*|authorize\w*|authorization|requireAuth\w*|isAuth\w*|ensureAuth\w*|checkAuth\w*|withAuth\w*|verify(?:Token|Jwt|JWT|Session|User|Auth|IdToken)\w*|jwtVerify|jwt_required|passport|getServerSession|getSession|currentUser|current_user|login_required|loginRequired|requires_auth|token_auth|basic_auth|isLoggedIn|requireUser|requireLogin|requireSession|clerkMiddleware|getAuth|protect|protected|bearer)\b|\b(?:req|request|ctx|event\.locals)\.(?:user|session|auth)\b|\bsession\.user\b|Depends\(\s*(?:get_)?current_\w+|Security\(/i;

  // 다음 경로 등록이나 export가 나오기 전까지를 한 처리 함수로 봅니다.
  function handlerBody(source, start, nextPattern) {
    nextPattern.lastIndex = start + 1;
    const next = nextPattern.exec(source);
    return source.slice(start, next ? next.index : Math.min(source.length, start + 4000));
  }

  function readsPeople(body) {
    if (!DB_READ.test(body)) return false;
    return SENSITIVE.test(body) || PERSON_WORD.test(body);
  }

  function hasGlobalAuth(files) {
    return files.some(file => /(?:^|\/)(?:src\/)?middleware\.[jt]s$/i.test(file.path) && AUTH_MARK.test(String(file.content || '')));
  }

  const openText = {
    route: {
      reason: '로그인 확인 없이 고객 정보를 DB에서 읽어 응답하는 경로로 보입니다. 주소만 알면 누구나 목록이나 상세 정보를 받아 갈 수 있습니다.',
      action: '이 경로 앞에 로그인 확인(세션·토큰 검사)을 넣고, 본인 또는 권한 있는 사용자 정보만 돌려주도록 바꾸세요. 응답에서 필요 없는 개인정보 칸은 빼세요.',
    },
    rls: {
      reason: 'Supabase 테이블에 개인정보 칸이 있는데 행 수준 보안(RLS)을 켜는 코드가 없습니다. 브라우저에 있는 공개 키만으로 누구나 이 테이블을 읽을 수 있습니다.',
      action: '‘alter table … enable row level security;’를 추가하고, 본인 행만 읽는 정책(auth.uid() 비교)을 만드세요. 대시보드에서 이미 켰다면 마이그레이션에도 남기세요.',
    },
    policy: {
      reason: '로그인하지 않은 사용자(anon/public)에게 개인정보 테이블 읽기를 조건 없이 허용하는 정책입니다.',
      action: '‘using (true)’ 대신 ‘auth.uid() = user_id’처럼 본인 행만 허용하고, 대상 역할을 authenticated로 좁히세요.',
    },
    rules: {
      reason: 'Firebase 보안 규칙이 로그인 여부와 상관없이 읽기를 허용합니다. 앱 설정값만 알면 누구나 데이터를 읽을 수 있습니다.',
      action: '‘if true’ 대신 ‘request.auth != null && request.auth.uid == userId’처럼 로그인한 본인만 읽게 바꾸세요.',
    },
  };

  function openFinding(type, path, line, label, route, certainty) {
    return { check: 'open', id: type, label, path, line, route, certainty, reason: openText[type].reason, action: openText[type].action };
  }

  // 경로 파일과 DB 조회가 나뉜 구조(router → controller)는 처리 함수 이름으로 고객 정보 조회를 가늠합니다.
  const CONTROLLER_READ = /\b(?:get|list|find|fetch|read|show|query|search|export)\w*?(?:User|Customer|Member|Account|Profile|Order|Patient|Student|Applicant|Employee|Reservation|Booking|Subscriber|Contact|Client|Guest|Buyer)s?\b/;

  function scanExpress(file, source, out) {
    const owner = '(?:app|router|\\w+Router|api|server)';
    const routeRe = new RegExp(`\\b(${owner.slice(3, -1)})\\.(get|all)\\(\\s*['"\`]([^'"\`]+)['"\`]`, 'g');
    const chainRe = new RegExp(`\\b(${owner.slice(3, -1)})\\s*\\.route\\(\\s*['"\`]([^'"\`]+)['"\`]\\s*\\)`, 'g');
    const nextRe = new RegExp(`\\b${owner}\\s*\\.(?:get|post|put|patch|delete|all|use|route)\\(|\\bmodule\\.exports\\b|\\bexport\\s+default\\b`, 'g');
    const guarded = (name, index) => Array.from(source.slice(0, index).matchAll(new RegExp(`\\b${name}\\.use\\(([^\\n]*)`, 'g')))
      .some(use => AUTH_MARK.test(use[1]));
    const check = (name, index, body, route) => {
      if (guarded(name, index) || AUTH_MARK.test(body)) return;
      if (!readsPeople(body) && !CONTROLLER_READ.test(body)) return;
      out.push(openFinding('route', file.path, lineAt(source, index), `GET ${route}`, route, 'review'));
    };
    for (const match of source.matchAll(routeRe)) check(match[1], match.index, handlerBody(source, match.index, nextRe), match[3]);
    for (const match of source.matchAll(chainRe)) {
      const chain = handlerBody(source, match.index, nextRe);
      const get = /\.get\(/.exec(chain);
      if (!get) continue;
      const rest = chain.slice(get.index);
      const end = rest.search(/\)\s*(?:\n\s*\.|;|$)/);
      check(match[1], match.index + get.index, rest.slice(0, end < 0 ? rest.length : end + 1), match[2]);
    }
  }

  function scanNext(file, source, out) {
    const isAppRoute = /(?:^|\/)app\/(?:.*\/)?route\.[cm]?[jt]s$/i.test(file.path);
    const isPagesApi = /(?:^|\/)pages\/api\//i.test(file.path);
    const isSvelte = /(?:^|\/)\+server\.[jt]s$/i.test(file.path);
    if (!isAppRoute && !isPagesApi && !isSvelte) return;
    const route = '/' + file.path.replace(/^.*?(?:app|pages|routes)\//, '').replace(/\/?(?:route|\+server|index)?\.[cm]?[jt]s$/i, '').replace(/^api\/?/, 'api/');
    const startRe = isPagesApi ? /\bexport\s+default\b/g : /\bexport\s+(?:async\s+)?(?:function\s+GET\b|const\s+GET\b)/g;
    const nextRe = /\bexport\s+(?:async\s+)?(?:function|const|default)\b/g;
    for (const match of source.matchAll(startRe)) {
      const body = handlerBody(source, match.index, nextRe);
      if (AUTH_MARK.test(body) || !readsPeople(body)) continue;
      out.push(openFinding('route', file.path, lineAt(source, match.index), `GET ${route}`, route, 'review'));
    }
  }

  function scanPython(file, source, out) {
    const routeRe = /^[ \t]*@(\w+)\.(route|get|api_route)\(\s*['"]([^'"]+)['"]([^\n]*)/gm;
    for (const match of source.matchAll(routeRe)) {
      if (match[2] === 'route' && /methods\s*=/.test(match[4]) && !/['"]GET['"]/i.test(match[4])) continue;
      const rest = source.slice(match.index);
      const def = /^[ \t]*(?:async\s+)?def\s+\w+\s*\(([^)]*)\)/m.exec(rest);
      if (!def) continue;
      const decorators = rest.slice(0, def.index);
      const afterDef = rest.slice(def.index + def[0].length);
      const end = afterDef.search(/\n(?=\S)|\n[ \t]*@\w+\.(?:route|get|post|put|delete|api_route)\(/);
      const body = afterDef.slice(0, end < 0 ? 4000 : end);
      if (AUTH_MARK.test(decorators) || AUTH_MARK.test(def[1]) || AUTH_MARK.test(body)) continue;
      if (!readsPeople(body)) continue;
      out.push(openFinding('route', file.path, lineAt(source, match.index), `GET ${match[3]}`, match[3], 'review'));
    }
  }

  function columnsOf(block) {
    return block.split(/,(?![^(]*\))/).map(part => part.trim().split(/\s+/)[0].replace(/["`]/g, '')).filter(Boolean);
  }

  function scanSupabaseSql(files, out) {
    const usesSupabase = files.some(file => /(?:^|\/)supabase\//i.test(file.path) || /@supabase\/(?:supabase-js|ssr)|supabase\.co\b|createClient\([^)]*supabase/i.test(String(file.content || '')));
    if (!usesSupabase) return;
    const sqlFiles = files.filter(file => /\.sql$/i.test(file.path));
    const sqlText = file => stripLineComments(String(file.content || ''));
    const allSql = sqlFiles.map(sqlText).join('\n');
    const tableRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?(\w+)"?\s*\(([\s\S]*?)\);/gi;
    for (const file of sqlFiles) {
      const source = sqlText(file);
      for (const match of source.matchAll(tableRe)) {
        const table = match[1];
        const personal = columnsOf(match[2]).filter(column => SENSITIVE.test(column));
        if (!personal.length) continue;
        const name = `(?:"?public"?\\.)?"?${table}"?`;
        const rlsOn = new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${name}\\s+enable\\s+row\\s+level\\s+security`, 'i').test(allSql);
        const line = lineAt(source, match.index);
        if (!rlsOn) {
          out.push(openFinding('rls', file.path, line, `${table} 테이블 RLS 없음 (${personal.slice(0, 3).join(', ')})`, table, 'high'));
          continue;
        }
        const policyRe = new RegExp(`create\\s+policy\\s+[^;]*?\\bon\\s+${name}\\b([^;]*);`, 'gi');
        for (const sqlFile of sqlFiles) {
          const text = sqlText(sqlFile);
          for (const policy of text.matchAll(policyRe)) {
            const body = policy[1];
            const readable = /\bfor\s+(?:select|all)\b/i.test(body) || !/\bfor\s+\w+/i.test(body);
            const anyone = !/\bto\b/i.test(body) || /\bto\s+[^;]*\b(?:anon|public)\b/i.test(body);
            if (readable && anyone && /\busing\s*\(\s*true\s*\)/i.test(body)) {
              out.push(openFinding('policy', sqlFile.path, lineAt(text, policy.index), `${table} 테이블을 누구나 읽는 정책`, table, 'high'));
            }
          }
        }
      }
    }
  }

  function scanFirebaseRules(file, source, out) {
    if (/(?:^|\/)(?:firestore|storage)\.rules$/i.test(file.path) || /\.rules$/i.test(file.path)) {
      for (const match of source.matchAll(/allow\s+(?:read|get|list)(?:\s*,\s*\w+)*\s*(?::\s*if\s+true\s*)?;/g)) {
        out.push(openFinding('rules', file.path, lineAt(source, match.index), 'Firebase 규칙: 누구나 읽기', '', 'high'));
      }
    }
    if (/(?:^|\/)database\.rules\.json$/i.test(file.path)) {
      for (const match of source.matchAll(/"\.read"\s*:\s*(?:true|"true")/g)) {
        out.push(openFinding('rules', file.path, lineAt(source, match.index), 'Realtime Database 규칙: 누구나 읽기', '', 'high'));
      }
    }
  }

  function stripLineComments(source) {
    return source.replace(/\/\*[\s\S]*?\*\//g, text => text.replace(/[^\n]/g, ' '))
      .replace(/^\s*(?:\/\/|#(?!!)|--\s)[^\n]*/gm, text => text.replace(/[^\n]/g, ' '));
  }

  function scanOpenAccess(files) {
    const out = [];
    for (const file of files) {
      const path = String(file.path || '');
      if (TEST_PATH.test(path)) continue;
      const source = stripLineComments(String(file.content || ''));
      if (/\.rules$|database\.rules\.json$/i.test(path)) scanFirebaseRules(file, source, out);
      else if (/\.py$/i.test(path)) scanPython(file, source, out);
      else if (/\.[cm]?[jt]sx?$/i.test(path)) {
        scanNext(file, source, out);
        scanExpress(file, source, out);
      }
    }
    scanSupabaseSql(files, out);
    const globalAuth = hasGlobalAuth(files);
    return out.map(item => (item.id === 'route' && globalAuth
      ? { ...item, note: 'middleware 파일에 로그인 확인 코드가 있어 실제로는 막혀 있을 수 있습니다. 적용 경로(matcher)를 확인하세요.' }
      : item)).sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
  }

  // site: 배포된 사이트에서 가져온 화면 코드만 있을 때. 서버 코드가 없으므로 ‘로그인 없이 조회’는 판단하지 않습니다.
  function analyzeExtra(files, options = {}) {
    const secrets = scanSecrets(files);
    const open = options.site ? [] : scanOpenAccess(files);
    return {
      secrets,
      open,
      counts: {
        secretBrowser: secrets.filter(item => item.where === 'browser').length,
        secretRepo: secrets.filter(item => item.where !== 'browser').length,
        open: options.site ? null : open.length,
      },
      site: Boolean(options.site),
    };
  }

  function extraPrompt(items) {
    if (!items.length) return '';
    const lines = items.map(item => {
      const where = `${item.path}${item.line ? `:${item.line}` : ''}`;
      const kind = item.check === 'secret' ? '비밀 키' : '로그인 없이 조회';
      return `- [${kind}] ${where} · ${item.label}${item.masked ? ` (${item.masked})` : ''} — ${item.action}`;
    });
    return [
      '출시 전 보안 점검에서 아래 위치를 확인했습니다. 코드를 직접 열어 사실인지 먼저 확인한 뒤 고쳐 주세요.',
      ...lines,
      '키 값은 이 프롬프트에 넣지 않았습니다. 노출된 키는 코드 수정과 별개로 해당 서비스에서 폐기·재발급해야 합니다.',
      '고친 뒤 같은 파일로 다시 점검할 수 있도록 바꾼 파일과 확인 방법을 정리해 주세요.',
    ].join('\n');
  }

  const LIMITS = [
    '코드만 읽습니다. 배포된 서버에 실제 요청을 보내 확인하지 않습니다.',
    '미들웨어·API 게이트웨이·Supabase 대시보드에서 켠 보호처럼 코드 밖 설정은 보지 못하므로 경로 단서는 ‘확인 필요’로 표시합니다.',
    '로그인은 했지만 남의 정보를 보는 문제(본인 확인·권한)는 이번 점검 범위가 아닙니다.',
    '비밀 키는 알려진 형식과 이름 규칙으로만 찾습니다. .env 파일은 업로드에서 제외하며, 공개용으로 만든 키(Supabase publishable·anon, Stripe pk_, Google 브라우저 키)는 세지 않습니다.',
    '지원 범위: Express 계열, Next.js·SvelteKit 라우트, Flask·FastAPI, Supabase SQL 마이그레이션, Firebase 보안 규칙.',
  ];

  const api = { analyzeExtra, scanSecrets, scanOpenAccess, extraPrompt, deliveryOf, LIMITS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.ReleaseExtra = api;
})();
