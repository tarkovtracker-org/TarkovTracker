export interface PassRoleJob {
  discord_id: string;
  user_id: string | null;
  tier: string | null;
  claim_token: string;
}
type Outcome = Omit<PassRoleJob, 'discord_id'> & { success: boolean };
interface Dependencies {
  claim: () => Promise<PassRoleJob[]>;
  finish: (outcomes: Outcome[]) => Promise<number>;
  apply: (discord: string, tier: string | null) => Promise<void>;
}
const LIMIT = 25;
const CONCURRENCY = 5;
const MAX_BATCHES = 5;
async function syncJob(job: PassRoleJob, apply: Dependencies['apply']): Promise<Outcome> {
  const { discord_id, ...snapshot } = job;
  try {
    await apply(discord_id, job.tier);
    return { ...snapshot, success: true };
  } catch {
    return { ...snapshot, success: false };
  }
}
async function syncBatch(jobs: PassRoleJob[], apply: Dependencies['apply'], deadline: number) {
  const outcomes: Outcome[] = [];
  for (let offset = 0; offset < jobs.length; offset += CONCURRENCY) {
    // Leave unstarted jobs leased for recovery rather than granting from an old snapshot.
    if (Date.now() >= deadline) break;
    const group = jobs.slice(offset, offset + CONCURRENCY);
    outcomes.push(...(await Promise.all(group.map((job) => syncJob(job, apply)))));
  }
  return outcomes;
}
function hasBacklog(claimed: number, completed: number, stale: number) {
  return claimed === LIMIT || completed < claimed || stale > 0;
}
// A short batch normally drains the queue. A changed owner or tier also needs a
// compensating pass, including when the previous grant completed after unlink.
export async function drainPassRoles({ claim, finish, apply }: Dependencies) {
  const deadline = Date.now() + 50_000;
  const totals = { succeeded: 0, failed: 0, more: true };
  for (let i = 0; i < MAX_BATCHES && Date.now() < deadline; i++) {
    const jobs = await claim();
    const outcomes = await syncBatch(jobs, apply, deadline);
    const stale = outcomes.length ? await finish(outcomes) : 0;
    const failed = outcomes.filter((result) => !result.success).length;
    totals.failed += failed;
    totals.succeeded += outcomes.length - failed - stale;
    totals.more = hasBacklog(jobs.length, outcomes.length, stale);
    if (!totals.more) break;
  }
  return totals;
}
