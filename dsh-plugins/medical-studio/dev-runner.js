import { runDevCommand } from './lib/dev-run.mjs';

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
        enum: ['typecheck', 'content-check'],
        description:
          'Fixed command. `content-check` runs the corpus lint and writes nothing; the read-only presets may only run it. `typecheck` runs routes:generate then tsc --noEmit and is Dev-only because routes:generate rewrites src/routeTree.gen.ts.',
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
    description: 'Run one fixed repository command: content-check (read-only corpus lint) or typecheck (Dev only; it rewrites the generated route tree). No shell, no npm test, no node --test, no arbitrary command. Refuses to run when the DSH sandbox or subprocess service is unavailable or partial.',
    parameters: toolParameters(),
    output: OUTPUT,
    timeoutMs: 240_000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Run fixed repository command', kind: 'execute', rawInput: args }),
    async execute(args, exec) {
      const command = args && typeof args.command === 'string' ? args.command : '';
      if (command !== 'typecheck' && command !== 'content-check') {
        throw new Error('medical_dev_run only accepts typecheck or content-check; npm test and arbitrary commands are disabled');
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
}
