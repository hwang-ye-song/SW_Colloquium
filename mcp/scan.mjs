import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import privacy from '../dist/privacy.js';

const { analyze, isExcludedPathPart, isSourceFile, MAX_FILE_BYTES, MAX_TOTAL_BYTES, MAX_FILES } = privacy;

export class ScanError extends Error {}

function isInside(root, path) {
  const remainder = relative(root, path);
  return remainder !== '..' && !remainder.startsWith(`..${sep}`) && !isAbsolute(remainder);
}

const portablePath = (root, path) => relative(root, path).split(sep).join('/');

async function resolveSelection(workspace, requestedPath) {
  const selection = resolve(workspace, requestedPath);
  if (!isInside(workspace, selection)) {
    throw new ScanError('점검 경로는 현재 작업 폴더 안에 있어야 합니다.');
  }

  let path;
  let info;
  try {
    path = await realpath(selection);
    info = await lstat(selection);
  } catch {
    throw new ScanError('해당 파일이나 폴더를 열 수 없습니다. 경로를 확인해 주세요.');
  }
  if (!isInside(workspace, path) || info.isSymbolicLink()) {
    throw new ScanError('작업 폴더 안의 일반 파일이나 폴더를 직접 지정해 주세요.');
  }
  if (portablePath(workspace, path).split('/').some(part => part.startsWith('.'))) {
    throw new ScanError('숨김 파일과 숨김 폴더는 점검 범위에서 제외합니다.');
  }
  if (!info.isFile() && !info.isDirectory()) {
    throw new ScanError('점검할 소스 파일이나 폴더를 지정해 주세요.');
  }
  return { path, directory: info.isDirectory() };
}

async function* sourceCandidates(selection, stats) {
  if (!selection.directory) {
    yield selection.path;
    return;
  }

  let entries;
  try {
    entries = await readdir(selection.path, { withFileTypes: true });
  } catch {
    stats.unreadable_directories += 1;
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const path = join(selection.path, entry.name);
    if (entry.isFile()) yield path;
    if (entry.isDirectory() && !isExcludedPathPart(entry.name)) {
      yield* sourceCandidates({ path, directory: true }, stats);
    }
  }
}

async function readSource(root, candidate, remaining) {
  const path = await realpath(candidate);
  if (!isInside(root, path) || !(await lstat(candidate)).isFile()) return null;

  const handle = await open(path, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile()) return null;
    if (info.size > MAX_FILE_BYTES || info.size > remaining) return { limited: true };

    const buffer = Buffer.alloc(info.size + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const data = buffer.subarray(0, bytesRead);
    if (bytesRead !== info.size || data.includes(0)) return null;
    return { bytes: bytesRead, content: data.toString('utf8') };
  } finally {
    await handle.close();
  }
}

export async function scanProject(workspace, requestedPath) {
  const selection = await resolveSelection(workspace, requestedPath);
  const root = selection.directory ? selection.path : dirname(selection.path);
  const stats = { skipped_files: 0, unreadable_directories: 0, limit_reached: false };
  const files = [];
  let usedBytes = 0;

  for await (const candidate of sourceCandidates(selection, stats)) {
    const path = portablePath(root, candidate);
    if (!isSourceFile(path)) {
      stats.skipped_files += 1;
      continue;
    }
    if (files.length >= MAX_FILES) {
      stats.limit_reached = true;
      break;
    }

    const source = await readSource(root, candidate, MAX_TOTAL_BYTES - usedBytes).catch(() => null);
    if (!source || source.limited) {
      stats.skipped_files += 1;
      if (source?.limited) stats.limit_reached = true;
      continue;
    }
    files.push({ path, content: source.content });
    usedBytes += source.bytes;
  }

  if (!files.length) {
    throw new ScanError('읽을 수 있는 소스 파일을 찾지 못했습니다. 점검 경로와 파일 형식을 확인해 주세요.');
  }

  const { counts, findings, fileCount } = analyze(files);
  return { path: portablePath(workspace, selection.path) || '.', counts, findings, fileCount, stats };
}

export function summarize(report) {
  return {
    path: report.path,
    file_count: report.fileCount,
    total_findings: report.findings.length,
    counts: report.counts,
    ...report.stats,
  };
}

export function presentFinding({ key: _key, ...finding }) {
  return finding;
}
