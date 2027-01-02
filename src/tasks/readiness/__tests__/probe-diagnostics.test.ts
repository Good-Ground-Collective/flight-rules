import { describe, expect, it } from "vitest";
import { RedactedProbeDiagnostics } from "../probe-diagnostics.js";

describe("RedactedProbeDiagnostics", () => {
  it("leaves text alone when a secret variable is blank", () => {
    const diagnostics = new RedactedProbeDiagnostics({
      env: { JIRA_TOKEN: "", JIRA_API_TOKEN: " ", JIRA_API_KEY: "  \t" },
    });

    expect(diagnostics.redact("not set: a  b\t%20")).toBe("not set: a  b\t%20");
  });

  it("removes a set secret", () => {
    const diagnostics = new RedactedProbeDiagnostics({ env: { JIRA_API_TOKEN: "s3cr3t" } });

    expect(diagnostics.redact("sent s3cr3t twice: s3cr3t")).toBe("sent [REDACTED] twice: [REDACTED]");
  });
});
