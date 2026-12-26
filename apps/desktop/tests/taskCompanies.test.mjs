import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskCompanies } from '../src/shared/taskCompanies.ts';

const COMPANIES = [
  { id: 'home', name: 'سوان', role: 'AGENT' },
  { id: 'flora', name: 'فلورا', role: 'MANAGER' },
  { id: 'tala', name: 'تالا', role: 'AGENT' },
];
const SESSION = { serverUrl: 'https://maxp.test', token: 't', companyId: 'home', fingerprint: 'pc' };

function setup({ timers = {}, companies = COMPANIES } = {}) {
  const calls = [];
  const makeClient = () => ({
    company: '',
    configure(serverUrl, token, companyId, fingerprint) {
      this.company = companyId;
      calls.push(['configure', serverUrl, token, companyId, fingerprint]);
    },
    getMyCompanies: async () => companies,
    async getRunningTaskTimer() {
      const running = timers[this.company];
      if (running instanceof Error) throw running;
      return { runningTimers: running || [] };
    },
    async stopTaskTimer(id) { calls.push(['stop', this.company, id]); },
  });
  const home = makeClient();
  home.company = 'home';
  return { calls, home, tasks: new TaskCompanies(home, makeClient) };
}

test('choosing another company leaves the home client untouched', async () => {
  const { calls, home, tasks } = setup();
  tasks.start(SESSION);
  await tasks.load();
  assert.equal(tasks.current, home);

  assert.equal(tasks.choose('flora'), true);
  assert.notEqual(tasks.current, home);
  assert.equal(tasks.current.company, 'flora');
  assert.equal(tasks.chosen.role, 'MANAGER');
  assert.equal(home.company, 'home');
  assert.deepEqual(calls, [['configure', 'https://maxp.test', 't', 'flora', 'pc']]);

  tasks.choose('home');
  assert.equal(tasks.current, home);
  assert.equal(tasks.chosen, null);
});

test('a company the user does not work in cannot be chosen', async () => {
  const { tasks } = setup();
  tasks.start(SESSION);
  await tasks.load();
  assert.equal(tasks.choose('stranger'), false);
  assert.equal(tasks.chosenId, '');
});

test('the saved company opens at start, until the user no longer works in it', async () => {
  const { home, tasks } = setup({ companies: COMPANIES.slice(0, 1) });
  tasks.start(SESSION, 'flora');
  assert.equal(tasks.current.company, 'flora');
  await tasks.load();
  assert.equal(tasks.current, home);
});

test('a break stops the timers of every company, even when one does not answer', async () => {
  const { calls, tasks } = setup({ timers: { home: [{ id: 1 }], flora: new Error('down'), tala: [{ id: 2 }, { id: 3 }] } });
  tasks.start(SESSION);
  await tasks.load();
  assert.equal(await tasks.stopRunningTimers(), 3);
  assert.deepEqual(calls.filter(([name]) => name === 'stop').map(([, ...rest]) => rest.join()).sort(), ['home,1', 'tala,2', 'tala,3']);
});

test('notices follow the home company and the chosen one', async () => {
  const { tasks } = setup();
  tasks.start(SESSION);
  await tasks.load();
  assert.deepEqual(tasks.watched().map(({ id, name }) => [id, name]), [['home', '']]);
  tasks.choose('flora');
  assert.deepEqual(tasks.watched().map(({ id, name }) => [id, name]), [['home', ''], ['flora', 'فلورا']]);
});

test('signing out forgets the companies, even while they are loading', async () => {
  const { home, tasks } = setup();
  tasks.start(SESSION, 'flora');
  const loading = tasks.load();
  tasks.stop();
  await loading;
  assert.deepEqual(tasks.companies, []);
  assert.equal(tasks.current, home);
});
