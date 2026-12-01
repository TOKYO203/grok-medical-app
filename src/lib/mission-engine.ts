/**
 * Execution Manager — orchestre le cycle
 * ANALYSE → PLANIFICATION → DÉCOMPOSITION → EXÉCUTION → VALIDATION → CORRECTION → RAPPORT.
 *
 * Le moteur est volontairement un pur orchestrateur : il n'exécute aucune
 * commande lui-même. `invoke` et `verify` sont fournis par l'hôte (adaptateur
 * sandbox/outils). Si l'hôte refuse (sandbox partielle, permission), le moteur
 * enregistre `refused` et s'arrête : il ne contourne jamais la sandbox.
 */
import type {
  Mission,
  MissionRequest,
  MissionTask,
  VerificationOutcome,
} from "./mission-types.ts";
import {
  allTasksSettled,
  readyTasks,
  setMissionStatus,
  setTaskStatus,
} from "./mission-state-machine.ts";
import { planMission } from "./mission-planner.ts";
import { checkPermission, type PermissionPolicy } from "./mission-permissions.ts";
import { retryDecision } from "./mission-retry.ts";
import {
  MISSION_SCHEMA_VERSION,
  type MissionSnapshot,
  type MissionStore,
} from "./mission-persistence.ts";
import {
  appendVerification,
  latestCounts,
  outcomeFromError,
} from "./mission-verification.ts";
import { buildReport, type MissionReport } from "./mission-report.ts";

export class MissionNotFoundError extends Error {
  readonly code = "mission_not_found";

  constructor(missionId: string) {
    super(`mission inconnue: ${missionId}`);
    this.name = "MissionNotFoundError";
  }
}

export class MissionLockedError extends Error {
  readonly code = "mission_locked";

  constructor(missionId: string) {
    super(`mission déjà en cours d'exécution: ${missionId}`);
    this.name = "MissionLockedError";
  }
}

export class MissionStoreError extends Error {
  readonly code = "mission_store";

  constructor(reason: string) {
    super(`écriture refusée par le store: ${reason}`);
    this.name = "MissionStoreError";
  }
}

export type ExecutionOutcome = {
  status: "success" | "failed" | "refused";
  detail?: string;
  filesChanged?: string[];
};

export type Invocation = {
  missionId: string;
  task: MissionTask;
  attempt: number;
  tool: string;
  command: string | null;
};

export type VerificationResult = {
  outcome: VerificationOutcome;
  tool: string;
  command?: string | null;
  detail?: string;
};

export type ToolInvoker = (invocation: Invocation, signal: AbortSignal) => Promise<ExecutionOutcome>;
export type TaskVerifier = (invocation: Omit<Invocation, "tool" | "command">) => Promise<VerificationResult>;

export type EngineOptions = {
  store: MissionStore;
  invoke: ToolInvoker;
  /** Vérificateur des tâches autres que `verify`. Défaut : `not_verified`. */
  verify?: TaskVerifier;
  /** Choix de l'outil par tâche — décision de l'hôte, jamais du moteur. */
  toolForTask: (task: MissionTask) => { tool: string; command: string | null };
  policy: PermissionPolicy;
  maxAttempts?: number;
  ownerId?: string;
  leaseTtlMs?: number;
  now?: () => number;
  idFactory?: () => string;
};

const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_LEASE_TTL_MS = 5 * 60_000;

export class MissionEngine {
  private readonly store: MissionStore;
  private readonly invokeTool: ToolInvoker;
  private readonly verifyTask: TaskVerifier;
  private readonly toolForTask: (task: MissionTask) => { tool: string; command: string | null };
  private readonly policy: PermissionPolicy;
  private readonly maxAttempts: number;
  private readonly ownerId: string;
  private readonly leaseTtlMs: number;
  private readonly now: () => number;
  private readonly idFactory: (() => string) | null;

  constructor(options: EngineOptions) {
    this.store = options.store;
    this.invokeTool = options.invoke;
    this.verifyTask =
      options.verify ??
      (async () => ({ outcome: "not_verified", tool: "aucun", detail: "aucun vérificateur fourni" }));
    this.toolForTask = options.toolForTask;
    this.policy = options.policy;
    this.maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
    this.ownerId = options.ownerId ?? "mission-engine";
    this.leaseTtlMs = Math.max(1_000, options.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS);
    this.now = options.now ?? Date.now;
    this.idFactory = options.idFactory ?? null;
  }

