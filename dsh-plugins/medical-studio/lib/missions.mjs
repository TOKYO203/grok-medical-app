/**
 * Persistent mission store for the Medical Hub.
 *
 * One JSON document per mission under `<workspace>/.dsh-medical-audit/missions`.
 * The store is deliberately small and dependency-free: schema validation is
 * hand-written, writes are atomic (tmp + fsync + rename), and every state
 * change is appended to the mission's own event log.
 *
 * Rules enforced here (not in prompts):
 * - controlled status transitions;
 * - a task cannot start while its dependencies are open, and cannot close
 *   without a result (plus evidence when acceptance criteria exist);
 * - a blocked mission cannot be completed without an explicit, logged override;
 * - a mission flagged for human validation cannot be completed by an agent
 *   without a documented derogation: clinical validation stays human;
 * - identifiers are validated, and no caller-supplied path is ever accepted.
 */

import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const MISSION_SCHEMA_VERSION = 1;
export const MISSION_STATUSES = Object.freeze([
  'draft', 'planned', 'in_progress', 'blocked', 'review', 'completed', 'cancelled',
]);
export const TASK_STATUSES = Object.freeze([
  'pending', 'assigned', 'in_progress', 'blocked', 'review', 'done', 'cancelled',
]);
export const MISSION_TRANSITIONS = Object.freeze({
  draft: ['planned', 'cancelled'],
  planned: ['in_progress', 'cancelled'],
  in_progress: ['blocked', 'review', 'cancelled'],
  blocked: ['in_progress', 'completed', 'cancelled'],
  review: ['completed', 'in_progress', 'cancelled'],
  completed: [],
  cancelled: [],
});
export const TASK_TRANSITIONS = Object.freeze({
  pending: ['assigned', 'cancelled'],
  assigned: ['in_progress', 'blocked', 'cancelled'],
  in_progress: ['blocked', 'review', 'done', 'cancelled'],
  blocked: ['in_progress', 'cancelled'],
  review: ['done', 'in_progress', 'cancelled'],
  done: [],
  cancelled: [],
});
export const PRIORITIES = Object.freeze(['low', 'normal', 'high', 'critical']);
export const DELEGABLE_TARGETS = Object.freeze(['content', 'qa', 'dev', 'pm', 'git', 'release']);
export const KNOWN_TARGETS = Object.freeze(['content', 'qa', 'dev', 'pm', 'business', 'git', 'release']);
export const DELEGATION_VERDICTS = Object.freeze(['PASS', 'PARTIAL', 'FAIL', 'BLOCKED']);
export const MAX_ACTIVE_DELEGATIONS = 3;
const MAX_EVENTS = 500;
const MAX_TEXT = 2000;
const MAX_LIST = 50;

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/;

export class MissionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MissionError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new MissionError(code, message);
}

export function isValidId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

export function assertId(value, label = 'id') {
  if (!isValidId(value)) fail('MISSION_ID_INVALID', label + ' must match ' + ID_PATTERN.source);
  return value;
}

function nowIso(now) {
  return now().toISOString();
}

function text(value, label, { required = true, max = MAX_TEXT } = {}) {
  if (value === undefined || value === null) {
    if (required) fail('MISSION_FIELD_REQUIRED', label + ' is required');
    return undefined;
  }
  if (typeof value !== 'string') fail('MISSION_FIELD_INVALID', label + ' must be a string');
  const trimmed = value.trim();
  if (required && trimmed.length < 3) fail('MISSION_FIELD_REQUIRED', label + ' is required (at least 3 characters)');
  if (trimmed.length > max) fail('MISSION_FIELD_TOO_LONG', label + ' exceeds ' + max + ' characters');
  return trimmed;
}

function stringList(value, label, { max = MAX_LIST } = {}) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail('MISSION_FIELD_INVALID', label + ' must be an array of strings');
  if (value.length > max) fail('MISSION_FIELD_TOO_MANY', label + ' has more than ' + max + ' entries');
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '') {
      fail('MISSION_FIELD_INVALID', label + ' must contain non-empty strings');
    }
    if (item.length > 500) fail('MISSION_FIELD_TOO_LONG', label + ' entry exceeds 500 characters');
    out.push(item.trim());
  }
  return [...new Set(out)];
}

function priority(value, fallback = 'normal') {
  if (value === undefined) return fallback;
  if (!PRIORITIES.includes(value)) {
    fail('MISSION_PRIORITY_INVALID', 'priority must be one of ' + PRIORITIES.join(', '));
  }
  return value;
}

