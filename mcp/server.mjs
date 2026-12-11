import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import privacy from '../dist/privacy.js';
import { presentFinding, ScanError, scanProject, summarize } from './scan.mjs';

const { values } = parseArgs({ options: { workspace: { type: 'string' } } });
const workspace = await realpath(values.workspace ?? process.cwd());
const maxBaselines = 12;
const sourcePath = z.string().trim().min(1).describe('작업 폴더 안에 있는 파일 또는 폴더 경로');
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

function toolResponse(callback) {
  return async input => {
    try {
      const result = await callback(input);
      return {
        content: [{ type: 'text', text: JSON.stringify(result) }],
        structuredContent: result,
      };
    } catch (error) {
      const message = error instanceof ScanError ? error.message : '개인정보 점검을 완료하지 못했습니다.';
      if (!(error instanceof ScanError)) console.error(error);
      return { isError: true, content: [{ type: 'text', text: message }] };
    }
  };
}

function createServer() {
  const server = new McpServer({ name: 'chulsi-jeongeom', version: '1.0.0' });
  const baselines = new Map();

  server.registerTool('scan_privacy', {
    title: '출시전검 개인정보 단서 점검',
    description: '선택한 로컬 소스에서 개인정보 수집, 저장, 외부 전송, 처리방침 단서의 위치를 찾습니다. 반환된 기준 ID를 같은 MCP 세션의 compare_privacy에 사용할 수 있습니다. 코드 실행이나 네트워크 요청은 하지 않습니다.',
    inputSchema: z.object({ path: sourcePath }),
    annotations,
  }, toolResponse(async ({ path }) => {
    const report = await scanProject(workspace, path);
    const id = randomUUID();
    baselines.set(id, report);
    if (baselines.size > maxBaselines) baselines.delete(baselines.keys().next().value);

    return {
      baseline_id: id,
      ...summarize(report),
      findings: report.findings.map(presentFinding),
    };
  }));

  server.registerTool('compare_privacy', {
    title: '출시전검 수정 전후 비교',
    description: '같은 MCP 세션에서 scan_privacy로 저장한 기준과 새 점검을 비교합니다. 경로를 생략하면 원래 범위를 다시 읽고, 경로를 지정하면 다른 버전의 파일이나 폴더와 비교합니다.',
    inputSchema: z.object({
      baseline_id: z.string().min(1).describe('scan_privacy가 발급한 기준 ID'),
      path: sourcePath.optional(),
    }),
    annotations,
  }, toolResponse(async ({ baseline_id, path }) => {
    const before = baselines.get(baseline_id);
    if (!before) throw new ScanError('이 세션에서 기준을 찾지 못했습니다. scan_privacy로 수정 전 기준을 다시 저장해 주세요.');

    const after = await scanProject(workspace, path ?? before.path);
    const delta = privacy.compare(before, after);
    return {
      baseline_id,
      before: summarize(before),
      after: summarize(after),
      changes: {
        added: delta.added.map(presentFinding),
        absent: delta.absent.map(presentFinding),
        unchanged_count: delta.unchanged.length,
      },
    };
  }));

  return server;
}

await serveStdio(createServer);
