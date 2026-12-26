export interface TaskCompany {
  id: string;
  name: string;
  role: string;
}

export interface TaskSession {
  serverUrl: string;
  token: string;
  companyId: string;
  fingerprint: string;
}

/** What this needs from the API client. */
export interface TaskClient {
  configure(serverUrl: string, token: string, companyId?: string, fingerprint?: string): void;
  getMyCompanies(): Promise<TaskCompany[]>;
  getRunningTaskTimer(): Promise<any>;
  stopTaskTimer(entryId: string): Promise<any>;
}

/**
 * Whose tasks are on screen. Someone who works in several companies can open the tasks of another
 * one, while attendance, activity, goals and pay stay with the company they signed in to: those use
 * the home client, and nothing here ever changes it.
 */
export class TaskCompanies<C extends TaskClient> {
  companies: TaskCompany[] = [];
  /** Empty while the home company's tasks are open. */
  chosenId = '';
  private readonly home: C;
  private readonly makeClient: () => C;
  private session: TaskSession | null = null;
  private others = new Map<string, C>();

  constructor(home: C, makeClient: () => C) {
    this.home = home;
    this.makeClient = makeClient;
  }

  start(session: TaskSession, chosenId = ''): void {
    this.stop();
    this.session = session;
    this.chosenId = chosenId === session.companyId ? '' : chosenId;
  }

  stop(): void {
    this.session = null;
    this.companies = [];
    this.chosenId = '';
    this.others.clear();
  }

  get homeId(): string {
    return this.session?.companyId || '';
  }

  /** The company whose tasks are open; null for the home one, or before the list has loaded. */
  get chosen(): TaskCompany | null {
    return this.companies.find((company) => company.id === this.chosenId) || null;
  }

  get current(): C {
    return this.client(this.chosenId);
  }

  /** Reads the companies again. One the user no longer works in is closed. */
  async load(): Promise<void> {
    const session = this.session;
    const companies = await this.home.getMyCompanies();
    if (this.session !== session) return; // signed out or in again meanwhile
    this.companies = companies;
    if (this.chosenId && !this.chosen) this.chosenId = '';
  }

  choose(id: string): boolean {
    if (id !== this.homeId && !this.companies.some((company) => company.id === id)) return false;
    this.chosenId = id === this.homeId ? '' : id;
    return true;
  }

  /** The home company, and the chosen one when it is another. `name` is empty for the home one. */
  watched(): { id: string; name: string; client: C }[] {
    const home = { id: this.homeId, name: '', client: this.home };
    return this.chosenId ? [home, { id: this.chosenId, name: this.chosen?.name || '', client: this.current }] : [home];
  }

  /** Stops the user's timers in every company: a break or the end of the day is not one company's. */
  async stopRunningTimers(): Promise<number> {
    const ids = new Set(['', this.chosenId, ...this.companies.map((company) => company.id)]);
    ids.delete(this.homeId);
    const stopped = await Promise.all([...ids].map((id) => this.stopTimersOf(this.client(id)).catch(() => 0)));
    return stopped.reduce((sum, count) => sum + count, 0);
  }

  private async stopTimersOf(client: C): Promise<number> {
    const running = await client.getRunningTaskTimer();
    const timers: any[] = running?.runningTimers || (running?.runningTimer ? [running.runningTimer] : []);
    const results = await Promise.allSettled(timers.filter((timer) => timer?.id).map((timer) => client.stopTaskTimer(timer.id)));
    return results.filter((result) => result.status === 'fulfilled').length;
  }

  private client(id: string): C {
    if (!id || id === this.homeId || !this.session) return this.home;
    let client = this.others.get(id);
    if (!client) {
      client = this.makeClient();
      client.configure(this.session.serverUrl, this.session.token, id, this.session.fingerprint);
      this.others.set(id, client);
    }
    return client;
  }
}