  /** Crée et persiste une mission planifiée (pending → analyzing → planned). */
  async create(request: MissionRequest): Promise<Mission> {
    const at = this.now();
    const plan = planMission(request, {
      now: this.now,
      idFactory: this.idFactory ?? undefined,
    });
    const tasks: Mission["tasks"] = {};
    for (const task of plan.tasks) {
      tasks[task.id] = {
        status: "pending",
        attempts: 0,
        lastError: null,
        startedAt: null,
        finishedAt: null,
      };
    }
    const mission: Mission = {
      id: plan.missionId,
      objective: plan.objective,
      constraints: plan.constraints,
      plan,
      status: "pending",
      tasks,
      verification: [],
      filesChanged: [],
      events: [],
      version: 0,
      lease: null,
      cancelReason: null,
      createdAt: at,
      updatedAt: at,
    };
    setMissionStatus(mission, "analyzing", at, "objectif reçu");
    setMissionStatus(mission, "planned", at, `${plan.tasks.length} tâches`);
    await this.persist(mission);
    return mission;
  }

  async get(missionId: string): Promise<Mission> {
    return this.load(missionId);
  }

  /** Rapport factuel à partir de l'état persisté. */
  async report(missionId: string): Promise<MissionReport> {
    return buildReport(await this.load(missionId));
  }

  /** Démarre une mission planifiée. */
  async start(missionId: string, signal?: AbortSignal): Promise<Mission> {
    return this.run(missionId, false, signal);
  }

  /**
   * Reprend une mission interrompue : les tâches `done` ne sont pas rejouées,
   * les tâches bloquées sont réouvertes, les validations déjà enregistrées
   * restent en place.
   */
  async resume(missionId: string, signal?: AbortSignal): Promise<Mission> {
    return this.run(missionId, true, signal);
  }

  async cancel(missionId: string, reason: string): Promise<Mission> {
    const mission = await this.load(missionId);
    if (mission.status === "completed" || mission.status === "cancelled") return mission;
    const at = this.now();
    setMissionStatus(mission, "cancelled", at, reason);
    mission.cancelReason = reason;
    mission.lease = null;
    await this.persist(mission);
    return mission;
  }

  private async load(missionId: string): Promise<Mission> {
    const snapshot = await this.store.load(missionId);
    if (snapshot === null) throw new MissionNotFoundError(missionId);
    return snapshot.mission;
  }

  private async persist(mission: Mission): Promise<void> {
    const expected = mission.version;
    mission.version = expected + 1;
    const snapshot: MissionSnapshot = { schemaVersion: MISSION_SCHEMA_VERSION, mission };
    const result = await this.store.save(snapshot, expected);
    if (!result.ok) throw new MissionStoreError(result.reason);
  }

  private async acquireLease(mission: Mission): Promise<void> {
    const at = this.now();
    if (mission.lease !== null && mission.lease.ownerId !== this.ownerId && mission.lease.expiresAt > at) {
      throw new MissionLockedError(mission.id);
    }
    mission.lease = { ownerId: this.ownerId, expiresAt: at + this.leaseTtlMs };
    mission.events.push({ at, type: "lease", detail: `acquis par ${this.ownerId}` });
    await this.persist(mission);
  }

  private async releaseLease(mission: Mission): Promise<void> {
    if (mission.lease === null) return;
    mission.lease = null;
    mission.events.push({ at: this.now(), type: "lease", detail: "libéré" });
    await this.persist(mission);
  }

  /**
   * Renouvelle le bail avant expiration. Sans cela, une mission plus longue que
   * `leaseTtlMs` pourrait être reprise par un second worker alors qu'elle tourne
   * encore (double exécution).
   */
  private async renewLease(mission: Mission): Promise<void> {
    const lease = mission.lease;
    if (lease === null || lease.ownerId !== this.ownerId) return;
    const at = this.now();
    if (lease.expiresAt - at > this.leaseTtlMs / 2) return;
    lease.expiresAt = at + this.leaseTtlMs;
    mission.events.push({ at, type: "lease", detail: "renouvelé" });
    await this.persist(mission);
  }

  private async run(missionId: string, resume: boolean, signal?: AbortSignal): Promise<Mission> {
    const mission = await this.load(missionId);
    if (mission.status === "completed") return mission;
    if (mission.status === "pending" || mission.status === "analyzing") {
      throw new Error(`mission non planifiée (${mission.status}) — plan requise`);
    }
    if (!resume && mission.status !== "planned") {
      if (mission.status === "running" || mission.status === "blocked" || mission.status === "failed" || mission.status === "cancelled") {
        throw new Error(`mission déjà démarrée (${mission.status}) — utilise resume()`);
      }
      throw new Error(`mission non démarrable (${mission.status})`);
    }
    await this.acquireLease(mission);
    const at = this.now();
    if (resume) {
      // Reprise : seules les tâches non validées sont réouvertes. Une tâche
      // `running` est nécessairement orpheline (le processus précédent est mort).
      for (const [id, state] of Object.entries(mission.tasks)) {
        if (state.status === "blocked" || state.status === "running" || state.status === "failed") {
          setTaskStatus(mission, id, "ready", at);
        }
      }
    }
    if (mission.status !== "running") {
      setMissionStatus(mission, "running", at, resume ? "reprise" : "démarrage");
    }
    await this.persist(mission);

    try {
      return await this.loop(mission, signal);
    } finally {
      try {
        await this.releaseLease(mission);
      } catch {
        /* le store a peut-être déjà été fermé — la mission reste persistée */
      }
    }
  }

