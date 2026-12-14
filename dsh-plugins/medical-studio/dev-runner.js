import { runDevCommand } from './lib/dev-run.mjs';
import { runTestFiles } from './lib/test-run.mjs';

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
      command: {
        type: 'string',
        enum: ['typecheck', 'content-check', 'lint'],
        description:
          'Fixed command. `content-check` runs the corpus lint and writes nothing; every preset that mounts this plugin may run it. `typecheck` runs routes:generate then tsc --noEmit, is available to the Hub and Dev, and rewrites src/routeTree.gen.ts — declare that file in the commit when it changed. `lint` runs eslint . and writes nothing.',
      },
    },
    required: ['command'],
    additionalProperties: false,
  };
}

/**
 * Fixed command runner. It deliberately exposes no shell, no cwd, no arbitrary
 * argv, and no test command. Which command is allowed is decided by the preset
 * guard (mode), not by this plugin: the Hub and QA only reach content-check.
 */
export function apply(ctx, rawConfig = {}) {
  const config = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  ctx.effect(() => ctx.tools.register({
    name: 'medical_dev_run',
    description: 'Run one fixed repository command: content-check (read-only corpus lint), lint (read-only ESLint), or typecheck (Hub and Dev; it rewrites the generated route tree). No shell, no npm test, no arbitrary command. Refuses to run when the DSH sandbox or subprocess service is unavailable.',
    parameters: toolParameters(),
    output: OUTPUT,
    timeoutMs: 240_000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Run fixed repository command', kind: 'execute', rawInput: args }),
    async execute(args, exec) {
      const command = args && typeof args.command === 'string' ? args.command : '';
      if (command !== 'typecheck' && command !== 'content-check' && command !== 'lint') {
        throw new Error('medical_dev_run only accepts typecheck, content-check or lint; npm test and arbitrary commands are disabled');
      }
      let root = typeof config.workspaceRoot === 'string' ? config.workspaceRoot.trim() : '';
      if (root === '') {
        const wd = ctx.get('workingDirectory');
        if (wd === undefined) throw new Error('workingDirectory service is unavailable');
        root = exec.agent === undefined ? wd.defaultDirectory : await wd.ensure(exec.agent, exec.signal);
      }
      const subprocess = ctx.get('subprocess');
      const sandbox = ctx.get('sandbox');
      return runDevCommand({
        command,
        root,
        subprocess,
        sandbox,
        signal: exec.signal,
        agentId: exec.agent && exec.agent.id ? exec.agent.id : undefined,
        config,
      });
    },
  }), 'medical-studio:medical_dev_run');

  ctx.effect(() => ctx.tools.register({
    name: 'medical_test_run',
    description: 'Run explicitly named test files under src/, tests/, scripts/ or dsh-plugins/medical-studio/test/ (suffix .test.ts, .test.tsx, .test.mjs, or .test.js) through the DSH sandbox. No glob, no directory, no npm, no shell, no arbitrary command. Refuses to run without full sandbox enforcement. The result is what this run observed; a test file is code and must be reviewed.',
    parameters: {
      type: 'object',
      properties: {
        paths: {
          type: 'array',
          items: { type: 'string' },
          description: 'Explicit relative test file paths, at most 10, under src/, tests/, scripts/ or dsh-plugins/medical-studio/test/.',
        },
      },
      required: ['paths'],
      additionalProperties: false,
    },
    output: OUTPUT,
    timeoutMs: 240_000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Run scoped tests', kind: 'execute', rawInput: args }),
    async execute(args, exec) {
      const paths = args && Array.isArray(args.paths) ? args.paths : null;
      if (paths === null) throw new Error('medical_test_run requires an explicit paths array');
      let root = typeof config.workspaceRoot === 'string' ? config.workspaceRoot.trim() : '';
      if (root === '') {
        const wd = ctx.get('workingDirectory');
        if (wd === undefined) throw new Error('workingDirectory service is unavailable');
        root = exec.agent === undefined ? wd.defaultDirectory : await wd.ensure(exec.agent, exec.signal);
      }
      return runTestFiles({
        paths,
        root,
        subprocess: ctx.get('subprocess'),
        sandbox: ctx.get('sandbox'),
        signal: exec.signal,
        agentId: exec.agent && exec.agent.id ? exec.agent.id : undefined,
        config,
      });
    },
  }), 'medical-studio:medical_test_run');
}
