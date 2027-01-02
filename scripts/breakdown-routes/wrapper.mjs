#!/usr/bin/env node
import { appendFileSync, readFileSync } from "node:fs";
import { operationName } from "./operation-name.mjs";

/**
 * Stands where the plugin's command was. It gives the process the session's
 * empty home, sends requests for api.github.com to the fake GitHub, refuses
 * every other host, and then runs the renamed command. A process that is not the
 * MCP server is a command: its operation and exit code are appended to the
 * session's command record when it exits. A killed process leaves no line.
 */
const config = JSON.parse(readFileSync(new URL(`${import.meta.url}.json`), "utf8"));
const route = process.argv[2] === "mcp" ? "tool" : "command";
const network = globalThis.fetch;

process.env.HOME = config.home;

if (route === "command") {
  process.on("exit", (exitCode) => {
    appendFileSync(config.commandRecord, `${JSON.stringify({ operation: operationName(process.argv.slice(2)), exitCode })}\n`);
  });
}

globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);

  if (url.origin !== "https://api.github.com") {
    await network(new URL("/__refused-host", config.github), {
      method: "POST",
      body: JSON.stringify({ host: url.host, route }),
    });
    throw new Error(`the host ${url.host} is refused here`);
  }

  const headers = new Headers(request.headers);
  headers.set("x-breakdown-route", route);

  return network(new URL(`${url.pathname}${url.search}`, config.github), {
    method: request.method,
    headers,
    body: request.body === null ? undefined : await request.arrayBuffer(),
    signal: request.signal,
  });
};

await import(new URL(config.bundle, import.meta.url));
