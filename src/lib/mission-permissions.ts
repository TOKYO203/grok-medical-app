/**
 * Contrôle de permission avant chaque opération.
 *
 * Défense en profondeur : trois refus indépendants.
 * 1. Outils interdits par contrat (shell, terminaux, paiement, etc.) — jamais,
 *    même si la politique les listait par erreur.
 * 2. Outil absent de la politique OU de la tâche → refus.
 * 3. Commande absente de la politique → refus (aucune commande arbitraire).
 *
 * Le moteur ne contourne jamais le sandbox : s'il est partiel, l'adaptateur
 * `invoke` doit refuser et le moteur enregistre `refused`.
 */
import type { MissionTask } from "./mission-types.ts";

export type PermissionPolicy = {
  allowedTools: string[];
  allowedCommands: string[];
};

export type PermissionRequest = {
  task: MissionTask;
  tool: string;
  command?: string | null;
};

export type PermissionDecision =
  | { allowed: true }
  | { allowed: false; reason: string };

/** Outils interdits sans exception, quel que soit l'écrivain de politique. */
export const FORBIDDEN_TOOLS: readonly string[] = [
  "bash",
  "sh",
  "pwsh",
  "powershell",
  "terminal",
  "shell",
  "plugin_manager",
  "workflow",
  "schedule",
  "subagent",
];

/**
 * Politique de référence du preset `medical-dev` : lecture, écriture `src/` et
 * `tests/`, plus le runner fixe de typecheck. Toute autre commande est refusée.
 */
export const DEV_POLICY: PermissionPolicy = {
  allowedTools: ["read", "grep", "glob", "edit", "write", "medical_dev_run"],
  allowedCommands: ["typecheck"],
};

export function checkPermission(request: PermissionRequest, policy: PermissionPolicy): PermissionDecision {
  const tool = request.tool.trim();
  if (tool === "") return { allowed: false, reason: "outil vide" };
  if (FORBIDDEN_TOOLS.includes(tool)) {
    return { allowed: false, reason: `outil interdit par contrat: ${tool}` };
  }
  if (!policy.allowedTools.includes(tool)) {
    return { allowed: false, reason: `outil absent de la politique: ${tool}` };
  }
  if (!request.task.allowedTools.includes(tool)) {
    return { allowed: false, reason: `outil non autorisé pour la tâche ${request.task.id}: ${tool}` };
  }
  const command = request.command ?? null;
  if (command !== null && command !== "") {
    if (!policy.allowedCommands.includes(command)) {
      return { allowed: false, reason: `commande absente de la politique: ${command}` };
    }
  }
  return { allowed: true };
}
