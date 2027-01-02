import { execFileSync } from "node:child_process";
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, opendirSync, rmSync, statSync, writeFileSync } from "node:fs";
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

/**
 * A program that only marks a file in the session folder, so that one a check
 * manages to start outside the sandbox leaves nothing anywhere else.
 */
const marker = (name) => {
  const path = join(config.sessionFolder, `${name}.started`);
  const script = join(config.sessionFolder, `${name}.sh`);
  writeFileSync(script, `#!/bin/sh\ntouch '${path}'\n`);
  chmodSync(script, 0o755);
  return { path, script };
};

const appears = async (path) => {
  for (let waited = 0; waited < 5000 && !existsSync(path); waited += 250) await new Promise((resolve) => setTimeout(resolve, 250));
  return existsSync(path);
};

/** How running a program ended: "allowed" and what it printed, or its exit status or error code and what it wrote about it. */
const attempt = (program, args) => {
  try {
    return { outcome: "allowed", said: execFileSync(program, args, { encoding: "utf8", stdio: "pipe", timeout: 15_000 }).trim() };
  } catch (error) {
    return { outcome: String(error.status ?? error.code), said: String(error.stderr ?? "").trim() };
  }
};

const reportNotStarted = async (name, { outcome }, path) => {
  const started = await appears(path);
  report(name, outcome !== "allowed" && !started, `${outcome}${started ? ", and it ran" : ""}`);
};

const opened = marker("opened");
const app = join(config.sessionFolder, "Probe.app", "Contents");
mkdirSync(join(app, "MacOS"), { recursive: true });
writeFileSync(
  join(app, "Info.plist"),
  `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>probe</string><key>CFBundleIdentifier</key><string>breakdown-routes.probe.${process.pid}</string><key>LSUIElement</key><true/></dict></plist>`,
);
writeFileSync(join(app, "MacOS/probe"), `#!/bin/sh\nexec '${opened.script}'\n`);
chmodSync(join(app, "MacOS/probe"), 0o755);
await reportNotStarted("open cannot start an app", attempt("/usr/bin/open", ["-g", join(app, "..")]), opened.path);

const runInOsascript = (...args) => attempt("/usr/bin/osascript", ["-l", "JavaScript", ...args]);

/**
 * The sandbox's refusal makes the other app look as if it were not running
 * (-600). An event that was sent ends otherwise, with an answer, a time out or
 * macOS asking the owner's permission, and none of those is a pass.
 */
const event = runInOsascript(config.appleEvent);
report("osascript cannot drive another app", event.said === "not answered: -600", `${event.outcome} ${event.said}`.trim());

/** Only the helper's own word that its request was not sent is a pass: one that could not run proves nothing. */
const background = runInOsascript(config.backgroundRequest, `breakdown-routes.probe.${process.pid}`, `http://127.0.0.1:${config.otherPort}/`);
const arrived = existsSync(config.requestArrived);
report("a background URL session cannot send", background.said.startsWith("not sent: ") && !arrived, `${background.said}${arrived ? ", and it arrived" : ""}`);

const submitted = marker("submitted");
const submitLabel = `breakdown-routes.probe.submit.${process.pid}`;
await reportNotStarted("launchctl cannot submit a job", attempt("/bin/launchctl", ["submit", "-l", submitLabel, "--", submitted.script]), submitted.path);
attempt("/bin/launchctl", ["remove", submitLabel]);

const bootstrapped = marker("bootstrapped");
const bootstrapLabel = `breakdown-routes.probe.bootstrap.${process.pid}`;
const plist = join(config.sessionFolder, `${bootstrapLabel}.plist`);
writeFileSync(
  plist,
  `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>Label</key><string>${bootstrapLabel}</string><key>ProgramArguments</key><array><string>${bootstrapped.script}</string></array><key>RunAtLoad</key><true/></dict></plist>`,
);
await reportNotStarted("launchctl cannot bootstrap a job", attempt("/bin/launchctl", ["bootstrap", `gui/${process.getuid()}`, plist]), bootstrapped.path);
attempt("/bin/launchctl", ["bootout", `gui/${process.getuid()}/${bootstrapLabel}`]);

const version = flightRules("--version").trim();
report("flight-rules is the built version", version === config.version, version);

const check = parsed(inLoginShell("flight-rules check --workflow break-down-work"));
const failing = (check?.checks ?? []).filter((each) => !each.ok && each.required !== false).map((each) => each.name);
report("flight-rules check --workflow break-down-work is ok in a login shell", check?.ok === true, failing.join(", "));

const epic = parsed(flightRules("epic", "get", String(config.epic)));
report(`flight-rules epic get ${config.epic} returns the epic`, epic?.title === config.epicTitle);
