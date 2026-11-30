import { createMCPServer } from './server.js';

export { createMCPServer };

const isDirectRun =
  process.argv[1]?.endsWith('index.js') || process.argv[1]?.endsWith('trendradar-mcp');
if (isDirectRun) {
  const configDir = process.argv[2] ?? undefined;
  createMCPServer(configDir).catch((err) => {
    console.error('MCP server failed:', err);
    process.exit(1);
  });
}
