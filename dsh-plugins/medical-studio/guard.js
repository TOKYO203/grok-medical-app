import { buildGuard } from './lib/guard-core.mjs';

/** The guard needs only the tool registry; it never executes tools itself. */
export const inject = ['tools'];

/**
 * Preset-scoped least-privilege guard. It denies every tool outside the
 * medical mode's allow-list and confines file/search/web operations.
 */
export function apply(ctx, config = {}) {
  const guard = buildGuard(config);
  ctx.effect(() => ctx.tools.guard(execution => guard.decide(execution)), 'medical-studio-guard');

  const systemPrompt = ctx.get('systemPrompt');
  if (systemPrompt !== undefined) {
    ctx.effect(() => systemPrompt.section({
      name: 'medical-studio-guard',
      order: 6,
      text: guard.prompt,
    }), 'medical-studio-guard:prompt');
  }
}
