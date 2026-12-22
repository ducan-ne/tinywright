import { ProgressController } from 'playwright:server';
import type { Progress } from 'playwright:server';

export const DEFAULT_TIMEOUT = 30_000;

export type { Progress };

/** Runs a server-side Playwright operation with a deadline. */
export function run<T>(task: (progress: Progress) => Promise<T>, timeout = DEFAULT_TIMEOUT): Promise<T> {
  return new ProgressController().run(task, timeout);
}
