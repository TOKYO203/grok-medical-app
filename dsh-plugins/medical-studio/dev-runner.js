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
        enum: ['typecheck'],
        description: 'The only allowed command. Runs npm run typecheck through the DSH sandbox; tests and arbitrary commands are refused.',
      },
    },
    required: ['command'],
    additionalProperties: false,
  };
}

/**
 * Dev-only fixed command runner. It deliberately exposes no shell, no cwd,
 * no arbitrary argv, and no test command.
 */
export function apply(ctx, rawConfig = {}) {
  const config = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  ctx.effect(() => ctx.tools.register({
    name: 'medical_dev_run',
    description: 'Run the fixed repository typecheck only. No shell, no npm test, no node --test, no arbitrary command. Refuses to run when the DSH sandbox or subprocess service is unavailable or partial.',
    parameters: toolParameters(),
    output: OUTPUT,
    timeoutMs: 240_000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Run fixed typecheck', kind: 'execute', rawInput: args }),
    async execute(args, exec) {
      const command = args && typeof args.command === 'string' ? args.command : '';
      if (command !== 'typecheck') {
        throw new Error('medical_dev_run only accepts typecheck; npm test and arbitrary commands are disabled');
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
