import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sampleRepository } from "./breakdown.mjs";
import { writeGhStub } from "./gh-stub.mjs";
import { copyPlugin } from "./plugin-copy.mjs";
import { createSampleRepository, gitEnvironment } from "./sample-repository.mjs";

/** The only GitHub token a session has. The fake GitHub accepts any. */
export const madeUpToken = "made-up-token-for-the-fake-github";

/** One session's own folder: the plugin copy, an empty home holding the sample repository, and the programs on its PATH. */
export class SessionFolder {
  constructor({ github }) {
    this.root = realpathSync(mkdtempSync(join(tmpdir(), "frbd-")));
    this.plugin = join(this.root, "plugin");
    this.home = join(this.root, "home");
    this.repository = join(this.home, "Developer", sampleRepository.name);
    this.bin = join(this.root, "bin");
    this.temporary = join(this.root, "tmp");
    this.ghRefusals = join(this.root, "gh-refused.txt");
    this.commandRecord = join(this.root, "commands.jsonl");

    for (const folder of [this.repository, this.bin, this.temporary]) mkdirSync(folder, { recursive: true });

    createSampleRepository(this.repository);
    copyPlugin({ plugin: this.plugin, github, home: this.home, commandRecord: this.commandRecord });
    writeGhStub({ path: join(this.bin, "gh"), refusals: this.ghRefusals });
    symlinkSync(process.execPath, join(this.bin, "node"));
    writeFileSync(join(this.bin, "flight-rules"), `#!/bin/sh\nexec node '${join(this.plugin, "bin/flight-rules.mjs")}' "$@"\n`);
    chmodSync(join(this.bin, "flight-rules"), 0o755);
  }

  /** The whole environment a command needs here: nothing is taken from this process. */
  environment() {
    return {
      PATH: `${this.bin}:/usr/bin:/bin`,
      HOME: this.home,
      TMPDIR: this.temporary,
      GITHUB_TOKEN: madeUpToken,
      GH_CONFIG_DIR: join(this.root, "gh-config"),
      ...gitEnvironment,
    };
  }

  /** The `gh` calls the stub refused, one line of arguments each. */
  refusedGhCalls() {
    return this.lines(this.ghRefusals);
  }

  /** The flight-rules commands the wrapper saw end, in that order, however each was started. */
  commands() {
    return this.lines(this.commandRecord).map((line) => {
      const { operation, exitCode } = JSON.parse(line);
      return { operation, failed: exitCode !== 0 };
    });
  }

  lines(path) {
    return existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean) : [];
  }
}
