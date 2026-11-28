import cron, { type ScheduledTask } from 'node-cron';
import { FOUR_HOURS_MS, RefreshPipeline } from './pipeline/refreshPipeline.js';
import type { FeedRepository } from './db.js';

export function computeNextFourHourTimestamp(now = new Date()): string {
  const next = new Date(now.getTime());
  const nextHour = Math.floor(next.getHours() / 4) * 4 + 4;
  next.setHours(nextHour, 0, 0, 0);
  if (next.getTime() <= now.getTime()) {
    return new Date(now.getTime() + FOUR_HOURS_MS).toISOString();
  }
  return next.toISOString();
}

export function startScheduler(
  pipeline: RefreshPipeline,
  repo: FeedRepository
): { task: ScheduledTask; stop: () => void } {
  const schedule = (process.env.CRON_SCHEDULE || '0 */4 * * *').trim();

  const task = cron.schedule(schedule, () => {
    console.log(`[scheduler] Running scheduled 4-hour feed refresh (${schedule})`);
    pipeline
      .run(computeNextFourHourTimestamp())
      .then((b) =>
        console.log(
          `[scheduler] Refreshed ${b.postCount} posts via ${b.summarizerMode}`
        )
      )
      .catch((err) => console.error('[scheduler] Refresh failed:', err));
  });

  // Auto-populate on first boot if database has no briefing yet
  if (!repo.getLatestBatchId()) {
    console.log('[scheduler] Empty database detected — running initial feed refresh...');
    pipeline
      .run(computeNextFourHourTimestamp())
      .then((b) =>
        console.log(
          `[scheduler] Initial refresh complete: ${b.postCount} posts (${b.summarizerMode})`
        )
      )
      .catch((err) => console.error('[scheduler] Initial refresh failed:', err));
  }

  return {
    task,
    stop() {
      task.stop();
    },
  };
}
