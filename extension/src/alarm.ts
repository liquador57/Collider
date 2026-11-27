export interface AlarmsApi {
  get(name: string): Promise<unknown>;
  create(name: string, info: { periodInMinutes: number }): void;
}

/** Creates the alarm only if missing; re-creating it on every worker wake would reset its timer. */
export async function ensureAlarm(alarms: AlarmsApi, name: string, periodInMinutes: number): Promise<void> {
  if (!(await alarms.get(name))) alarms.create(name, { periodInMinutes });
}
