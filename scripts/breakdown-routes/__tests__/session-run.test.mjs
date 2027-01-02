import { once } from "node:events";
import { connect } from "node:net";
import { expect, it } from "vitest";
import { epicBody, epicTitle, expectedBlocks, expectedTitles, repositorySlug, sampleRepository } from "../breakdown.mjs";
import { FakeGitHub } from "../fake-github/fake-github.mjs";
import { ModelProxy } from "../model-proxy.mjs";
import { assessRun } from "../session-run.mjs";

const ticketBody = `<!-- flight-rules:metadata -->\n\n\`\`\`yaml\nrepository: ${repositorySlug}\n\`\`\`\n`;

const transcript = [
  { type: "system", subtype: "init" },
  { type: "result", subtype: "success", is_error: false },
].map((event) => JSON.stringify(event)).join("\n");

const rightRun = () => {
  const github = new FakeGitHub(sampleRepository);
  const epic = github.repository.createIssue({ title: epicTitle, body: epicBody() }).number;
  const numbers = new Map(expectedTitles.map((title) => [title, github.repository.createIssue({ title, body: ticketBody }).number]));
  for (const number of numbers.values()) github.repository.linkSubIssue(epic, number);
  for (const { blocked, blocker } of expectedBlocks) github.repository.block(numbers.get(blocked), numbers.get(blocker));

  return { number: 1, route: "tools", epic, transcript, timedOut: false, github, proxyRefusedHosts: [], refusedGhCalls: [], commands: [] };
};

const hostsRefusedFor = async (target) => {
  const proxy = await new ModelProxy({ allowModel: false }).listen();
  try {
    const socket = connect({ host: "127.0.0.1", port: proxy.port });
    socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`);
    await once(socket, "data");
    socket.destroy();
    return proxy.refusedHosts;
  } finally {
    await proxy.close();
  }
};

it("a run with every ticket and edge and no refusal is right", () => {
  expect(assessRun(rightRun())).toMatchObject({ right: true, refusedCalls: [] });
});

it("a request the proxy refused is a refused call, so the run is not right", async () => {
  const run = assessRun({ ...rightRun(), proxyRefusedHosts: await hostsRefusedFor("api.github.com:443") });

  expect(run).toMatchObject({
    right: false,
    failedChecks: ["1 refused call(s)"],
    refusedCalls: [{ by: "proxy", name: "api.github.com:443" }],
  });
});
