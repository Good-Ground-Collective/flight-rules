import { z } from "zod";
import type { ReadinessCheck } from "./readiness.schema.js";

const ProbeDiagnosticsPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()),
  secrets: z.array(z.string()).default([]).describe("Credentials to hide that no environment variable holds."),
  getSecrets: z
    .custom<() => string[]>((value) => typeof value === "function")
    .optional()
    .describe("Lists more credentials to hide, read at each redaction so that later ones are covered."),
});
const ErrorFactsSchema = z.object({
  code: z.union([z.string(), z.number()]).nullable().optional(),
  status: z.number().optional(),
  statusCode: z.number().optional(),
  killed: z.boolean().optional(),
  name: z.string().optional(),
  message: z.string().optional(),
  stderr: z.string().optional(),
  cause: z.unknown().optional(),
});
export interface ProbeDiagnostics {
  redact(text: string): string;
  /** Redacts what a reader sees of each check. */
  redactChecks(checks: ReadinessCheck[]): ReadinessCheck[];
  failure(name: string, error: unknown, required: boolean, fallback?: string): ReadinessCheck;
}

/** Keeps observed failure categories separate and removes credentials before diagnostics leave the process. */
export class RedactedProbeDiagnostics implements ProbeDiagnostics {
  private readonly secrets: string[];
  private readonly getSecrets: (() => string[]) | undefined;

  constructor(props: z.input<typeof ProbeDiagnosticsPropsSchema>) {
    const { env, secrets, getSecrets } = ProbeDiagnosticsPropsSchema.parse({
      ...props,
      env: props.env === undefined ? undefined : { ...props.env },
    });
    const named = Object.entries(env)
      .filter(([key]) => /token|secret|password|api[_-]?key|credential/i.test(key))
      .map(([, value]) => value);
    this.secrets = [...named, ...secrets].filter((value) => value !== undefined);
    this.getSecrets = getSecrets;
  }

  /** Known secrets go first, so that a pattern can't cut one in two and leave its tail readable. */
  redact(text: string): string {
    const secrets = [...this.secrets, ...(this.getSecrets?.() ?? [])]
      .flatMap((value) => (value.trim() ? [value, encodeURIComponent(value)] : []))
      .sort((a, b) => b.length - a.length);
    const withoutSecrets = secrets.reduce((result, secret) => result.replaceAll(secret, "[REDACTED]"), text);

    return withoutSecrets
      .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, "$1[REDACTED]@")
      .replace(/\b(Bearer|Basic)\s+[^\s,'";]+/gi, "$1 [REDACTED]")
      .replace(/([?&](?:token|access_token|api_key|key|signature)=)[^&#\s]+/gi, "$1[REDACTED]")
      .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[REDACTED]")
      .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED]")
      .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)\b/g, "[REDACTED]");
  }

  redactChecks(checks: ReadinessCheck[]): ReadinessCheck[] {
    return checks.map((check) => ({
      ...check,
      detail: this.redact(check.detail),
      ...(check.remedy === undefined ? {} : { remedy: this.redact(check.remedy) }),
    }));
  }

  failure(name: string, error: unknown, required: boolean, fallback = "UNKNOWN"): ReadinessCheck {
    const parsed = ErrorFactsSchema.safeParse(error);
    const facts = parsed.success ? parsed.data : {};
    const cause = ErrorFactsSchema.safeParse(facts.cause);
    const code = facts.code ?? (cause.success ? cause.data.code : undefined);
    const status = facts.status ?? facts.statusCode;
    const raw = facts.stderr?.trim() || facts.message || String(error);
    let category = fallback;
    if (code === "ENOENT")
      category = name.startsWith("local:") ? "PATH_UNAVAILABLE" : "MISSING_TOOL";
    else if (
      facts.killed ||
      facts.name === "TimeoutError" ||
      code === "ETIMEDOUT" ||
      /timed? out/i.test(raw)
    )
      category = "TIMEOUT";
    else if (
      status === 401 ||
      /HTTP 401|bad credentials|authentication failed|not logged in|could not read Username|Permission denied \(publickey\)/i.test(
        raw,
      )
    )
      category = "AUTHENTICATION";
    else if (
      code === "EACCES" ||
      code === "EPERM" ||
      status === 403 ||
      /HTTP 403|operation not permitted|permission denied|sandbox.*denied/i.test(raw)
    )
      category = "PERMISSION_DENIED";
    else if (
      ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ECONNRESET"].includes(String(code)) ||
      (status !== undefined && status >= 500) ||
      /connection refused|could not resolve|network is unreachable|failed to connect|fetch failed|HTTP 5\d\d/i.test(
        raw,
      )
    )
      category = "NETWORK";
    const remedies: Record<string, string> = {
      MISSING_TOOL: "Install the missing executable and make it available on this invocation PATH.",
      PATH_UNAVAILABLE:
        "Resolve the intended existing filesystem path before relying on write access.",
      TIMEOUT:
        "Check service connectivity or a stalled credential helper, then rerun the bounded probe.",
      AUTHENTICATION:
        "Authenticate the relevant account through its supported login or credential setup, then rerun.",
      PERMISSION_DENIED:
        "Inspect the named account or host policy denial and use its normal scoped approval/setup path.",
      NETWORK:
        "Check DNS, routing and service availability. A connection failure alone does not establish sandbox denial.",
      UNKNOWN: "Inspect the operation and establish the missing capability before relying on it.",
    };
    return {
      name,
      ok: false,
      required,
      code: category,
      detail: category === "MISSING_TOOL" ? "not installed" : this.redact(raw),
      remedy: remedies[category] ?? remedies.UNKNOWN,
    };
  }
}
