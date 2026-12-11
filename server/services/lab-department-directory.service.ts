import type { H3Event } from 'h3';
import { listLabDirectoryMembers } from './domain-group-directory.service';
import { summarizeLabDirectory, unavailableLabDirectory, type LabDirectorySummary } from '../utils/lab-department-directory';

// Coalesce simultaneous home requests; do not block other department cards on an AD error.
let snapshot: { until: number; value: LabDirectorySummary } | undefined;
let inFlight: Promise<LabDirectorySummary> | undefined;
export async function resolveLabDirectory(event: H3Event): Promise<LabDirectorySummary> {
  if (snapshot && snapshot.until > Date.now()) return snapshot.value;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const value = summarizeLabDirectory(await listLabDirectoryMembers(event));
      snapshot = { value, until: Date.now() + 5 * 60_000 };
      return value;
    } catch (error) {
      console.warn('[ULK AD] Directory snapshot unavailable:', error instanceof Error ? error.message : 'unknown error');
      const value = unavailableLabDirectory();
      snapshot = { value, until: Date.now() + 30_000 };
      return value;
    }
  })();
  try { return await inFlight; } finally { inFlight = undefined; }
}
