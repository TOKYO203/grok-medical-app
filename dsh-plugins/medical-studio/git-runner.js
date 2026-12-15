import { runGitAction } from './lib/git-run.mjs';

export const inject = ['tools'];

const OUTPUT = {
  schema: { type: 'object', additionalProperties: true },
  render(_args, value) {
    return [{ type: 'text', text: JSON.stringify(value, null, 2) }];
  },
};

function toolParameters() {
  return {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['status', 'diff', 'log', 'checks', 'sync', 'branch', 'commit', 'unstage', 'push', 'pr', 'merge', 'update'],
        description:
          'status/diff/log/checks are read-only; checks reads the pull request CI status (required checks first). sync fetches origin and fast-forwards main (Hub only). branch creates or switches to a medical-hub/* branch, from origin/main by default. commit stages only the declared file paths, refuses secrets and unrelated staged files, and runs the corpus lint when private/content is touched. unstage clears explicit file paths from the index without touching the working tree (recovery from a refused commit). update fetches origin, merges origin/main into the checked-out medical-hub/* branch (clean tree required, aborted on conflict) and pushes the branch so a stale pull request becomes mergeable. push only pushes the checked-out medical-hub/* branch (never main, never force). pr opens a pull request against main after the push. merge merges the current branch pull request after the required checks are green.',
      },
      name: { type: 'string', description: 'branch: the medical-hub/* branch to create or switch to, for example medical-hub/corpus-triage.' },
      from: { type: 'string', description: 'branch: starting ref when creating the branch. Defaults to origin/main; HEAD is used when the ref does not exist.' },
      message: { type: 'string', description: 'commit: conventional commit subject and optional body, for example "fix(content): ajouter les champs obligatoires".' },
      paths: {
        type: 'array',
        items: { type: 'string' },
        description: 'commit/diff/unstage: relative file paths. commit accepts only files under src, tests, private/content, dsh-plugins, docs, or public/nosographie; directories are refused.',
      },
      staged: { type: 'boolean', description: 'diff: show the staged (index) diff instead of the working tree.' },
      limit: { type: 'integer', description: 'log: number of commits, 1 to 50. Defaults to 10.' },
      branch: { type: 'string', description: 'push/pr: optional branch name; must equal the checked-out branch.' },
      title: { type: 'string', description: 'pr: pull request title, 5 to 120 characters.' },
      body: { type: 'string', description: 'pr: pull request body, up to 4000 characters.' },    },
    required: ['action'],
    additionalProperties: false,
  };
}

/**
 * Bounded Git for the Hub. Which actions a preset may call is decided by the
 * guard (Hub: all; Git preset: read-only), never by this plugin.
 */
export function apply(ctx, rawConfig = {}) {
  const config = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  ctx.effect(() => ctx.tools.register({
    name: 'medical_git',
    description: 'Bounded Git capability: status, diff, log, create a medical-hub/* branch, commit declared file paths, push the branch, and open a pull request. Never main/master, never force, never an arbitrary command. Commit refuses secrets, unrelated staged files, and a failing corpus lint when content is touched. Push and PR require a medical-hub/* branch; the merge remains human.',
    parameters: toolParameters(),
    output: OUTPUT,
    timeoutMs: 240_000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Medical Hub git', kind: 'other', rawInput: args }),
    async execute(args, exec) {
      const action = args && typeof args.action === 'string' ? args.action : '';
      if (!['status', 'diff', 'log', 'checks', 'sync', 'branch', 'commit', 'unstage', 'push', 'pr', 'merge', 'update'].includes(action)) {
        throw new Error('medical_git requires one of: status, diff, log, checks, sync, branch, commit, unstage, push, pr, merge, update');
      }
      let root = typeof config.workspaceRoot === 'string' ? config.workspaceRoot.trim() : '';
      if (root === '') {
        const wd = ctx.get('workingDirectory');
        if (wd === undefined) throw new Error('workingDirectory service is unavailable');
        root = exec.agent === undefined ? wd.defaultDirectory : await wd.ensure(exec.agent, exec.signal);
      }
      return runGitAction({
        action,
        root,
        args,
        subprocess: ctx.get('subprocess'),
        sandbox: ctx.get('sandbox'),
        signal: exec.signal,
        agentId: exec.agent && exec.agent.id ? exec.agent.id : undefined,
        config,
      });
    },
  }), 'medical-studio:medical_git');
}
