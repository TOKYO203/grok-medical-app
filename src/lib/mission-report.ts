/**
 * Reporting Engine — rapport factuel, sans embellissement.
 *
 * Toutes les valeurs proviennent de l'état persisté : objectif, plan, tâches,
 * commandes réellement demandées, validations, erreurs. `unverified` et
 * `honestSuccess` empêchent de présenter une mission non vérifiée comme réussie.
 */
import type { Mission, MissionStatus, TaskStatus, VerificationOutcome } from "./mission-types.ts";
import { latestCounts, verificationSummary, type VerificationCounts } from "./mission-verification.ts";

export type MissionReport = {
  missionId: string;
  objective: string;
  status: MissionStatus;
  risk: "low" | "medium" | "high";
  createdAt: number;
  updatedAt: number;
  tasks: {
    total: number;
    byStatus: Record<TaskStatus, number>;
    unfinished: string[];
  };
  executedCommands: Array<{
    taskId: string;
    tool: string;
    command: string | null;
    outcome: VerificationOutcome;
    detail: string;
    at: number;
  }>;
  verifications: VerificationCounts;
  /** Dernier résultat par tâche (une correction réussie efface le refus passé). */
  latest: VerificationCounts;
  filesChanged: string[];
  errors: Array<{ taskId: string; message: string }>;
  residualRisks: string[];
  unverified: boolean;
  /** Vrai seulement si la mission est `completed`, avec ≥ 1 validation réussie
   *  et aucune validation en échec/refus. */
  honestSuccess: boolean;
};

export function buildReport(mission: Mission): MissionReport {
  const byStatus: Record<TaskStatus, number> = {
    pending: 0,
    ready: 0,
    running: 0,
    done: 0,
    failed: 0,
    blocked: 0,
    skipped: 0,
  };
  const unfinished: string[] = [];
  const errors: Array<{ taskId: string; message: string }> = [];
  for (const task of mission.plan.tasks) {
    const state = mission.tasks[task.id];
    if (state === undefined) {
      unfinished.push(task.id);
      continue;
    }
    byStatus[state.status] += 1;
    if (state.status !== "done" && state.status !== "skipped") unfinished.push(task.id);
    if (state.lastError !== null) errors.push({ taskId: task.id, message: state.lastError });
  }

  const verifications = verificationSummary(mission.verification);
  const latest = latestCounts(mission.verification);
  const unverified = latest.not_verified > 0 || latest.passed === 0;
  const residualRisks: string[] = [];
  if (latest.not_verified > 0) {
    residualRisks.push(`${latest.not_verified} tâche(s) sans vérification exécutée`);
  }
  if (latest.refused > 0) {
    residualRisks.push(`${latest.refused} opération(s) refusée(s) par le sandbox ou la politique`);
  }
  if (latest.failed > 0) {
    residualRisks.push(`${latest.failed} validation(s) en échec`);
  }
  if (unfinished.length > 0) {
    residualRisks.push(`${unfinished.length} tâche(s) non terminée(s) : ${unfinished.join(", ")}`);
  }
  if (mission.filesChanged.length > 0 && latest.passed === 0) {
    residualRisks.push("des fichiers ont été modifiés sans validation réussie");
  }

  return {
    missionId: mission.id,
    objective: mission.objective,
    status: mission.status,
    risk: mission.plan.risk,
    createdAt: mission.createdAt,
    updatedAt: mission.updatedAt,
    tasks: {
      total: mission.plan.tasks.length,
      byStatus,
      unfinished,
    },
    executedCommands: mission.verification.map((record) => ({
      taskId: record.taskId,
      tool: record.tool,
      command: record.command,
      outcome: record.outcome,
      detail: record.detail,
      at: record.at,
    })),
    verifications,
    latest,
    filesChanged: mission.filesChanged.slice(),
    errors,
    residualRisks,
    unverified,
    honestSuccess:
      mission.status === "completed" &&
      latest.passed > 0 &&
      latest.not_verified === 0 &&
      latest.failed === 0 &&
      latest.refused === 0 &&
      unfinished.length === 0,
  };
}

export function renderReportMarkdown(report: MissionReport): string {
  const lines: string[] = [];
  lines.push(`# Mission ${report.missionId}`);
  lines.push("");
  lines.push(`- Objectif : ${report.objective}`);
  lines.push(`- Statut : ${report.status}`);
  lines.push(`- Risque : ${report.risk}`);
  lines.push(`- Succès vérifié : ${report.honestSuccess ? "oui" : "non"}`);
  lines.push("");
  lines.push("## Tâches");
  for (const [status, count] of Object.entries(report.tasks.byStatus)) {
    lines.push(`- ${status} : ${count}`);
  }
  if (report.tasks.unfinished.length > 0) {
    lines.push(`- Non terminées : ${report.tasks.unfinished.join(", ")}`);
  }
  lines.push("");
  lines.push("## Commandes réellement demandées");
  if (report.executedCommands.length === 0) {
    lines.push("- aucune");
  } else {
    for (const record of report.executedCommands) {
      lines.push(`- ${record.taskId} · ${record.tool}${record.command ? ` ${record.command}` : ""} → ${record.outcome} (${record.detail})`);
    }
  }
  lines.push("");
  lines.push("## Risques résiduels");
  if (report.residualRisks.length === 0) {
    lines.push("- aucun identifié");
  } else {
    for (const risk of report.residualRisks) lines.push(`- ${risk}`);
  }
  return lines.join("\n");
}
