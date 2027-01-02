import { describe, expect, it } from "vitest";
import { initProblems } from "../init-check.mjs";
import { pluginServer, pluginToolPrefix } from "../plugin-tools.mjs";

const init = (change = {}) => ({
  mcp_servers: [{ name: pluginServer, status: "connected" }],
  tools: ["Bash", `${pluginToolPrefix}ticket-create`],
  plugins: [{ name: "flight-rules", path: "/copy" }, { name: "built", path: "builtin" }],
  ...change,
});

describe("the start of a session", () => {
  it("may go on with the plugin's server and tools on the tools route", () => {
    expect(initProblems("tools", init())).toEqual([]);
  });

  it("may go on with no MCP tool on the commands route", () => {
    expect(initProblems("commands", init({ tools: ["Bash"] }))).toEqual([]);
  });

  it.each([
    ["the server is not connected", "tools", { mcp_servers: [{ name: pluginServer, status: "failed" }] }],
    ["the create tool is absent", "tools", { tools: ["Bash"] }],
    ["the commands route has an MCP tool", "commands", {}],
    ["another MCP server is there", "tools", { mcp_servers: [{ name: pluginServer, status: "connected" }, { name: "mail", status: "connected" }] }],
    ["another plugin is there", "commands", { tools: [], plugins: [{ name: "flight-rules" }, { name: "other" }] }],
    ["the plugin is not loaded", "commands", { tools: [], plugins: [] }],
  ])("is stopped when %s", (_, route, change) => {
    expect(initProblems(route, init(change))).toHaveLength(1);
  });
});