  private async loop(mission: Mission, signal?: AbortSignal): Promise<Mission> {
    for (;;) {
      const at = this.now();
      if (signal?.aborted === true) {
        return this.interrupt(mission, "mission interrompue");
      }
      await this.renewLease(mission);

      const nextId = this.nextTaskId(mission);
      if (nextId === null) {
        return this.finish(mission);
      }
      const task = mission.plan.tasks.find((candidate) => candidate.id === nextId);
      if (task === undefined) throw new Error(`task_not_found: ${nextId}`);
      const state = mission.tasks[nextId];
      if (state === undefined) throw new Error(`task_state_missing: ${nextId}`);

      // La documentation est produite par le moteur lui-même (rapport), sans outil.
      if (task.kind === "document") {
        setTaskStatus(mission, nextId, "skipped", at);
        mission.events.push({ at, type: "task", detail: `${nextId}: rapport déterministe (aucun outil)` });
        await this.persist(mission);
        continue;
      }

      if (state.status === "pending" || state.status === "failed") {
        setTaskStatus(mission, nextId, "ready", at);
      }

      const mapping = this.toolForTask(task);
      const permission = checkPermission(
        { task, tool: mapping.tool, command: mapping.command },
        this.policy,
      );
      if (!permission.allowed) {
        appendVerification(mission.verification, {
          taskId: nextId,
          tool: mapping.tool,
          command: mapping.command,
          outcome: "refused",
          detail: permission.reason,
          at,
        });
        setTaskStatus(mission, nextId, "blocked", at);
        setMissionStatus(mission, "blocked", at, permission.reason);
        await this.persist(mission);
        return mission;
      }

      state.attempts += 1;
      state.startedAt = at;
      state.lastError = null;
      setTaskStatus(mission, nextId, "running", at);
      await this.persist(mission);

      const invocation: Invocation = {
        missionId: mission.id,
        task,
        attempt: state.attempts,
        tool: mapping.tool,
        command: mapping.command,
      };
      let outcome: ExecutionOutcome;
      try {
        outcome = await this.invokeTool(invocation, signal ?? new AbortController().signal);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Un refus levé par l'adaptateur (sandbox, permission, sous-processus
        // absent) n'est pas un échec métier : il doit rester `refused`, donc
        // jamais rejoué par le Retry Manager.
        outcome = /^(DEV_SANDBOX_|DEV_SUBPROCESS_|DEV_PERMISSION)/.test(message)
          ? { status: "refused", detail: message }
          : { status: "failed", detail: message };
      }

      // `aborted` est un getter : il peut passer à true pendant l'await, ce que
      // l'affinage de type du contrôle précédent ne peut pas représenter.
      const aborted: boolean = signal?.aborted ?? false;
      if (aborted) {
        return this.interrupt(mission, "mission interrompue pendant une exécution");
      }

      // L'adaptateur est du JS : on valide le contrat à l'exécution. Un statut
      // hors contrat ne doit jamais être interprété comme un succès.
      const outcomeStatus: string = outcome.status;
      if (outcomeStatus !== "success" && outcomeStatus !== "failed" && outcomeStatus !== "refused") {
        outcome = { status: "failed", detail: `invalid_outcome: ${String(outcomeStatus)}` };
      }

      const now = this.now();
      if (outcome.filesChanged !== undefined) {
        for (const file of outcome.filesChanged) {
          if (!mission.filesChanged.includes(file)) mission.filesChanged.push(file);
        }
      }

      if (outcome.status === "refused") {
        appendVerification(mission.verification, {
          taskId: nextId,
          tool: mapping.tool,
          command: mapping.command,
          outcome: "refused",
          detail: outcome.detail ?? "refus de l'hôte",
          at: now,
        });
        state.lastError = outcome.detail ?? "refus";
        setTaskStatus(mission, nextId, "blocked", now);
        setMissionStatus(mission, "blocked", now, outcome.detail ?? "refus de l'hôte");
        await this.persist(mission);
        return mission;
      }

      if (outcome.status === "failed") {
        const detail = outcome.detail ?? "échec sans détail";
        state.lastError = detail;
        setTaskStatus(mission, nextId, "failed", now);
        const decision = retryDecision({
          outcome: "failed",
          attempts: state.attempts,
          maxAttempts: this.maxAttempts,
          error: detail,
        });
        if (!decision.retry) {
          setMissionStatus(mission, decision.requiresHuman ? "blocked" : "failed", now, decision.reason);
          await this.persist(mission);
          return mission;
        }
        mission.events.push({ at: now, type: "error", detail: `${nextId}: ${decision.reason}` });
        await this.persist(mission);
        continue;
      }

      if (task.kind === "verify") {
        appendVerification(mission.verification, {
          taskId: nextId,
          tool: mapping.tool,
          command: mapping.command,
          outcome: "passed",
          detail: outcome.detail ?? "exécution réussie",
          at: now,
        });
        state.finishedAt = now;
        setTaskStatus(mission, nextId, "done", now);
        await this.persist(mission);
        continue;
      }

      let verification: VerificationResult;
      try {
        verification = await this.verifyTask({
          missionId: mission.id,
          task,
          attempt: state.attempts,
        });
      } catch (error) {
        verification = {
          outcome: outcomeFromError(error),
          tool: mapping.tool,
          command: mapping.command,
          detail: error instanceof Error ? error.message : String(error),
        };
      }

      const rawOutcome: string = verification.outcome;
      if (
        rawOutcome !== "passed" &&
        rawOutcome !== "failed" &&
        rawOutcome !== "refused" &&
        rawOutcome !== "not_verified"
      ) {
        verification = {
          outcome: "failed",
          tool: verification.tool,
          command: verification.command ?? null,
          detail: `invalid verification result: ${String(rawOutcome)}`,
        };
      }

      const verifiedAt = this.now();
      appendVerification(mission.verification, {
        taskId: nextId,
        tool: verification.tool,
        command: verification.command ?? null,
        outcome: verification.outcome,
        detail: verification.detail ?? "",
        at: verifiedAt,
      });

      if (verification.outcome === "passed") {
        state.finishedAt = verifiedAt;
        setTaskStatus(mission, nextId, "done", verifiedAt);
        await this.persist(mission);
        continue;
      }

      if (verification.outcome === "not_verified") {
        // Le travail est enregistré, mais l'absence de preuve est conservée.
        state.finishedAt = verifiedAt;
        setTaskStatus(mission, nextId, "done", verifiedAt);
        mission.events.push({ at: verifiedAt, type: "verification", detail: `${nextId}: not_verified` });
        await this.persist(mission);
        continue;
      }

      state.lastError = verification.detail ?? verification.outcome;
      setTaskStatus(mission, nextId, "failed", verifiedAt);
      const decision = retryDecision({
        outcome: "failed",
        attempts: state.attempts,
        maxAttempts: this.maxAttempts,
        error: `echec de verification: ${state.lastError}`,
      });
      if (!decision.retry) {
        setMissionStatus(mission, decision.requiresHuman ? "blocked" : "failed", verifiedAt, decision.reason);
        await this.persist(mission);
        return mission;
      }
      mission.events.push({ at: verifiedAt, type: "error", detail: `${nextId}: ${decision.reason}` });
      await this.persist(mission);
    }
  }

