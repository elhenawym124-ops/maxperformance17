jest.mock('../../services/socketService', () => ({ emitToCompany: jest.fn() }));

const socketService = require('../../services/socketService');
const bus = require('../../services/agentRealtimeBus');

describe('agentRealtimeBus', () => {
  beforeEach(() => {
    bus._resetForTests();
    socketService.emitToCompany.mockClear();
  });

  test('a desktop command reaches the app streams but not the company web pages', () => {
    const heard = [];
    bus.subscribeCompanies(['comp_a'], (evt) => heard.push(evt.type));

    bus.publish('comp_a', 'agent:approval_created', {});
    bus.publish('comp_a', 'agent:desktop_command', { commandId: 'c1' });

    expect(heard).toEqual(['agent:approval_created', 'agent:desktop_command']);
    expect(socketService.emitToCompany.mock.calls.map(([, type]) => type)).toEqual(['agent:approval_created']);
  });
});
