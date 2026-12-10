import assert from "node:assert/strict";
import test from "node:test";

import {
  SYNC_QUEUE_MAX_EVENTS,
  capSyncQueue,
  removeSyncedEvents,
  transmittedEventIds,
} from "./sync-policy.ts";

/* ============================================================================
   File de synchronisation — module PUR.

   QA L5-3 : la file n'était purgée qu'après un succès des upserts
   `progressions` / `profiles`, mais on en retirait TOUS les ids — y compris des
   événements qu'aucun endpoint n'envoie (`CONTACT_MESSAGE`). Ces tests fixent
   la règle : ne retirer que ce qui est réellement transmis, borner le reste.
   ============================================================================ */

type Event = { id: string; type: string; createdAt: number };

function event(id: string, type: string, createdAt = 1): Event {
  return { id, type, createdAt };
}

test("seuls les types portés par progressions/profiles sont marqués transmis", () => {
  const queue = [
    event("e1", "QUESTION_ANSWERED"),
    event("e2", "REVIEW_COMPLETED"),
    event("e3", "CASE_COMPLETED"),
    event("e4", "ACHIEVEMENT_UNLOCKED"),
    event("e5", "CONTACT_MESSAGE"),
  ];
  assert.deepEqual(transmittedEventIds(queue), ["e1", "e2", "e3", "e4"]);
});

test("un CONTACT_MESSAGE n'est jamais retiré par une sync réussie", () => {
  const queue = [event("e1", "QUESTION_ANSWERED"), event("e5", "CONTACT_MESSAGE")];
  const remaining = removeSyncedEvents(queue, transmittedEventIds(queue));
  assert.deepEqual(
    remaining.map((item) => item.id),
    ["e5"],
  );
});

test("une file sans type transmissible n'est pas purgée", () => {
  const queue = [event("e5", "CONTACT_MESSAGE")];
  const remaining = removeSyncedEvents(queue, transmittedEventIds(queue));
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, "e5");
});

test("le plafond conserve les événements les plus RÉCENTS", () => {
  const queue = Array.from({ length: 5 }, (_, index) =>
    event(`e${index}`, "CONTACT_MESSAGE", index),
  );
  const capped = capSyncQueue(queue, 3);
  assert.deepEqual(
    capped.map((item) => item.id),
    ["e2", "e3", "e4"],
  );
});

test("le plafond ne touche pas une file déjà sous la limite", () => {
  const queue = [event("e1", "CONTACT_MESSAGE")];
  assert.deepEqual(capSyncQueue(queue, 3), queue);
  assert.ok(SYNC_QUEUE_MAX_EVENTS >= 50);
});

test("removeSyncedEvents ne mute pas la file d'entrée", () => {
  const queue = [event("e1", "QUESTION_ANSWERED")];
  removeSyncedEvents(queue, ["e1"]);
  assert.equal(queue.length, 1);
});