  private nextTaskId(mission: Mission): string | null {
    const ready = readyTasks(mission);
    return ready.length > 0 ? ready[0] : null;
  }

  private async finish(mission: Mission): Promise<Mission> {
    if (!allTasksSettled(mission)) {
      const at = this.now();
      setMissionStatus(mission, "blocked", at, "tâches non résolues");
      await this.persist(mission);
      return mission;
    }
    const at = this.now();
    setMissionStatus(mission, "validating", at, "contrôle final");
    // Le dernier résultat par tâche fait foi : un refus corrigé puis réussi ne
    // bloque pas la clôture. Le détail historique reste dans le rapport.
    const summary = latestCounts(mission.verification);
    if (summary.refused > 0 || summary.failed > 0 || summary.passed === 0) {
      setMissionStatus(
        mission,
        "blocked",
        at,
        summary.passed === 0 ? "aucune vérification réussie" : "vérifications en échec ou refusées",
      );
      await this.persist(mission);
      return mission;
    }
    setMissionStatus(mission, "completed", at, "tâches terminées et vérifiées");
    await this.persist(mission);
    return mission;
  }

  private async interrupt(mission: Mission, reason: string): Promise<Mission> {
    const at = this.now();
    if (mission.status === "running") setMissionStatus(mission, "cancelled", at, reason);
    mission.cancelReason = reason;
    mission.lease = null;
    await this.persist(mission);
    return mission;
  }
}
