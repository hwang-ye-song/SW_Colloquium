// 사이트 주소 점검(유료 기능 · 로그인 사용자 전용, 데모에서는 무료)용 서버 함수.
// 브라우저는 다른 사이트의 파일을 직접 읽을 수 없어(CORS), 이 함수가 일반 방문과 같은 GET 요청으로
// 공개 페이지와 그 페이지가 불러오는 같은 사이트의 스크립트만 가져옵니다. 받은 내용은 저장하거나 로그에 남기지 않습니다.
'use strict';

const dns = require('node:dns').promises;
const net = require('node:net');

const MAX_SCRIPTS = 25;
const MAX_HTML_BYTES = 1024 * 1024;
const MAX_SCRIPT_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 6 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const PER_MINUTE = 4;
const PER_DAY = 30;
const USER_AGENT = 'Mozilla/5.0 (compatible; chulsi-jeongeom-checker/1.0; +https://chulsi-jeongeom.vercel.app/)';

function problem(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// 내부망·자기 자신으로 가는 요청을 막습니다.
function isPrivateAddress(address) {
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const value = address.toLowerCase();
  if (value.startsWith('::ffff:')) return isPrivateAddress(value.slice(7));
  return value === '::' || value === '::1' || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe8') || value.startsWith('fe9')
    || value.startsWith('fea') || value.startsWith('feb') || value.startsWith('ff');
}

function parseTarget(raw) {
  let text = String(raw || '').trim();
  if (!text) throw problem(400, '사이트 주소를 입력하세요.');
  if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
  let url;
  try { url = new URL(text); } catch { throw problem(400, '주소 형식이 올바르지 않습니다.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw problem(400, 'http 또는 https 주소만 점검합니다.');
  if (url.username || url.password) throw problem(400, '계정 정보가 들어간 주소는 받지 않습니다.');
  if (url.port && !['80', '443'].includes(url.port)) throw problem(400, '기본 포트(80·443)의 공개 사이트만 점검합니다.');
  if (net.isIP(url.hostname.replace(/^\[|\]$/g, '')) || !url.hostname.includes('.') || /\.(?:local|internal|localhost)$/i.test(url.hostname)) {
    throw problem(400, '도메인 이름으로 된 공개 사이트만 점검합니다.');
  }
  url.hash = '';
  return url;
}

async function assertPublicHost(hostname, lookup = dns.lookup) {
  let records;
  try { records = await lookup(hostname, { all: true }); } catch { throw problem(400, '주소를 찾을 수 없습니다.'); }
  if (!records.length || records.some(record => isPrivateAddress(record.address))) throw problem(400, '공개 인터넷 주소가 아닌 곳은 점검하지 않습니다.');
}

// 같은 사이트: 같은 호스트이거나 www를 뺀 호스트의 하위 도메인(cdn.example.com 등)
function sameSite(hostname, home) {
  const host = hostname.toLowerCase();
  const base = home.toLowerCase().replace(/^www\./, '');
  return host === home.toLowerCase() || host === base || host.endsWith(`.${base}`);
}

async function readLimited(response, limit) {
  const reader = response.body && response.body.getReader ? response.body.getReader() : null;
  if (!reader) {
    const text = await response.text();
    return text.length > limit ? null : text;
  }
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString('utf8');
}

// 일반 방문처럼 GET 한 번. 리디렉션은 최대 3번, 갈 때마다 주소를 다시 확인합니다.
async function fetchPublic(url, limit, deps) {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicHost(current.hostname, deps.lookup);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response;
    try {
      response = await deps.fetch(current.href, { redirect: 'manual', signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: '*/*' } });
    } catch {
      clearTimeout(timer);
      throw problem(502, '사이트에 연결하지 못했습니다.');
    }
    try {
      if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
        const next = new URL(response.headers.get('location'), current);
        if (!['http:', 'https:'].includes(next.protocol)) throw problem(400, '다른 방식의 주소로 넘어가 점검을 멈췄습니다.');
        current = next;
        continue;
      }
      if (!response.ok) return { url: current, status: response.status, text: null };
      const text = await readLimited(response, limit);
      return { url: current, status: response.status, text, type: response.headers.get('content-type') || '' };
    } finally {
      clearTimeout(timer);
    }
  }
  throw problem(400, '리디렉션이 너무 많습니다.');
}

