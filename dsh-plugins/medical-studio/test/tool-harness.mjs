import { apply } from '../index.js';

/** Build the medical tools against a temporary repository and a mock Host. */
export function buildTools(root, overrides = {}) {
  const tools = [];
  const subagents = overrides.subagents ?? {};
  const ctx = {
    effect(callback) {
      callback();
    },
    tools: {
      register(definition) {
        tools.push(definition);
        return () => {};
      },
    },
    // The real Cordis injection exposes these as properties; mirror both faces
    // so the tool body and ctx.get() paths are exercised.
    subagents,
    get(name) {
      if (name === 'workingDirectory') {
        return { defaultDirectory: root, ensure: async () => root };
      }
      if (name === 'subagents') return subagents;
      return undefined;
    },
  };
  apply(ctx, {
    workspaceRoot: root,
    contentDirs: ['private/content/pathologies', 'private/content/signes'],
    audit: { enabled: false },
    ...overrides,
  });
  return Object.fromEntries(tools.map(definition => [definition.name, definition]));
}
