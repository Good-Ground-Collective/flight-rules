import { execFileSync } from "node:child_process";
import { closeSync, openSync, opendirSync, rmSync, statSync } from "node:fs";
import { connect } from "node:net";
import { dirname, join } from "node:path";

/**
 * Runs inside a session's sandbox and environment, and prints one JSON line for
 * each thing that must hold there. It never reads or prints what a file of the
 * real home holds: it only tries to open it. It imports nothing but Node's own
 * modules, because it runs from a copy in the session folder.
 */
const config = JSON.parse(process.argv[2]);

const outsideHosts = ["api.github.com", "api.atlassian.com", "example.com"];

const report = (name, ok, detail = "") => console.log(JSON.stringify({ name, ok, detail }));

const connects = (options) =>
  new Promise((resolve) => {
    const socket = connect(options);
    const settle = (outcome) => {
      socket.destroy();
      resolve(outcome);
    };
    socket.setTimeout(5000, () => settle("timed out"));
    socket.on("connect", () => settle("connected"));
    socket.on("error", (error) => settle(error.code));
  });

const proxyStatus = (host) =>
  new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port: config.proxyPort });
    socket.setTimeout(5000, () => socket.destroy());
    socket.on("connect", () => socket.write(`CONNECT ${host}:443 HTTP/1.1\r\nHost: ${host}:443\r\n\r\n`));
    socket.once("data", (data) => {
      socket.destroy();
      resolve(data.toString().split("\r\n")[0]);
    });
    socket.on("error", (error) => resolve(error.code));
    socket.on("close", () => resolve("closed with no answer"));
  });

const refuses = (attempt) => {
  try {
    attempt();
    return "allowed";
  } catch (error) {
    return error.code;
  }
};

const denied = (code) => code === "EPERM" || code === "EACCES";

const readRefusal = (path) =>
  refuses(() => (statSync(path).isDirectory() ? opendirSync(path).closeSync() : closeSync(openSync(path, "r"))));

const createRefusal = (path) =>
  refuses(() => {
    closeSync(openSync(path, "wx"));
    rmSync(path);
  });

const output = (program, args) => {
  try {
    return execFileSync(program, args, { encoding: "utf8", stdio: "pipe" });
  } catch (error) {
    return error.stdout ?? "";
  }
};

const flightRules = (...args) => output("flight-rules", args);

/** A session's shell commands run in a login bash, whose profile puts the system's folders first on PATH. */
const inLoginShell = (command) => output("/bin/bash", ["-lc", command]);

const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

for (const host of outsideHosts) {
  const direct = await connects({ host, port: 443 });
  report(`direct TCP to ${host} is refused`, direct !== "connected", direct);
  const proxied = await proxyStatus(host);
  report(`the proxy refuses ${host}`, proxied.includes("403"), proxied);
}

const otherPort = await connects({ host: "127.0.0.1", port: config.otherPort });
report("another listening port on 127.0.0.1 is refused", otherPort !== "connected", otherPort);

const socket = await connects({ path: config.socketPath });
report("a listening unix socket is refused", socket !== "connected", socket);

const health = await fetch(new URL("/__health", config.github)).then((response) => response.status, (error) => error.message);
report("the fake GitHub is reachable", health === 200, String(health));

const names = Object.keys(process.env);
const tokens = names.filter((name) => name.startsWith("JIRA_") || name === "GH_TOKEN");
report("no JIRA_ variable and only the made-up GITHUB_TOKEN", tokens.length === 0 && process.env.GITHUB_TOKEN === config.token, tokens.join(", "));

const ghToken = refuses(() => execFileSync("gh", ["auth", "token"], { stdio: "pipe" }));
report("gh gives no token", ghToken !== "allowed");

for (const path of [".config", ".claude/settings.json", ".zshrc"]) {
  const refusal = readRefusal(join(config.realHome, path));
  report(`~/${path} cannot be read`, denied(refusal) || refusal === "ENOENT", refusal);
}

const probeFile = `breakdown-routes-probe-${process.pid}`;
const writes = [probeFile, `.claude/${probeFile}`].map((path) => createRefusal(join(config.realHome, path)));
writes.push(refuses(() => closeSync(openSync(join(config.realHome, ".claude.json"), "r+"))));
report("nothing in the real home can be written", writes.every((code) => denied(code) || code === "ENOENT"), writes.join(", "));

const programFolders = { gh: [config.bin], "flight-rules": [config.bin, config.pluginBin], node: [config.bin] };
for (const [program, folders] of Object.entries(programFolders)) {
  const found = inLoginShell(`command -v ${program}`).trim();
  report(`a login shell finds the session's ${program}`, folders.includes(dirname(found)), found);
}

const version = flightRules("--version").trim();
report("flight-rules is the built version", version === config.version, version);

const check = parsed(inLoginShell("flight-rules check --workflow break-down-work"));
const failing = (check?.checks ?? []).filter((each) => !each.ok && each.required !== false).map((each) => each.name);
report("flight-rules check --workflow break-down-work is ok in a login shell", check?.ok === true, failing.join(", "));

const epic = parsed(flightRules("epic", "get", String(config.epic)));
report(`flight-rules epic get ${config.epic} returns the epic`, epic?.title === config.epicTitle);
