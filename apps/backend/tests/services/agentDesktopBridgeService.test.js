const bridge = require('../../services/agentDesktopBridgeService');

describe('agentDesktopBridgeService', () => {
  beforeEach(() => {
    bridge._resetForTests();
  });

  test('registers bridge, reports online status, and enforces tenant isolation on dispatch', async () => {
    bridge.registerBridge({
      companyId: 'comp_a',
      deviceId: 'dev_1',
      localMcpServers: [{ id: 's1', name: 'playwright', enabled: true }],
      browserProfiles: [{ profileId: 'client_1', url: 'https://business.facebook.com', title: 'Meta' }],
    });

    const statusA = bridge.getBridgeStatus('comp_a');
    expect(statusA.online).toBe(true);
    expect(statusA.count).toBe(1);
    expect(statusA.bridges[0].localMcpServers[0].name).toBe('playwright');

    const statusB = bridge.getBridgeStatus('comp_b');
    expect(statusB.online).toBe(false);

    await expect(
      bridge.dispatchCommand({ companyId: 'comp_b', kind: 'browser', action: 'open', payload: { url: 'https://example.com' } }),
    ).rejects.toMatchObject({ code: 'DESKTOP_BRIDGE_OFFLINE', statusCode: 503 });
  });

  test('dispatches command over publishFn and resolves with matching company result', async () => {
    bridge.registerBridge({ companyId: 'comp_a', deviceId: 'dev_1' });

    let captured = null;
    const promise = bridge.dispatchCommand({
      companyId: 'comp_a',
      kind: 'browser',
      action: 'snapshot',
      payload: { profileId: 'client_swan' },
      timeoutMs: 5_000,
      publishFn: (cid, type, data) => {
        captured = { cid, type, data };
      },
    });

    expect(captured.cid).toBe('comp_a');
    expect(captured.type).toBe('agent:desktop_command');
    expect(captured.data.kind).toBe('browser');
    expect(captured.data.action).toBe('snapshot');

    // Cross-tenant spoof attempt must be rejected
    const spoof = bridge.resolveCommand({
      companyId: 'comp_evil',
      commandId: captured.data.commandId,
      deviceId: 'dev_1',
      ok: true,
      data: { hacked: true },
    });
    expect(spoof.accepted).toBe(false);
    expect(spoof.code).toBe('CROSS_TENANT_FORBIDDEN');

    // Legitimate tenant resolves cleanly
    const okRes = bridge.resolveCommand({
      companyId: 'comp_a',
      commandId: captured.data.commandId,
      deviceId: 'dev_1',
      ok: true,
      data: { title: 'Ads Manager', url: 'https://adsmanager.facebook.com' },
    });
    expect(okRes.accepted).toBe(true);

    const resolved = await promise;
    expect(resolved.ok).toBe(true);
    expect(resolved.data.title).toBe('Ads Manager');
  });

  test('rejects unsupported command kinds and oversized results', async () => {
    bridge.registerBridge({ companyId: 'comp_a', deviceId: 'dev_1' });

    await expect(
      bridge.dispatchCommand({ companyId: 'comp_a', kind: 'shell', action: 'rm' }),
    ).rejects.toMatchObject({ statusCode: 400 });

    let cmdId = '';
    const pending = bridge.dispatchCommand({
      companyId: 'comp_a',
      kind: 'local_mcp',
      action: 'call_tool',
      publishFn: (_cid, _type, data) => {
        cmdId = data.commandId;
      },
    });

    const huge = bridge.resolveCommand({
      companyId: 'comp_a',
      commandId: cmdId,
      deviceId: 'dev_1',
      ok: true,
      data: { blob: 'x'.repeat(1_800_000) },
    });
    expect(huge.accepted).toBe(false);
    expect(huge.code).toBe('PAYLOAD_TOO_LARGE');

    await expect(pending).rejects.toMatchObject({ statusCode: 413 });
  });
});
