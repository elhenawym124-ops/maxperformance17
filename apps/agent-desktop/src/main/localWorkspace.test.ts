import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { listWorkspaceFiles, readWorkspaceFileForAgent, resolveSafeWorkspacePath } from './localWorkspace';
import { validateLocalMcpConfig } from './localMcp';

let tmpDir: string | null = null;

afterEach(async () => {
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  }
});

describe('Local Workspace Sandbox & Local MCP security (v3.1.0)', () => {
  it('blocks path traversal and disallowed executable extensions', () => {
    const root = path.join(os.tmpdir(), 'maxp-ws-test');
    expect(() => resolveSafeWorkspacePath(root, '../secret.csv')).toThrow(/خارج مجلد العمل/);
    expect(() => resolveSafeWorkspacePath(root, 'payload.exe')).toThrow(/غير مسموح/);
    expect(() => resolveSafeWorkspacePath(root, 'script.ps1')).toThrow(/غير مسموح/);
    expect(resolveSafeWorkspacePath(root, 'orders.csv')).toBe(path.join(root, 'orders.csv'));
  });

  it('lists only allowlisted files and reads truncated previews of large CSV sheets', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'maxp-ws-'));
    await fs.writeFile(path.join(tmpDir, 'turbo.csv'), 'order,status\n' + Array.from({ length: 200 }, (_, i) => `ORD-${i},ok`).join('\n'), 'utf8');
    await fs.writeFile(path.join(tmpDir, 'bad.bat'), '@echo off', 'utf8');

    const files = await listWorkspaceFiles(tmpDir);
    expect(files.map((f) => f.name)).toEqual(['turbo.csv']);

    const preview = await readWorkspaceFileForAgent(tmpDir, 'turbo.csv');
    expect(preview.kind).toBe('text');
    expect(preview.truncated).toBe(true);
    expect(preview.totalLines).toBe(201);
  });

  it('allows only safe executables in local MCP configs', () => {
    expect(() => validateLocalMcpConfig({ id: '1', name: 'bad', command: 'powershell', args: [], enabled: true })).toThrow(/node/);
    expect(() => validateLocalMcpConfig({ id: '2', name: 'sheets', command: 'npx', args: ['-y', 'mcp-server'], enabled: true })).not.toThrow();
  });
});
