import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const executable = fileURLToPath(new URL('./server.mjs', import.meta.url));
const demo = fileURLToPath(new URL('./demo/', import.meta.url));

async function connect(t, workspace) {
  const client = new Client({ name: 'chulsi-jeongeom-test', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [executable, '--workspace', workspace],
  });
  t.after(() => client.close());
  await client.connect(transport);
  return client;
}

test('MCP compares the two demo versions over stdio', async t => {
  const client = await connect(t, demo);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ['compare_privacy', 'scan_privacy']);
  assert.ok(tools.every(tool => tool.annotations?.readOnlyHint));

  const scanned = await client.callTool({ name: 'scan_privacy', arguments: { path: 'before' } });
  assert.ok(!scanned.isError);
  const before = scanned.structuredContent;
  assert.deepEqual(before.counts, { collection: 4, storage: 2, transfer: 1, review: 1 });
  assert.equal(before.findings.find(finding => finding.kind === 'transfer').line, 3);
  assert.doesNotMatch(scanned.content[0].text, /await fetch|JSON\.stringify/);

  const rescanned = await client.callTool({
    name: 'compare_privacy',
    arguments: { baseline_id: before.baseline_id, path: 'after' },
  });
  assert.ok(!rescanned.isError);
  const delta = rescanned.structuredContent;
  assert.equal(delta.before.total_findings, 8);
  assert.equal(delta.after.total_findings, 6);
  assert.equal(delta.changes.unchanged_count, 6);
  assert.deepEqual(delta.changes.added, []);
  assert.deepEqual(delta.changes.absent.map(finding => finding.kind), ['transfer', 'review']);
});

test('MCP rescans the original folder after editing it and rejects an outside path', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'chulsi-jeongeom-mcp-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const project = join(workspace, 'project');
  await cp(join(demo, 'before'), project, { recursive: true });
  const client = await connect(t, workspace);

  const invalid = await client.callTool({ name: 'scan_privacy', arguments: { path: '..' } });
  assert.equal(invalid.isError, true);
  const { structuredContent: before } = await client.callTool({ name: 'scan_privacy', arguments: { path: 'project' } });
  await cp(join(demo, 'after'), project, { recursive: true });

  const { structuredContent: delta } = await client.callTool({
    name: 'compare_privacy',
    arguments: { baseline_id: before.baseline_id },
  });
  assert.equal(delta.after.path, 'project');
  assert.equal(delta.after.total_findings, 6);
  assert.equal(delta.changes.unchanged_count, 6);
  assert.equal(delta.changes.absent.length, 2);
});

test('MCP comparison accepts only a baseline created in its current session', async t => {
  const first = await connect(t, demo);
  const second = await connect(t, demo);
  const scanned = await first.callTool({ name: 'scan_privacy', arguments: { path: 'before' } });
  assert.ok(!scanned.isError);
  const baseline_id = scanned.structuredContent.baseline_id;
  const args = { baseline_id, path: 'after' };
  const rejected = await second.callTool({ name: 'compare_privacy', arguments: args });
  assert.equal(rejected.isError, true);
  const accepted = await first.callTool({ name: 'compare_privacy', arguments: args });
  assert.ok(!accepted.isError);
  assert.equal(accepted.structuredContent.after.total_findings, 6);
});
