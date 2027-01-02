import { realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { FakeGitHub } from "./fake-github/fake-github.mjs";
import { epicBody, epicTitle, sampleRepository } from "./breakdown.mjs";
import { ModelProxy } from "./model-proxy.mjs";
import { sandboxProfile } from "./sandbox-profile.mjs";
import { SessionFolder } from "./session-folder.mjs";

/**
 * Everything one session runs against: a new fake GitHub holding the epic, a
 * new session folder, the proxy to the model and the sandbox profile.
 */
export class SandboxedSession {
  static async open({ allowModel, runFolder }) {
    const github = await new FakeGitHub(sampleRepository).listen();
    const epic = github.repository.createIssue({ title: epicTitle, body: epicBody(), labels: ["epic"] }).number;
    const proxy = await new ModelProxy({ allowModel }).listen();
    const folder = new SessionFolder({ github: github.url });
    return new SandboxedSession({ github, epic, proxy, folder, runFolder });
  }

  constructor({ github, epic, proxy, folder, runFolder }) {
    this.github = github;
    this.epic = epic;
    this.proxy = proxy;
    this.folder = folder;
    this.profile = join(runFolder, "sandbox.sb");

    writeFileSync(
      this.profile,
      sandboxProfile({
        ports: [proxy.port, github.port],
        sessionFolder: folder.root,
        runFolder,
        realHome: realpathSync(homedir()),
        nodeInstallation: dirname(dirname(realpathSync(process.execPath))),
      }),
    );
  }

  /** The whole environment of a sandboxed program. HOME is the real one, because Claude is signed out without it. */
  environment() {
    const { root, temporary } = this.folder;
    const proxy = `http://127.0.0.1:${this.proxy.port}`;

    return {
      ...this.folder.environment(),
      HOME: homedir(),
      USER: userInfo().username,
      SHELL: "/bin/bash",
      LANG: "en_US.UTF-8",
      CLAUDE_CODE_TMPDIR: temporary,
      XDG_CONFIG_HOME: join(root, "xdg"),
      HTTPS_PROXY: proxy,
      HTTP_PROXY: proxy,
      NO_PROXY: "127.0.0.1",
      ENABLE_CLAUDEAI_MCP_SERVERS: "false",
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
      CLAUDE_CODE_PLUGIN_CACHE_DIR: join(root, "plugins"),
    };
  }

  /** The program and arguments that run `command` inside the sandbox. */
  sandboxed(command, args) {
    return ["/usr/bin/sandbox-exec", ["-f", this.profile, command, ...args]];
  }

  async close() {
    await this.github.close();
    await this.proxy.close();
    rmSync(this.folder.root, { recursive: true, force: true });
  }
}
