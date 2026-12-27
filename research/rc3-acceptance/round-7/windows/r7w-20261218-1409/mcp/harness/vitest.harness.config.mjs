// R7 MCP 2x2 harness config: reuses the worktree's vitest.config.ts verbatim and only adds a setupFiles recorder.
import baseConfig from "../../../../../../../worktrees/r7-windows-mcp/vitest.config.ts";

const setupFile = new URL('./vitest-setup.mjs', import.meta.url).href;
const projects = baseConfig.test.projects.map((p) => ({
  ...p,
  test: { ...p.test, setupFiles: [...(p.test?.setupFiles ?? []), setupFile] },
}));
export default { ...baseConfig, test: { ...baseConfig.test, projects } };
