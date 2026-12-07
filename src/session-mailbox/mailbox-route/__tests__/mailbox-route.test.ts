import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { afterEach, describe, expect, it } from "vitest";
import { LeaseMailboxRoute } from "../mailbox-route.js";

const roots: string[] = [];
const temporaryRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "flight-rules-route-"));
  roots.push(root);
  return root;
};
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const now = new Date("2026-12-07T10:00:00.000Z");
const writeLease = (root: string, expiresAt: string): void => {
  mkdirSync(join(root, "readers.d"), { recursive: true });
  writeFileSync(
    SessionMailbox.readerFile(root, "hooks-relay"),
    JSON.stringify({ reader: "hooks-relay", pid: 1, renewedAt: "2026-12-07T09:59:00.000Z", expiresAt }),
  );
};

describe("LeaseMailboxRoute", () => {
  const route = new LeaseMailboxRoute();

  it("chooses the mailbox with a session and a fresh lease", () => {
    const root = temporaryRoot();
    writeLease(root, "2026-12-07T10:01:00.000Z");
    expect(route.decide({ sessionId: "s1", root, now })).toEqual({ route: "mailbox" });
  });

  it("names no-reader for an expired lease and for none", () => {
    const expired = temporaryRoot();
    writeLease(expired, "2026-12-07T09:59:30.000Z");
    expect(route.decide({ sessionId: "s1", root: expired, now })).toEqual({ route: "host", reason: "no-reader" });
    expect(route.decide({ sessionId: "s1", root: temporaryRoot(), now })).toEqual({ route: "host", reason: "no-reader" });
  });

  it("names no-session before checking leases", () => {
    const root = temporaryRoot();
    writeLease(root, "2026-12-07T10:01:00.000Z");
    expect(route.decide({ root, now })).toEqual({ route: "host", reason: "no-session" });
  });
});
