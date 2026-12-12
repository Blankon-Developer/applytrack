// Glints and JobStreet report each application's status timeline. The rows keep that timeline,
// mapped to ApplyTrack statuses, and take the latest step as the current status.
import { mapPlatformStatus } from "../parsers/index.ts";
import { date, text, type SourceRow } from "../row-values.ts";
import type { PlatformApplicationCandidate, PlatformName } from "../parsers/platform.ts";

export function timelineRows(platform: PlatformName, rawRows: PlatformApplicationCandidate[]): SourceRow[] {
  return rawRows.map((row) => {
    const timeline = (row.timeline ?? [])
      .flatMap((step) => {
        const changedAt = date(step.at);
        return changedAt
          ? [
              {
                changedAt,
                newStatus: mapPlatformStatus(platform, step.status),
                note: text(step.message, 450) || "Synced from " + platform + " [" + text(step.status, 100) + "]",
              },
            ]
          : [];
      })
      .sort((a, b) => a.changedAt.localeCompare(b.changedAt));
    const last = timeline.at(-1);
    return {
      ...row,
      timeline,
      observedAt: last?.changedAt,
      status: last?.newStatus ?? mapPlatformStatus(platform, row.platformStatus),
    };
  });
}
