import {
  mergeOptimusSnapshots,
  type OptimusSyncSnapshot,
} from "./optimus-sync-model.ts";

export type OptimusSnapshotPushResult = {
  ok: boolean;
  conflict: boolean;
  suspended: boolean;
  snapshot: OptimusSyncSnapshot | null;
  revision: number;
};

type PushInput = {
  baseRevision: number | null;
  snapshot: OptimusSyncSnapshot;
};

/**
 * Pushes the initialization snapshot and performs one bounded read/merge/retry
 * when another device wins the optimistic revision race.
 *
 * A second conflict is surfaced to the caller so the bridge can defer and
 * restart initialization; it never silently marks an unpersisted merge as synced.
 */
export async function pushOptimusSnapshotWithRecovery(options: {
  snapshot: OptimusSyncSnapshot;
  baseRevision: number | null;
  preferLocalProfile: boolean;
  push: (input: PushInput) => Promise<OptimusSnapshotPushResult>;
}): Promise<OptimusSnapshotPushResult> {
  const first = await options.push({
    baseRevision: options.baseRevision,
    snapshot: options.snapshot,
  });

  if (first.suspended || first.ok || !first.conflict || !first.snapshot) {
    return first;
  }

  const merged = mergeOptimusSnapshots(options.snapshot, first.snapshot, {
    preferLocalProfile: options.preferLocalProfile,
  });
  const retry = await options.push({
    baseRevision: first.revision,
    snapshot: merged,
  });

  if (retry.conflict && retry.snapshot && !retry.suspended) {
    throw new Error("Conflit de synchronisation persistant après une nouvelle tentative");
  }

  return retry;
}