function scriptUrls(html, base) {
  const found = [];
  const add = value => {
    try {
      const url = new URL(value.replace(/&amp;/g, '&'), base);
      if (['http:', 'https:'].includes(url.protocol)) found.push(url);
    } catch { /* 잘못된 주소는 건너뜀 */ }
  };
  for (const match of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) add(match[1]);
  for (const match of html.matchAll(/<link\b[^>]*\brel\s*=\s*["'](?:modulepreload|preload)["'][^>]*>/gi)) {
    if (/\bas\s*=\s*["']script["']|modulepreload/i.test(match[0])) {
      const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(match[0]);
      if (href) add(href[1]);
    }
  }
  return found;
}

// 번들 안에서 같은 폴더의 다른 스크립트를 가리키는 문자열(동적 import 조각)을 한 단계만 따라갑니다.
function chunkUrls(code, base) {
  const found = [];
  for (const match of code.matchAll(/["'`]((?:\.{1,2}\/|\/)[\w./-]{1,200}\.m?js)["'`]/g)) {
    try { found.push(new URL(match[1], base)); } catch { /* 무시 */ }
  }
  return found;
}

function inlineScripts(html) {
  return Array.from(html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi), match => match[1]).filter(text => text.trim());
}

async function collectSite(raw, deps = { fetch, lookup: dns.lookup }) {
  const target = parseTarget(raw);
  const page = await fetchPublic(target, MAX_HTML_BYTES, deps);
  if (!page.text) throw problem(422, page.status && page.status !== 200 ? `사이트가 ${page.status} 응답을 돌려줬습니다.` : '첫 페이지가 너무 커서 읽지 않았습니다.');
  const home = page.url;
  const files = [{ path: `${home.host}${home.pathname === '/' ? '/index.html' : home.pathname}`, content: page.text }];
  let total = page.text.length;
  const skipped = { otherSite: 0, tooLarge: 0, failed: 0, overLimit: 0 };
  const seen = new Set();
  const queue = scriptUrls(page.text, home).map(url => ({ url, depth: 0 }));
  while (queue.length) {
    const { url, depth } = queue.shift();
    url.hash = '';
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    if (!sameSite(url.hostname, home.hostname)) { skipped.otherSite++; continue; }
    if (files.length - 1 >= MAX_SCRIPTS) { skipped.overLimit++; continue; }
    let result;
    try { result = await fetchPublic(url, MAX_SCRIPT_BYTES, deps); } catch { skipped.failed++; continue; }
    if (!result.text) { result.status === 200 ? skipped.tooLarge++ : skipped.failed++; continue; }
    if (/text\/html/i.test(result.type)) { skipped.failed++; continue; }
    if (total + result.text.length > MAX_TOTAL_BYTES) { skipped.tooLarge++; continue; }
    total += result.text.length;
    files.push({ path: `${url.host}${url.pathname}`, content: result.text });
    if (depth === 0) for (const next of chunkUrls(result.text, url)) queue.push({ url: next, depth: 1 });
  }
  const inline = inlineScripts(page.text);
  return {
    site: home.origin,
    files: files.map(file => ({ ...file, delivery: 'browser' })),
    inlineScripts: inline.length,
    skipped,
    limits: { scripts: MAX_SCRIPTS, scriptBytes: MAX_SCRIPT_BYTES, totalBytes: MAX_TOTAL_BYTES },
  };
}

const hits = new Map();
function limited(ip, now = Date.now()) {
  const recent = (hits.get(ip) || []).filter(time => now - time < 86400000);
  const minute = recent.filter(time => now - time < 60000).length;
  if (minute >= PER_MINUTE || recent.length >= PER_DAY) { hits.set(ip, recent); return true; }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'POST만 지원합니다.' }); }
  try {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) throw problem(403, '이 사이트에서만 사용할 수 있습니다.');
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
    if (limited(ip)) throw problem(429, '요청이 많습니다. 잠시 후 다시 시도하세요.');
    const payload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const result = await collectSite(payload && payload.url);
    return res.status(200).json(result);
  } catch (error) {
    const status = error.status || (error instanceof SyntaxError ? 400 : 500);
    if (!error.status) console.error('fetch-site error', error.name);
    return res.status(status).json({ error: error.status ? error.message : '사이트를 가져오는 중 문제가 생겼습니다.' });
  }
}

module.exports = handler;
Object.assign(module.exports, { collectSite, parseTarget, isPrivateAddress, scriptUrls, chunkUrls, sameSite, limited });
