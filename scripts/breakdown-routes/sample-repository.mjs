import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { repositorySlug, sampleRepository } from "./breakdown.mjs";

const files = {
  "package.json": `${JSON.stringify({ name: sampleRepository.name, private: true, type: "module", scripts: { lint: "node --check src/index.js", typecheck: "node --check src/quote.js", test: "node --test" } }, null, 2)}\n`,
  ".github/workflows/ci.yml": "name: ci\non: [pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm run lint\n      - run: npm run typecheck\n      - run: npm test\n",
  ".claude/flight-rules.local.md": `---\ntracker: github\nrepo: ${repositorySlug}\n---\n`,
  "src/rates.js": "export const ratePerKilo = { local: 2, national: 4, overseas: 9 };\n",
  "src/weight.js": "export const billableWeight = ({ kilos, litres }) => Math.ceil(Math.max(kilos, litres / 5));\n",
  "src/quote.js": 'import { ratePerKilo } from "./rates.js";\nimport { billableWeight } from "./weight.js";\n\nexport const quoteParcel = (parcel, zone) => ({ zone, price: billableWeight(parcel) * ratePerKilo[zone] });\n',
  "src/format.js": "export const formatQuote = ({ zone, price }) => `${zone}: ${price.toFixed(2)}`;\n",
  "src/index.js": 'export { quoteParcel } from "./quote.js";\nexport { formatQuote } from "./format.js";\n',
  "test/quote.test.js": 'import { test } from "node:test";\nimport assert from "node:assert/strict";\nimport { quoteParcel } from "../src/quote.js";\n\ntest("quotes by billable weight", () => assert.equal(quoteParcel({ kilos: 3, litres: 1 }, "local").price, 6));\n',
  "test/format.test.js": 'import { test } from "node:test";\nimport assert from "node:assert/strict";\nimport { formatQuote } from "../src/format.js";\n\ntest("formats a quote", () => assert.equal(formatQuote({ zone: "local", price: 6 }), "local: 6.00"));\n',
};

/** The environment for a git that reads no configuration but the repository's own, and signs as a made-up author. */
export const gitEnvironment = {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
};

const author = { name: "Sample Author", email: "sample@example.com" };

/** Writes the sample repository at `folder`, with one commit that `origin/main` and `origin/HEAD` name, using no network. */
export function createSampleRepository(folder) {
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), contents);
  }

  const git = (...args) =>
    execFileSync("git", args, {
      cwd: folder,
      stdio: "pipe",
      env: {
        PATH: "/usr/bin:/bin",
        ...gitEnvironment,
        GIT_AUTHOR_NAME: author.name,
        GIT_AUTHOR_EMAIL: author.email,
        GIT_COMMITTER_NAME: author.name,
        GIT_COMMITTER_EMAIL: author.email,
      },
    });

  git("init", "--initial-branch=main");
  git("add", "-A");
  git("commit", "-m", "Add the parcel quotes library");
  git("remote", "add", "origin", `https://github.com/${repositorySlug}.git`);
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
}