function status(value, allowed, label) {
  if (!allowed.includes(value)) fail('MISSION_STATUS_INVALID', label + ' must be one of ' + allowed.join(', '));
  return value;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function writeAtomic(file, contents) {
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, contents, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

function baseMission(id, input, at) {
  return {
    schemaVersion: MISSION_SCHEMA_VERSION,
    id,
    title: input.title,
    description: input.description || '',
    objective: input.objective,
    acceptance: input.acceptance || [],
    priority: input.priority || 'normal',
    owner: input.owner || 'medical-hub',
    status: 'draft',
    requiresHumanValidation: input.requiresHumanValidation === true,
    humanValidation: {
      required: input.requiresHumanValidation === true,
      status: input.requiresHumanValidation === true ? 'pending' : 'not-required',
      reviewer: null,
      decidedAt: null,
      note: '',
    },
    tasks: [],
    delegations: [],
    events: [],
    createdAt: at,
    updatedAt: at,
    revision: 0,
  };
}

function event(mission, type, at, detail = {}) {
  mission.events.push({ at, type, detail });
  if (mission.events.length > MAX_EVENTS) mission.events = mission.events.slice(-MAX_EVENTS);
}

function validateDocument(mission) {
  if (mission === null || typeof mission !== 'object' || Array.isArray(mission)) {
    fail('MISSION_CORRUPT', 'mission document is not an object');
  }
  if (!isValidId(mission.id)) fail('MISSION_CORRUPT', 'mission id is invalid');
  if (!MISSION_STATUSES.includes(mission.status)) fail('MISSION_CORRUPT', 'mission status is invalid');
  if (!Array.isArray(mission.tasks)) fail('MISSION_CORRUPT', 'mission tasks must be an array');
  if (!Array.isArray(mission.delegations)) fail('MISSION_CORRUPT', 'mission delegations must be an array');
  if (!Array.isArray(mission.events)) fail('MISSION_CORRUPT', 'mission events must be an array');
  for (const task of mission.tasks) {
    if (!isValidId(task.id)) fail('MISSION_CORRUPT', 'task id is invalid');
    if (!TASK_STATUSES.includes(task.status)) fail('MISSION_CORRUPT', 'task status is invalid');
  }
  return mission;
}

/** Migrate an older schema in memory; the caller persists and backs up. */
function migrate(mission, at) {
  if (mission.schemaVersion === MISSION_SCHEMA_VERSION) return { mission, migrated: false };
  if (mission.schemaVersion === 0) {
    const next = {
      schemaVersion: MISSION_SCHEMA_VERSION,
      description: '',
      acceptance: [],
      priority: 'normal',
      owner: 'medical-hub',
      requiresHumanValidation: false,
      humanValidation: { required: false, status: 'pending', reviewer: null, decidedAt: null, note: '' },
      tasks: [],
      delegations: [],
      events: [],
      createdAt: mission.createdAt || at,
      updatedAt: at,
      revision: Number.isSafeInteger(mission.revision) ? mission.revision + 1 : 1,
      ...mission,
    };
    next.schemaVersion = MISSION_SCHEMA_VERSION;
    return { mission: next, migrated: true };
  }
  fail('MISSION_SCHEMA_UNSUPPORTED', 'unsupported mission schema version ' + mission.schemaVersion);
}

function summaryOf(mission) {
  const tasks = mission.tasks || [];
  const counts = { total: tasks.length, done: 0, open: 0, blocked: 0 };
  for (const task of tasks) {
    if (task.status === 'done') counts.done++;
    else if (task.status === 'cancelled') continue;
    else {
      counts.open++;
      if (task.status === 'blocked') counts.blocked++;
    }
  }
  return {
    id: mission.id,
    title: mission.title,
    status: mission.status,
    priority: mission.priority,
    owner: mission.owner,
    tasks: counts,
    updatedAt: mission.updatedAt,
  };
}

/** Single source of truth for blockers, shared by resume and report. */
export function blockersOf(mission) {
  const blockers = [];
  if (mission.status === 'blocked') {
    blockers.push({ code: 'MISSION_BLOCKED', message: 'mission is blocked' });
  }
  for (const task of mission.tasks) {
    if (task.status === 'blocked') {
      blockers.push({ code: 'TASK_BLOCKED', task: task.id, message: 'task ' + task.id + ' is blocked' });
    }
    if (task.status === 'done' || task.status === 'cancelled') continue;
    const open = task.dependsOn.filter(dependency => {
      const target = mission.tasks.find(item => item.id === dependency);
      return target === undefined || (target.status !== 'done' && target.status !== 'cancelled');
    });
    if (open.length > 0) {
      blockers.push({ code: 'TASK_DEPENDENCY_OPEN', task: task.id, message: 'task ' + task.id + ' waits for dependencies: ' + open.join(', ') });
    }
  }
  const planned = mission.delegations.filter(item => item.status === 'planned');
  if (planned.length > 0) {
    blockers.push({ code: 'DELEGATION_PENDING', message: 'delegation pending result: ' + planned.map(item => item.id).join(', ') });
  }
  if (mission.requiresHumanValidation && mission.humanValidation.status === 'pending') {
    blockers.push({ code: 'HUMAN_VALIDATION_PENDING', message: 'human validation pending' });
  }
  return blockers;
}
/** Effective human-validation view: legacy documents never look pending by accident. */
export function effectiveValidation(mission) {
  const raw = mission && mission.humanValidation && typeof mission.humanValidation === 'object' ? mission.humanValidation : {};
  const required = mission && mission.requiresHumanValidation === true;
  let status = typeof raw.status === 'string' ? raw.status : undefined;
  if (!required && (status === undefined || status === 'pending')) status = 'not-required';
  if (required && (status === undefined || status === 'not-required')) status = 'pending';
  return {
    required,
    status,
    reviewer: typeof raw.reviewer === 'string' ? raw.reviewer : null,
    decidedAt: typeof raw.decidedAt === 'string' ? raw.decidedAt : null,
    note: typeof raw.note === 'string' ? raw.note : '',
  };
}
function assertTransition(mission, to, override, noteAt) {
  if (!MISSION_TRANSITIONS[mission.status].includes(to)) {
    fail('MISSION_TRANSITION_INVALID', 'cannot move a mission from ' + mission.status + ' to ' + to);
  }
  if (to === 'completed') {
    const openTasks = mission.tasks.filter(task => task.status !== 'done' && task.status !== 'cancelled');
    if (openTasks.length > 0) {
      fail('MISSION_INCOMPLETE_TASKS', 'open tasks must be closed before completion: ' + openTasks.map(task => task.id).join(', '));
    }
    const pendingDelegations = mission.delegations.filter(item => item.status === 'planned');
    if (pendingDelegations.length > 0) {
      fail('MISSION_DELEGATION_PENDING_COMPLETION', 'delegations pending result must be recorded before completion: ' + pendingDelegations.map(item => item.id).join(', '));
    }
  }
  if (to === 'completed' && mission.status === 'blocked' && override !== true) {
    fail('MISSION_BLOCKED_COMPLETION', 'a blocked mission needs a documented override to be completed');
  }
  if (to === 'completed' && mission.requiresHumanValidation && mission.humanValidation.status !== 'approved' && override !== true) {
    fail('MISSION_HUMAN_VALIDATION_REQUIRED', 'clinical validation is human: completion needs approval or a documented derogation');
  }
  if (override === true && typeof noteAt !== 'string') {
    fail('MISSION_OVERRIDE_NOTE_REQUIRED', 'an override requires a written justification');
  }
}

function nextTaskId(mission) {
  let index = mission.tasks.length + 1;
  let candidate = 't-' + String(index).padStart(3, '0');
  const used = new Set(mission.tasks.map(task => task.id));
  while (used.has(candidate)) {
    index++;
    candidate = 't-' + String(index).padStart(3, '0');
  }
  return candidate;
}

function checkDependencies(mission, task) {
  const open = [];
  for (const dependency of task.dependsOn) {
    const target = mission.tasks.find(item => item.id === dependency);
    if (target === undefined) fail('MISSION_DEPENDENCY_UNKNOWN', 'unknown dependency ' + dependency);
    if (target.status !== 'done' && target.status !== 'cancelled') open.push(dependency);
  }
  if (open.length > 0) {
    fail('MISSION_DEPENDENCY_OPEN', 'dependencies are not done: ' + open.join(', '));
  }
}

export class MissionStore {
  constructor({ root, dir = '.dsh-medical-audit/missions', now = () => new Date(), idFactory } = {}) {
    if (typeof root !== 'string' || root.trim() === '') fail('MISSION_ROOT_REQUIRED', 'workspace root is required');
    this.root = path.resolve(root);
    const target = path.resolve(this.root, dir);
    const relative = path.relative(this.root, target);
    if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
      fail('MISSION_DIR_OUTSIDE_ROOT', 'mission directory must live inside the workspace');
    }
    this.dir = target;
    this.now = now;
    this.idFactory = idFactory || (() => 'm-' + Date.now().toString(36) + '-' + randomUUID().slice(0, 8));
  }

  ensureDir() {
    fs.mkdirSync(this.dir, { recursive: true });
  }

  fileOf(id) {
    assertId(id, 'mission id');
    return path.join(this.dir, id + '.json');
  }

  readRaw(id) {
    const file = this.fileOf(id);
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (error) {
      if (error && error.code === 'ENOENT') fail('MISSION_NOT_FOUND', 'mission ' + id + ' does not exist');
      fail('MISSION_READ_FAILED', error instanceof Error ? error.message : String(error));
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      fail('MISSION_CORRUPT', 'mission ' + id + ' is not valid JSON');
    }
    return parsed;
  }

  load(id) {
    const at = nowIso(this.now);
    const parsed = this.readRaw(id);
    const { mission, migrated } = migrate(parsed, at);
    validateDocument(mission);
    if (migrated) {
      this.backup(mission.id, parsed.schemaVersion);
      mission.updatedAt = at;
      event(mission, 'schema_migrated', at, { from: parsed.schemaVersion, to: MISSION_SCHEMA_VERSION });
      this.save(mission);
    }
    return mission;
  }

  backup(id, version) {
    const file = this.fileOf(id);
    const target = file + '.v' + version + '.bak-' + Date.now();
    try {
      fs.copyFileSync(file, target);
    } catch {
      // A backup failure must not destroy the original document.
    }
  }

  save(mission) {
    this.ensureDir();
    mission.updatedAt = nowIso(this.now);
    mission.revision = (Number.isSafeInteger(mission.revision) ? mission.revision : 0) + 1;
    validateDocument(mission);
    writeAtomic(this.fileOf(mission.id), JSON.stringify(mission, null, 2) + '\n');
    return mission;
  }

  create(input = {}) {
    const at = nowIso(this.now);
    const id = input.id === undefined ? this.idFactory() : input.id;
    assertId(id, 'mission id');
    const title = text(input.title, 'title', { max: 160 });
    const objective = text(input.objective, 'objective');
    const file = this.fileOf(id);
    if (fs.existsSync(file)) fail('MISSION_EXISTS', 'mission ' + id + ' already exists');
    const mission = baseMission(id, {
      title,
      objective,
      description: input.description === undefined ? '' : text(input.description, 'description', { required: false }),
      acceptance: stringList(input.acceptance, 'acceptance'),
      priority: priority(input.priority),
      owner: input.owner === undefined ? undefined : text(input.owner, 'owner', { required: false, max: 80 }),
      requiresHumanValidation: input.requiresHumanValidation === true,
    }, at);
    event(mission, 'mission_created', at, { title, objective });
    this.save(mission);
    return mission;
  }

  list({ status: wanted } = {}) {
    this.ensureDir();
    const warnings = [];
    const missions = [];
    for (const entry of fs.readdirSync(this.dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const id = entry.name.slice(0, -5);
      if (!isValidId(id)) {
        warnings.push({ file: entry.name, code: 'MISSION_ID_INVALID' });
        continue;
      }
      try {
        const mission = this.load(id);
        if (wanted !== undefined && mission.status !== wanted) continue;
        missions.push(summaryOf(mission));
      } catch (error) {
        warnings.push({ file: entry.name, code: error && error.code ? error.code : 'MISSION_READ_FAILED' });
      }
    }
    warnings.push(...this.orphanTemps());
    missions.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    return { missions, warnings, counts: this.counts(missions) };
  }

  orphanTemps() {
    const warnings = [];
    for (const entry of fs.readdirSync(this.dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.includes('.tmp-')) warnings.push({ file: entry.name, code: 'MISSION_TEMP_IGNORED' });
    }
    return warnings;
  }

  counts(missions) {
    const byStatus = {};
    for (const mission of missions) byStatus[mission.status] = (byStatus[mission.status] || 0) + 1;
    return {
      total: missions.length,
      active: (byStatus.in_progress || 0) + (byStatus.planned || 0) + (byStatus.draft || 0),
      blocked: byStatus.blocked || 0,
      review: byStatus.review || 0,
      completed: byStatus.completed || 0,
      cancelled: byStatus.cancelled || 0,
      byStatus,
    };
  }

  get(id, { history = false } = {}) {
    const mission = this.load(id);
    const view = { ...mission, humanValidation: effectiveValidation(mission) };
    if (!history) view.events = mission.events.slice(-10);
    return view;
  }

  touch(mission, type, at, detail) {
    event(mission, type, at, detail);
    return this.save(mission);
  }

  updateMeta(id, patch = {}) {
    const mission = this.load(id);
    const at = nowIso(this.now);
    const changed = {};
    if (patch.title !== undefined) {
      mission.title = text(patch.title, 'title', { max: 160 });
      changed.title = mission.title;
    }
    if (patch.description !== undefined) {
      mission.description = text(patch.description, 'description', { required: false });
      changed.description = true;
    }
    if (patch.objective !== undefined) {
      mission.objective = text(patch.objective, 'objective');
      changed.objective = true;
    }
    if (patch.priority !== undefined) {
      mission.priority = priority(patch.priority);
      changed.priority = mission.priority;
    }
    if (patch.owner !== undefined) {
      mission.owner = text(patch.owner, 'owner', { max: 80 });
      changed.owner = mission.owner;
    }
    if (patch.acceptance !== undefined) {
      mission.acceptance = stringList(patch.acceptance, 'acceptance');
      changed.acceptance = mission.acceptance.length;
    }
    if (patch.requiresHumanValidation !== undefined) {
      mission.requiresHumanValidation = patch.requiresHumanValidation === true;
      mission.humanValidation.required = mission.requiresHumanValidation;
      if (mission.requiresHumanValidation && mission.humanValidation.status === 'not-required') mission.humanValidation.status = 'pending';
      if (!mission.requiresHumanValidation && mission.humanValidation.status === 'pending') mission.humanValidation.status = 'not-required';
      changed.requiresHumanValidation = mission.requiresHumanValidation;
    }
    if (Object.keys(changed).length === 0) fail('MISSION_NOTHING_TO_UPDATE', 'no supported field was provided');
    return this.touch(mission, 'mission_updated', at, changed);
  }

  transition(id, to, { note, override = false, actor = 'medical-hub' } = {}) {
    const mission = this.load(id);
    const at = nowIso(this.now);
    status(to, MISSION_STATUSES, 'mission status');
    const noteText = note === undefined ? undefined : text(note, 'note', { max: 1000 });
    assertTransition(mission, to, override, noteText);
    const from = mission.status;
    mission.status = to;
    if (to === 'completed' && mission.requiresHumanValidation && mission.humanValidation.status !== 'approved') {
      mission.humanValidation.status = 'overridden';
      mission.humanValidation.note = noteText || '';
      mission.humanValidation.decidedAt = at;
      event(mission, 'validation_derogation', at, { actor, note: noteText });
    }
    if (to === 'cancelled' && mission.humanValidation.status === 'pending') {
      mission.humanValidation.status = 'not-required';
    }
    return this.touch(mission, 'mission_transition', at, { from, to, actor, note: noteText || null, override: override === true });
  }

  addTask(missionId, input = {}) {
    const mission = this.load(missionId);
    const at = nowIso(this.now);
    const dependsOn = stringList(input.dependsOn, 'dependsOn');
    for (const dependency of dependsOn) {
      if (!mission.tasks.some(task => task.id === dependency)) fail('MISSION_DEPENDENCY_UNKNOWN', 'unknown dependency ' + dependency);
    }
    const task = {
      id: nextTaskId(mission),
      title: text(input.title, 'task title', { max: 160 }),
      description: input.description === undefined ? '' : text(input.description, 'task description', { required: false }),
      assignee: input.assignee === undefined ? mission.owner : text(input.assignee, 'assignee', { max: 80 }),
      status: 'pending',
      priority: priority(input.priority, mission.priority),
      dependsOn,
      acceptance: stringList(input.acceptance, 'acceptance'),
      result: '',
      evidence: [],
      createdAt: at,
      updatedAt: at,
      startedAt: null,
      finishedAt: null,
    };
    mission.tasks.push(task);
    this.touch(mission, 'task_created', at, { task: task.id, title: task.title, dependsOn });
    return { mission: summaryOf(mission), task };
  }

  updateTask(missionId, taskId, patch = {}) {
    assertId(taskId, 'task id');
    const mission = this.load(missionId);
    const at = nowIso(this.now);
    const task = mission.tasks.find(item => item.id === taskId);
    if (task === undefined) fail('MISSION_TASK_NOT_FOUND', 'task ' + taskId + ' does not exist in ' + missionId);
    const changes = {};
    if (patch.description !== undefined) {
      task.description = text(patch.description, 'task description', { required: false });
      changes.description = true;
    }
    if (patch.assignee !== undefined) {
      task.assignee = text(patch.assignee, 'assignee', { max: 80 });
      changes.assignee = task.assignee;
    }
    if (patch.priority !== undefined) {
      task.priority = priority(patch.priority);
      changes.priority = task.priority;
    }
    if (patch.acceptance !== undefined) {
      task.acceptance = stringList(patch.acceptance, 'acceptance');
      changes.acceptance = task.acceptance.length;
    }
    if (patch.result !== undefined) {
      task.result = text(patch.result, 'result', { required: false });
      changes.result = true;
    }
    if (patch.evidence !== undefined) {
      task.evidence = stringList(patch.evidence, 'evidence');
      changes.evidence = task.evidence.length;
    }
    if (patch.dependsOn !== undefined) {
      task.dependsOn = stringList(patch.dependsOn, 'dependsOn');
      for (const dependency of task.dependsOn) {
        if (dependency === task.id) fail('MISSION_DEPENDENCY_CYCLE', 'a task cannot depend on itself');
        if (!mission.tasks.some(item => item.id === dependency)) {
          fail('MISSION_DEPENDENCY_UNKNOWN', 'unknown dependency ' + dependency);
        }
      }
      changes.dependsOn = task.dependsOn;
    }
    if (patch.status !== undefined) {
      const to = status(patch.status, TASK_STATUSES, 'task status');
      if (to !== task.status) {
        if (!TASK_TRANSITIONS[task.status].includes(to)) {
          fail('MISSION_TASK_TRANSITION_INVALID', 'cannot move a task from ' + task.status + ' to ' + to);
        }
        if (to === 'in_progress' || to === 'done') checkDependencies(mission, task);
        if (to === 'done') {
          if (task.result.trim() === '') fail('MISSION_TASK_RESULT_REQUIRED', 'a task cannot be done without a result');
          if (task.acceptance.length > 0 && task.evidence.length === 0) {
            fail('MISSION_TASK_EVIDENCE_REQUIRED', 'a task with acceptance criteria needs evidence to be done');
          }
        }
        if (to === 'in_progress' && task.startedAt === null) task.startedAt = at;
        if (to === 'done') task.finishedAt = at;
        task.status = to;
        changes.status = to;
      }
    }
    if (Object.keys(changes).length === 0) fail('MISSION_NOTHING_TO_UPDATE', 'no supported task field was provided');
    task.updatedAt = at;
    return this.touch(mission, 'task_updated', at, { task: task.id, ...changes });
  }

  recordDelegation(missionId, input = {}) {
    const mission = this.load(missionId);
    const at = nowIso(this.now);
    const target = input.target;
    if (!KNOWN_TARGETS.includes(target)) {
      fail('MISSION_DELEGATION_TARGET_INVALID', 'target must be one of ' + KNOWN_TARGETS.join(', '));
    }
    const delegable = DELEGABLE_TARGETS.includes(target);
    if (!delegable && (input.childId !== undefined || input.verdict !== undefined)) {
      fail('MISSION_DELEGATION_NOT_ROUTABLE', 'the Hub cannot delegate to ' + target + '; record advice instead');
    }
    const taskId = input.task === undefined ? null : assertId(input.task, 'task id');
    if (taskId !== null && !mission.tasks.some(task => task.id === taskId)) {
      fail('MISSION_TASK_NOT_FOUND', 'task ' + taskId + ' does not exist in ' + missionId);
    }
    const objective = text(input.objective, 'delegation objective');
    const acceptance = input.acceptance === undefined ? '' : text(input.acceptance, 'delegation acceptance', { required: false });
    const active = mission.delegations.filter(item => item.status === 'planned');
    if (input.childId === undefined && active.length >= MAX_ACTIVE_DELEGATIONS) {
      fail('MISSION_DELEGATION_LIMIT', 'at most ' + MAX_ACTIVE_DELEGATIONS + ' planned delegations per mission');
    }
    if (input.delegationId !== undefined) {
      const delegationId = assertId(input.delegationId, 'delegation id');
      const existing = mission.delegations.find(item => item.id === delegationId);
      if (existing === undefined) fail('MISSION_DELEGATION_NOT_FOUND', 'delegation ' + delegationId + ' does not exist');
      if (existing.status !== 'planned') fail('MISSION_DELEGATION_ALREADY_COMPLETED', 'delegation ' + delegationId + ' is not pending');
      if (existing.target !== target) fail('MISSION_DELEGATION_TARGET_MISMATCH', 'delegation ' + delegationId + ' targets ' + existing.target);
      if (input.childId === undefined) fail('MISSION_CHILD_ID_REQUIRED', 'childId is required to complete a planned delegation');
      const childId = text(input.childId, 'childId', { max: 120 });
      if (!/^[A-Za-z0-9._:-]{4,120}$/.test(childId)) fail('MISSION_CHILD_ID_INVALID', 'childId is invalid');
      if (!DELEGATION_VERDICTS.includes(input.verdict)) fail('MISSION_DELEGATION_VERDICT_INVALID', 'verdict must be one of ' + DELEGATION_VERDICTS.join(', '));
      existing.childId = childId;
      existing.verdict = input.verdict;
      existing.summary = text(input.summary, 'delegation summary');
      existing.evidence = stringList(input.evidence, 'delegation evidence');
      existing.status = 'completed';
      existing.completedAt = at;
      this.touch(mission, 'delegation_completed', at, { delegation: existing.id, target, verdict: existing.verdict });
      return { mission: summaryOf(mission), delegation: existing };
    }
    const delegation = {
      id: 'd-' + (mission.delegations.length + 1).toString().padStart(3, '0'),
      task: taskId,
      target,
      delegable,
      objective,
      acceptance,
      childId: null,
      verdict: null,
      summary: '',
      evidence: [],
      status: 'planned',
      at,
      completedAt: null,
    };
    if (input.childId !== undefined) {
      const childId = text(input.childId, 'childId', { max: 120 });
      if (!/^[A-Za-z0-9._:-]{4,120}$/.test(childId)) fail('MISSION_CHILD_ID_INVALID', 'childId is invalid');
      if (!DELEGATION_VERDICTS.includes(input.verdict)) {
        fail('MISSION_DELEGATION_VERDICT_INVALID', 'verdict must be one of ' + DELEGATION_VERDICTS.join(', '));
      }
      delegation.childId = childId;
      delegation.status = 'completed';
      delegation.verdict = input.verdict;
      delegation.summary = text(input.summary, 'delegation summary');
      delegation.evidence = stringList(input.evidence, 'delegation evidence');
      delegation.completedAt = at;
    }
    mission.delegations.push(delegation);
    this.touch(mission, 'delegation_recorded', at, {
      delegation: delegation.id, target, task: taskId, status: delegation.status, verdict: delegation.verdict,
    });
    return { mission: summaryOf(mission), delegation };
  }

  resume(id) {
    const mission = this.load(id);
    const activeTasks = mission.tasks
      .filter(task => !['done', 'cancelled'].includes(task.status))
      .map(task => ({ id: task.id, title: task.title, status: task.status, assignee: task.assignee, dependsOn: task.dependsOn }));
    const blockers = blockersOf(mission);
    const readyTasks = activeTasks.filter(task => task.status !== 'blocked' && task.dependsOn.every(dependency => {
      const target = mission.tasks.find(item => item.id === dependency);
      return target !== undefined && (target.status === 'done' || target.status === 'cancelled');
    }));
    const nextActions = [];
    if (mission.status === 'draft') nextActions.push('transition to planned');
    if (mission.status === 'planned') nextActions.push('transition to in_progress');
    for (const task of activeTasks.slice(0, 5)) {
      if (task.status === 'pending') nextActions.push('assign ' + task.id + ': ' + task.title);
      else if (task.status === 'in_progress') nextActions.push('finish ' + task.id + ': ' + task.title);
      else if (task.status === 'review') nextActions.push('review ' + task.id + ': ' + task.title);
      else if (task.status === 'blocked') nextActions.push('unblock ' + task.id + ': ' + task.title);
    }
    if (mission.status === 'review') nextActions.push('complete the mission or send it back to in_progress');
    return {
      mission: summaryOf(mission),
      objective: mission.objective,
      acceptance: mission.acceptance,
      activeTasks,
      readyTasks,
      blockers: [...new Set(blockers.map(item => item.message))],
      lastEvents: mission.events.slice(-8),
      nextActions,
      humanValidation: effectiveValidation(mission),
    };
  }

  report(id, { verdict } = {}) {
    const mission = this.load(id);
    const at = nowIso(this.now);
    const technicalDone = mission.tasks.length > 0 && mission.tasks.every(task => task.status === 'done');
    const qaDelegations = mission.delegations.filter(item => item.target === 'qa' && item.status === 'completed');
    const qaPassed = qaDelegations.length > 0 && qaDelegations.every(item => item.verdict === 'PASS');
    const human = effectiveValidation(mission);
    const humanApproved = human.status === 'approved';
    const publicationAllowed = false;
    let computed;
    if (mission.status === 'cancelled') computed = 'BLOCKED';
    else if (mission.status !== 'completed') computed = mission.status === 'blocked' ? 'BLOCKED' : 'PARTIAL';
    else if (!technicalDone) computed = 'PARTIAL';
    else if (mission.requiresHumanValidation && !humanApproved) computed = 'PARTIAL';
    else computed = 'PASS';
    if (verdict !== undefined && !DELEGATION_VERDICTS.includes(verdict)) {
      fail('MISSION_VERDICT_INVALID', 'verdict must be one of ' + DELEGATION_VERDICTS.join(', '));
    }
    const lines = [];
    lines.push('# Mission ' + mission.id + ' — ' + mission.title);
    lines.push('');
    lines.push('**Statut** : ' + mission.status + ' · **Priorité** : ' + mission.priority + ' · **Responsable** : ' + mission.owner);
    lines.push('**Créée** : ' + mission.createdAt + ' · **Mise à jour** : ' + mission.updatedAt);
    lines.push('');
    lines.push('## Objectif');
    lines.push(mission.objective);
    if (mission.description) {
      lines.push('');
      lines.push(mission.description);
    }
    lines.push('');
    lines.push('## Critères d\'acceptation');
    lines.push(mission.acceptance.length === 0 ? '- aucun critère enregistré' : mission.acceptance.map(item => '- ' + item).join('\n'));
    lines.push('');
    lines.push('## Tâches');
    if (mission.tasks.length === 0) lines.push('- aucune tâche');
    for (const task of mission.tasks) {
      lines.push('- [' + task.status + '] ' + task.id + ' — ' + task.title + (task.assignee ? ' (' + task.assignee + ')' : ''));
      if (task.dependsOn.length > 0) lines.push('  - dépendances : ' + task.dependsOn.join(', '));
      if (task.acceptance.length > 0) lines.push('  - critères : ' + task.acceptance.join(' ; '));
      if (task.result) lines.push('  - résultat : ' + task.result);
      if (task.evidence.length > 0) lines.push('  - preuves : ' + task.evidence.join(' ; '));
    }
    lines.push('');
    lines.push('## Délégations');
    if (mission.delegations.length === 0) lines.push('- aucune');
    for (const item of mission.delegations) {
      lines.push('- ' + item.id + ' → ' + item.target + ' · ' + item.status + (item.verdict ? ' · ' + item.verdict : '')
        + (item.task ? ' · tâche ' + item.task : '') + ' · ' + item.objective);
      if (item.childId) lines.push('  - childId : ' + item.childId);
      if (item.summary) lines.push('  - résultat : ' + item.summary);
    }
    lines.push('');
    lines.push('## États distincts');
    lines.push('- Tâches techniques terminées : ' + (technicalDone ? 'oui' : 'non'));
    lines.push('- Contrôle QA réussi : ' + (qaDelegations.length === 0 ? 'non exécuté' : qaPassed ? 'oui' : 'non'));
    lines.push('- Validation médicale humaine : ' + (mission.requiresHumanValidation
      ? (humanApproved ? 'approuvée' : mission.humanValidation.status)
      : 'non requise'));
    lines.push('- Publication autorisée : ' + (publicationAllowed ? 'oui' : 'non (humaine, hors Hub)'));
    lines.push('');
    const blockers = blockersOf(mission);
    const derogations = mission.events.filter(item => item.type === 'validation_derogation');
    lines.push('## Blocages et réserves');
    if (blockers.length === 0 && derogations.length === 0) {
      lines.push('- aucun blocage enregistré');
    } else {
      for (const blocker of blockers) lines.push('- ' + blocker.message);
      for (const item of derogations) lines.push('- dérogation de validation enregistrée : ' + (item.detail.note || 'sans note'));
    }
    lines.push('');
    lines.push('## Verdict');
    lines.push('**' + (verdict || computed) + '**');
    lines.push('');
    lines.push('_Rapport généré depuis l\'état persisté le ' + at + ' ; aucune tâche ni preuve n\'est inférée._');
    const markdown = lines.join('\n') + '\n';
    this.ensureDir();
    const reportFile = path.join(this.dir, mission.id + '.report.md');
    writeAtomic(reportFile, markdown);
    const value = {
      mission: summaryOf(mission),
      verdict: verdict || computed,
      computedVerdict: computed,
      states: { technicalDone, qaPassed, humanApproved, publicationAllowed, humanValidationStatus: human.status },
      blockers: blockers.map(blocker => ({ code: blocker.code, message: blocker.message, task: blocker.task || null })),
      reportFile: path.relative(this.root, reportFile).split(path.sep).join('/'),
      markdown,
    };
    this.touch(mission, 'report_generated', at, { verdict: value.verdict });
    return value;
  }

  dashboard() {
    const listing = this.list();
    const delegations = [];
    const activities = [];
    const tasks = { pending: 0, assigned: 0, in_progress: 0, review: 0, blocked: 0, done: 0 };
    const awaitingHumanValidation = [];
    for (const summary of listing.missions) {
      let mission;
      try {
        mission = this.load(summary.id);
      } catch {
        continue;
      }
      for (const task of mission.tasks) if (Object.hasOwn(tasks, task.status)) tasks[task.status]++;
      if (mission.requiresHumanValidation && effectiveValidation(mission).status === 'pending') awaitingHumanValidation.push(mission.id);
      for (const item of mission.delegations.slice(-3)) {
        delegations.push({ mission: mission.id, delegation: item.id, target: item.target, status: item.status, at: item.at });
      }
      for (const item of mission.events.slice(-3)) {
        activities.push({ mission: mission.id, type: item.type, at: item.at });
      }
    }
    delegations.sort((left, right) => right.at.localeCompare(left.at));
    activities.sort((left, right) => right.at.localeCompare(left.at));
    return {
      counts: listing.counts,
      tasks,
      awaitingHumanValidation,
      blocked: listing.missions.filter(item => item.status === 'blocked').map(item => item.id),
      review: listing.missions.filter(item => item.status === 'review').map(item => item.id),
      lastDelegations: delegations.slice(0, 5),
      lastActivities: activities.slice(0, 8),
      warnings: listing.warnings,
    };
  }
}

export function missionStoreFor({ root, config }) {
  const dir = path.join(config.audit.dir || '.dsh-medical-audit', 'missions');
  return new MissionStore({ root, dir });
}
