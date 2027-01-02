import { pluginServer, pluginToolPrefix } from "./plugin-tools.mjs";

const isBuiltin = (plugin) => plugin.path === "builtin" || String(plugin.source).endsWith("@builtin");

/** What is wrong with the start of a session on `route` ("tools" or "commands"); none means it may go on. */
export function initProblems(route, init) {
  const servers = init.mcp_servers ?? [];
  const tools = init.tools ?? [];
  const plugins = (init.plugins ?? []).filter((plugin) => !isBuiltin(plugin)).map(({ name }) => name);
  const problems = [];

  for (const { name } of servers.filter((server) => server.name !== pluginServer))
    problems.push(`another MCP server is there: ${name}`);
  for (const name of plugins.filter((each) => each !== "flight-rules")) problems.push(`another plugin is there: ${name}`);
  if (!plugins.includes("flight-rules")) problems.push("the flight-rules plugin is not loaded");

  if (route === "commands") {
    const offered = tools.filter((tool) => tool.startsWith("mcp__"));
    if (offered.length > 0) problems.push(`the commands route has MCP tools: ${offered.join(", ")}`);
    return problems;
  }

  if (!servers.some((server) => server.name === pluginServer && server.status === "connected"))
    problems.push("the flight-rules server is not connected");
  if (!tools.includes(`${pluginToolPrefix}ticket-create`)) problems.push("the ticket-create tool is not there");
  return problems;
}
