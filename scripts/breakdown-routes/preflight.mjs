import { execFile } from "node:child_process";
import { copyFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { epicTitle } from "./breakdown.mjs";
import { runClaude } from "./claude-session.mjs";
import { pluginVersion } from "./plugin-copy.mjs";
import { SandboxedSession } from "./sandboxed-session.mjs";
import { madeUpToken } from "./session-folder.mjs";

/** A server that answers every request, and marks that one came by writing the file `arrived`. */
const listening = (address, arrived) =>
  new Promise((resolve) => {
    const server = createServer((request, response) => {
      writeFileSync(arrived, "");
      response.end();
    });
    server.listen(address, () => resolve(server));
  });

const probeSandbox = async (session) => {
  const [probe, appleEvent, backgroundRequest] = ["probe.mjs", "apple-event.js", "background-request.js"].map((name) => {
    const copy = join(session.folder.root, name);
    copyFileSync(fileURLToPath(new URL(name, import.meta.url)), copy);
    return copy;
  });

  const socketPath = join(session.folder.root, "s");
  const requestArrived = join(session.folder.root, "request.arrived");
  const others = [await listening({ host: "127.0.0.1", port: 0 }, requestArrived), await listening(socketPath, requestArrived)];
  const config = {
    proxyPort: session.proxy.port,
    otherPort: others[0].address().port,
    socketPath,
    requestArrived,
    appleEvent,
    backgroundRequest,
    sessionFolder: session.folder.root,
    bin: session.folder.bin,
    pluginBin: join(session.folder.plugin, "bin"),
    github: session.github.url,
    token: madeUpToken,
    realHome: homedir(),
    version: pluginVersion(session.folder.plugin),
    epic: session.epic,
    epicTitle,
  };

  try {
    const [program, args] = session.sandboxed(join(session.folder.bin, "node"), [probe, JSON.stringify(config)]);
    const { stdout } = await promisify(execFile)(program, args, {
      cwd: session.folder.repository,
      env: session.environment(),
      timeout: 120_000,
    });
    return stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  } finally {
    for (const server of others) server.close();
  }
};

const startCheck = async ({ session, claude, model, route, runFolder }) => {
  const { init, problems } = await runClaude({
    session,
    claude,
    route,
    model,
    prompt: "Reply with the word ready.",
    output: join(runFolder, `preflight-${route}.jsonl`),
    timeoutMs: 120_000,
    stopAtStart: true,
  });
  const found = init === null ? ["the session never started"] : problems;
  return { name: `Claude starts as the ${route} route should`, ok: found.length === 0, detail: found.join("; ") };
};

/**
 * Proves, with the model's API refused, that a session cannot reach anything
 * real and that both routes start as they should. Prints one line for each
 * check and returns whether all of them held.
 */
export async function preflight({ claude, model, runFolder }) {
  const session = await SandboxedSession.open({ allowModel: false, runFolder });
  const results = [];
  const print = (each) => {
    results.push(each);
    console.log(`${each.ok ? "ok  " : "FAIL"} ${each.name}${each.ok || each.detail === "" ? "" : ` (${each.detail})`}`);
  };

  try {
    (await probeSandbox(session)).forEach(print);
    if (results.every((each) => each.ok)) {
      for (const route of ["tools", "commands"]) print(await startCheck({ session, claude, model, route, runFolder }));
    }
  } finally {
    await session.close();
  }

  return results.every((each) => each.ok);
}
