/**
 * Mission orchestration tools exposed to the Hub.
 *
 * Ten bounded tools, all confined to `<workspace>/.dsh-medical-audit/missions`:
 * create / list / get / update / transition a mission, create / update a task,
 * record a delegation, resume a mission, and generate its report. No tool takes
 * a filesystem path: identifiers are validated by the store, and every tool only
 * touches the mission directory.
 */

import { MissionStore, missionStoreFor, MISSION_STATUSES, TASK_STATUSES, PRIORITIES, KNOWN_TARGETS, DELEGATION_VERDICTS } from './missions.mjs';

const MISSION_KIND = { card: 'generic', kind: 'other' };

function bounded(value) {
  const text = JSON.stringify(value, null, 2);
  return text.length > 24000 ? JSON.parse(text.slice(0, 24000)) : value;
}

export function registerMissionTools({ ctx, config, ensureRoot, register, parameters, REPORT_OUTPUT, recordAudit }) {
  const storeFor = async exec => {
    const root = await ensureRoot(ctx, config, exec);
    return { root, store: missionStoreFor({ root, config }) };
  };

  const actorOf = exec => (exec && exec.agent && exec.agent.id ? exec.agent.id : null);

  async function audit(root, exec, payload) {
    return recordAudit(root, config, { ...payload, actor: actorOf(exec) });
  }

  register(ctx, {
    name: 'medical_mission_create',
    description: 'Create a persistent medical mission: title, objective, acceptance criteria, priority, owner, optional human-validation requirement. The mission is stored as one JSON document under .dsh-medical-audit/missions and survives restarts and new sessions. Hub only; no filesystem path is accepted.',
    parameters: parameters({
      id: { type: 'string', description: 'Optional mission id (kebab-case, 3-64 chars). Generated when omitted.' },
      title: { type: 'string', description: 'Short mission title.' },
      objective: { type: 'string', description: 'What must be achieved.' },
      description: { type: 'string', description: 'Optional context.' },
      acceptance: { type: 'array', items: { type: 'string' }, description: 'Acceptance criteria.' },
      priority: { type: 'string', enum: [...PRIORITIES], description: 'Priority. Defaults to normal.' },
      owner: { type: 'string', description: 'Responsible agent. Defaults to medical-hub.' },
      requiresHumanValidation: { type: 'boolean', description: 'True when a human clinician must validate before completion.' },
    }, ['title', 'objective']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: false,
    presentCall: args => ({ ...MISSION_KIND, title: 'Create mission', rawInput: args }),
    async execute(args, exec) {
      const { root, store } = await storeFor(exec);
      const mission = store.create(args);
      const value = bounded({ mission, audit: await audit(root, exec, { tool: 'medical_mission_create', mission: mission.id }) });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_mission_list',
    description: 'List persisted missions with status counts and warnings. Use dashboard=true for active/blocked/review counts and the latest delegations and activities. Read-only.',
    parameters: parameters({
      status: { type: 'string', enum: [...MISSION_STATUSES], description: 'Filter by mission status.' },
      dashboard: { type: 'boolean', description: 'Include the compact dashboard (counts, last delegations, last activities).' },
    }),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: true,
    presentCall: args => ({ ...MISSION_KIND, title: 'List missions', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const { store } = await storeFor(exec);
      const listing = store.list({ status: args.status });
      const value = { missions: listing.missions, counts: listing.counts, warnings: listing.warnings };
      if (args.dashboard === true) value.dashboard = store.dashboard();
      return bounded(value);
    },
  });

  register(ctx, {
    name: 'medical_mission_get',
    description: 'Read one mission. history=false returns the last ten events only; history=true returns up to the bounded full event log.',
    parameters: parameters({
      id: { type: 'string', description: 'Mission id.' },
      history: { type: 'boolean', description: 'Include the bounded full event history.' },
    }, ['id']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: true,
    presentCall: args => ({ ...MISSION_KIND, title: 'Get mission', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const { store } = await storeFor(exec);
      return bounded(store.get(args.id, { history: args.history === true }));
    },
  });

  register(ctx, {
    name: 'medical_mission_update',
    description: 'Update a mission\'s metadata (title, description, objective, priority, owner, acceptance, requiresHumanValidation). Status changes go through medical_mission_transition. Cannot approve clinical validation.',
    parameters: parameters({
      id: { type: 'string', description: 'Mission id.' },
      title: { type: 'string' },
      description: { type: 'string' },
      objective: { type: 'string' },
      priority: { type: 'string', enum: [...PRIORITIES] },
      owner: { type: 'string' },
      acceptance: { type: 'array', items: { type: 'string' } },
      requiresHumanValidation: { type: 'boolean' },
    }, ['id']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: false,
    presentCall: args => ({ ...MISSION_KIND, title: 'Update mission', rawInput: args }),
    async execute(args, exec) {
      const { root, store } = await storeFor(exec);
      const mission = store.updateMeta(args.id, args);
      return bounded({ mission, audit: await audit(root, exec, { tool: 'medical_mission_update', mission: mission.id }) });
    },
  });

  register(ctx, {
    name: 'medical_mission_transition',
    description: 'Move a mission through its controlled lifecycle (draft→planned→in_progress→blocked|review→completed, cancelled). A blocked mission or a mission requiring human validation cannot be completed without override=true and a written note; the derogation is logged.',
    parameters: parameters({
      id: { type: 'string', description: 'Mission id.' },
      status: { type: 'string', enum: [...MISSION_STATUSES], description: 'Target status.' },
      note: { type: 'string', description: 'Optional note; required with override.' },
      override: { type: 'boolean', description: 'Explicit documented derogation. Never use silently.' },
    }, ['id', 'status']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: false,
    presentCall: args => ({ ...MISSION_KIND, title: 'Transition mission', rawInput: args }),
    async execute(args, exec) {
      const { root, store } = await storeFor(exec);
      const mission = store.transition(args.id, args.status, { note: args.note, override: args.override === true });
      return bounded({ mission, audit: await audit(root, exec, { tool: 'medical_mission_transition', mission: mission.id, status: mission.status }) });
    },
  });

  register(ctx, {
    name: 'medical_task_create',
    description: 'Add a task to a mission (assignee, priority, dependencies, acceptance criteria). Dependencies must reference existing tasks; a task cannot start until they are done.',
    parameters: parameters({
      mission: { type: 'string', description: 'Mission id.' },
      title: { type: 'string', description: 'Task title.' },
      description: { type: 'string' },
      assignee: { type: 'string', description: 'Responsible agent. Defaults to the mission owner.' },
      priority: { type: 'string', enum: [...PRIORITIES] },
      dependsOn: { type: 'array', items: { type: 'string' }, description: 'Task ids that must be done first.' },
      acceptance: { type: 'array', items: { type: 'string' } },
    }, ['mission', 'title']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: false,
    presentCall: args => ({ ...MISSION_KIND, title: 'Create task', rawInput: args }),
    async execute(args, exec) {
      const { root, store } = await storeFor(exec);
      const created = store.addTask(args.mission, args);
      return bounded({ mission: created.mission, task: created.task, audit: await audit(root, exec, { tool: 'medical_task_create', mission: args.mission, task: created.task.id }) });
    },
  });

  register(ctx, {
    name: 'medical_task_update',
    description: 'Update a task: status (controlled), result, evidence, assignee, priority, dependencies. Done requires a result, and evidence when acceptance criteria exist. Dependencies must be done before starting.',
    parameters: parameters({
      mission: { type: 'string', description: 'Mission id.' },
      task: { type: 'string', description: 'Task id.' },
      status: { type: 'string', enum: [...TASK_STATUSES] },
      description: { type: 'string' },
      assignee: { type: 'string' },
      priority: { type: 'string', enum: [...PRIORITIES] },
      acceptance: { type: 'array', items: { type: 'string' } },
      result: { type: 'string' },
      evidence: { type: 'array', items: { type: 'string' } },
      dependsOn: { type: 'array', items: { type: 'string' } },
    }, ['mission', 'task']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: false,
    presentCall: args => ({ ...MISSION_KIND, title: 'Update task', rawInput: args }),
    async execute(args, exec) {
      const { root, store } = await storeFor(exec);
      const mission = store.updateTask(args.mission, args.task, args);
      return bounded({ mission, audit: await audit(root, exec, { tool: 'medical_task_update', mission: args.mission, task: args.task }) });
    },
  });

  register(ctx, {
    name: 'medical_mission_delegate',
    description: 'Record and track one delegation. Without childId the delegation is planned (max 3 active per mission). With childId + verdict it is completed and must summarize the result actually received. Use delegationId to close an existing planned delegation instead of appending a duplicate. content, qa, dev, pm, git and release are routable (pm/git/release are read-only targets); business is recorded as advice, never as an executed delegation.',
    parameters: parameters({
      mission: { type: 'string', description: 'Mission id.' },
      task: { type: 'string', description: 'Optional task id this delegation serves.' },
      target: { type: 'string', enum: [...KNOWN_TARGETS], description: 'Target agent. content/qa/dev/pm/git/release are routable; business is advisory only.' },
      objective: { type: 'string', description: 'Objective sent to the agent.' },
      acceptance: { type: 'string', description: 'Acceptance criteria sent with the objective.' },
      delegationId: { type: 'string', description: 'Existing planned delegation id to complete (preferred over appending a duplicate).' },
      childId: { type: 'string', description: 'Child session id returned by medical_delegate, when completed.' },
      verdict: { type: 'string', enum: [...DELEGATION_VERDICTS], description: 'Verdict of the received result.' },
      summary: { type: 'string', description: 'What the agent actually reported.' },
      evidence: { type: 'array', items: { type: 'string' }, description: 'Citations: files, tests, exit codes.' },
    }, ['mission', 'target', 'objective']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: false,
    presentCall: args => ({ ...MISSION_KIND, title: 'Record delegation', rawInput: args }),
    async execute(args, exec) {
      const { root, store } = await storeFor(exec);
      const recorded = store.recordDelegation(args.mission, args);
      return bounded({
        mission: recorded.mission,
        delegation: recorded.delegation,
        audit: await audit(root, exec, { tool: 'medical_mission_delegate', mission: args.mission, target: args.target, status: recorded.delegation.status }),
      });
    },
  });

  register(ctx, {
    name: 'medical_mission_resume',
    description: 'Resume a persisted mission: compact state, active tasks, blockers, last events and next actions. Use this at the start of a new Hub session instead of reloading the whole history.',
    parameters: parameters({ id: { type: 'string', description: 'Mission id.' } }, ['id']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: true,
    presentCall: args => ({ ...MISSION_KIND, title: 'Resume mission', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const { store } = await storeFor(exec);
      return bounded(store.resume(args.id));
    },
  });

  register(ctx, {
    name: 'medical_mission_report',
    description: 'Generate the consolidated mission report from the persisted state: identity, objective, plan and tasks, delegations, distinct states (technical done / QA passed / human validation / publication), blockers, verdict. Writes <id>.report.md inside the mission directory only.',
    parameters: parameters({
      id: { type: 'string', description: 'Mission id.' },
      verdict: { type: 'string', enum: [...DELEGATION_VERDICTS], description: 'Optional verdict override; the computed verdict is always reported too.' },
    }, ['id']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: false,
    presentCall: args => ({ ...MISSION_KIND, title: 'Mission report', rawInput: args }),
    async execute(args, exec) {
      const { root, store } = await storeFor(exec);
      const value = store.report(args.id, { verdict: args.verdict });
      value.audit = await audit(root, exec, { tool: 'medical_mission_report', mission: args.id, verdict: value.verdict });
      return bounded(value);
    },
  });
}
