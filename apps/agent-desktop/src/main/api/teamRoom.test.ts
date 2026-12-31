import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requestMock, streamJsonMock } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  streamJsonMock: vi.fn(),
}));

vi.mock('./client', () => ({
  ApiClient: vi.fn().mockImplementation(() => ({
    request: requestMock,
    stream: vi.fn(),
    streamJson: streamJsonMock,
  })),
  ApiError: class ApiError extends Error {},
  toApiError: (err: unknown) => ({ message: String(err), status: 500 }),
}));
vi.mock('../store', () => ({
  brandingCache: { get: () => null, set: vi.fn() },
  companiesCache: { get: () => [], set: vi.fn() },
  session: { isAuthenticated: true, token: 'tok', serverUrl: 'https://maxp.online', user: { id: 'u1', companyId: 'c1' } },
}));
vi.mock('../device', () => ({ describeDevice: () => ({}) }));
vi.mock('../offlineCache', () => ({ loadOfflineSnapshot: () => null, saveOfflineSnapshot: vi.fn() }));

import { api } from './index';

beforeEach(() => {
  requestMock.mockReset();
  streamJsonMock.mockReset();
});

describe('Desktop Team Room API client', () => {
  it('routes streamTeamOrchestrate through client.streamJson so 401 refresh and tenant headers apply', async () => {
    streamJsonMock.mockResolvedValue(undefined);
    const onEvent = vi.fn();
    const signal = new AbortController().signal;

    await api.streamTeamOrchestrate({ goal: 'عرض', roomId: 'room_1', mode: 'plan' }, onEvent, signal);

    expect(streamJsonMock).toHaveBeenCalledWith(
      '/api/v1/agent/agents/orchestrate/stream',
      { goal: 'عرض', roomId: 'room_1', mode: 'plan' },
      onEvent,
      signal,
    );
  });

  it('calls stopTeamRun, listTeamRooms, and syncTeamDraftDecision on the right endpoints', async () => {
    requestMock.mockResolvedValueOnce({ stopped: true });
    expect(await api.stopTeamRun('run_1')).toBe(true);
    expect(requestMock).toHaveBeenLastCalledWith('POST', '/api/v1/agent/team-rooms/runs/run_1/stop', { retry: true });

    requestMock.mockResolvedValueOnce({ rooms: [{ id: 'room_1', title: 'غرفة' }] });
    expect(await api.listTeamRooms()).toEqual([{ id: 'room_1', title: 'غرفة' }]);
    expect(requestMock).toHaveBeenLastCalledWith('GET', '/api/v1/agent/team-rooms', { query: { limit: '40' } });

    requestMock.mockResolvedValueOnce({ success: true });
    await api.syncTeamDraftDecision('run_1', 'd_1', 'approved', 'ok');
    expect(requestMock).toHaveBeenLastCalledWith(
      'PATCH',
      '/api/v1/agent/team-rooms/runs/run_1/drafts/d_1',
      { body: { status: 'approved', note: 'ok' } },
    );
  });

  it('encodes compound epoch:seq string lastEventId on streamTeamRunReconnect without Number truncation', async () => {
    streamJsonMock.mockResolvedValue(undefined);
    const onEvent = vi.fn();
    const signal = new AbortController().signal;

    await api.streamTeamRunReconnect('run_2', onEvent, signal, '2:5');
    expect(streamJsonMock).toHaveBeenLastCalledWith(
      '/api/v1/agent/team-rooms/runs/run_2/stream?lastEventId=2%3A5',
      undefined,
      onEvent,
      signal,
      'GET',
    );

    await api.streamTeamRunReconnect('run_2', onEvent, signal, 0);
    expect(streamJsonMock).toHaveBeenLastCalledWith(
      '/api/v1/agent/team-rooms/runs/run_2/stream',
      undefined,
      onEvent,
      signal,
      'GET',
    );
  });
});
