import { realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";
import { PullRequestTemplateSchema } from "../git/pr-template/pr-template.js";
import { SemanticTypeSchema } from "../git/semantic-types.js";
import { FindingRecordSchema } from "../code-review/review.schema.js";
import { AttributionStripper } from "../shared/attribution-stripper/attribution-stripper.js";
import { MergePolicyEvaluator } from "../pr/merge-policy/merge-policy-evaluator.js";
import { MergeDecisionSchema, MergePolicySchema, type MergeDecision, type MergePolicy } from "../pr/merge-policy/merge-policy.schema.js";
import { RepositoryMergePolicySource, type LoadedMergePolicy, type MergePolicySource } from "../pr/merge-policy/repository-merge-policy-source.js";
import type { PullRequestHost } from "../pr/pull-request-host/pull-request-host.js";
import { ThreadResolutionPolicy } from "../pr/thread-resolution/thread-resolution-policy.js";
import { TrackerTicketLifecycleAdvancer, type TicketLifecycleAdvancer } from "../tasks/ticket-lifecycle/ticket-lifecycle-advancer.js";
import { TicketAdvanceResultSchema, type TicketAdvanceResult, type TicketLifecycleEvent } from "../tasks/ticket-lifecycle/ticket-lifecycle.schema.js";
import type { OperationDescriptor } from "./operation-registry.js";
import type { OperationEffect } from "./operation.schema.js";
import { PullRequestAttachmentPathError, ReviewThreadNotFoundError } from "./pr-operation-errors.js";
import { PrUpdateBranchResultSchema } from "./pr-update-branch-result.schema.js";
import { pullRequestText } from "./pull-request-text.js";
import { UnsentAttachmentSchema } from "./unsent-attachment.schema.js";
import type { GitIdentity } from "../git/git-identity/git-identity.schema.js";

const propsSchema = z.strictObject({
  cwd: z.string().min(1),
  getHost: z.custom<() => PullRequestHost>((value) => typeof value === "function"),
  getMergePolicySource: z
    .custom<(defaultBranch: string) => MergePolicySource>((value) => typeof value === "function")
    .optional(),
  getMergeCoAuthor: z
    .custom<() => GitIdentity | undefined>((value) => typeof value === "function")
    .optional()
    .describe("The co-author to credit on a squash or merge commit; without it, or when it returns nothing, the merge carries no co-author line."),
  getAdvancer: z
    .custom<() => TicketLifecycleAdvancer>((value) => typeof value === "function")
    .optional()
    .describe("Moves the linked ticket when a PR opens or merges; without it the ticket stays where it is."),
});
const attributionStripper = new AttributionStripper();

/** Text that must say something once attribution is removed; the minimum length is what the input's JSON schema publishes. */
const requiredText = z
  .string()
  .refine((text) => pullRequestText.withoutAttribution(text) !== "", { abort: true, error: (issue) => pullRequestText.emptyReason(String(issue.input)) })
  .overwrite((text) => pullRequestText.withoutAttribution(text))
  .min(1);

const createInput = z.strictObject({
  type: SemanticTypeSchema,
  scope: z.string().min(1),
  description: requiredText,
  why: requiredText,
  what: z.array(requiredText.max(256)).min(1).max(5),
  ots: requiredText.optional(),
  base: z.string().min(1),
  head: z.string().min(1),
  ticketId: z.string().min(1).optional(),
  ticketUrl: z.url().optional(),
  closes: z.array(z.string().min(1)).default([]),
  reviewer: z.array(z.string()).default([]),
  label: z.array(z.string()).default([]),
  attach: z.array(z.string()).default([]),
});
const commentInput = z
  .strictObject({
    number: z.number().int().positive(),
    body: z.string(),
    attach: z.array(z.string()).default([]),
  })
  .superRefine((input, context) => {
    if (input.attach.length > 0 || pullRequestText.withoutAttribution(input.body) !== "") return;
    context.addIssue({ code: "custom", message: pullRequestText.emptyReason(input.body), path: ["body"] });
  })
  .overwrite((input) => ({ ...input, body: pullRequestText.withoutAttribution(input.body) }));
const editInput = z
  .strictObject({
    number: z.number().int().positive(),
    title: requiredText.trim().optional(),
    body: requiredText.optional(),
  })
  .refine((input) => input.title !== undefined || input.body !== undefined, { message: "give a title, a body or both" });
const editResultSchema = z.object({ number: z.number().int().positive(), url: z.string() });
const listInput = z.strictObject({ ticket: z.array(z.string().min(1)).min(1) });
const reviewInput = z.strictObject({
  number: z.number().int().positive(),
  reviewer: z.array(z.string().min(1)).min(1),
});
const threadsInput = z.strictObject({
  number: z.number().int().positive(),
  trustedAuthors: z.array(z.string().min(1)).default([]),
});
const threadReplyInput = z.strictObject({
  threadId: z.string().min(1),
  body: requiredText,
});
const threadReplyResultSchema = z.strictObject({ id: z.string(), url: z.string() });
const threadResolveInput = z.strictObject({
  number: z.number().int().positive(),
  threadId: z.string().min(1),
  trustedAuthors: z.array(z.string().min(1)).default([]),
  requested: z.boolean().default(false).describe("A person asked for this thread to be resolved, so the resolution rules do not apply."),
});
const threadResolveResultSchema = z.strictObject({
  threadId: z.string(),
  url: z.string().nullable(),
  outcome: z.enum(["resolved", "already-resolved", "refused"]),
  reason: z.string().nullable().describe("Why the thread was left open; null unless refused."),
});
const threadCommentSchema = z.strictObject({
  id: z.string(),
  url: z.string(),
  authorLogin: z.string(),
  authorType: z.enum(["User", "Bot"]),
  body: z.string(),
  createdAt: z.string(),
  viewerDidAuthor: z.boolean(),
});
const reviewThreadSchema = z.strictObject({
  id: z.string(),
  path: z.string(),
  line: z.number().nullable(),
  originalLine: z.number().nullable(),
  isResolved: z.boolean(),
  isOutdated: z.boolean(),
  commentsTruncated: z.boolean(),
  comments: z.array(threadCommentSchema),
  finding: FindingRecordSchema.nullable(),
  markerError: z.string().nullable(),
});
const pullRequestThreadsSchema = z.strictObject({
  pullRequest: z.strictObject({
    number: z.number(),
    url: z.string(),
    title: z.string(),
    body: z.string(),
    headRefName: z.string(),
    headRefOid: z.string(),
    baseRefName: z.string(),
    authorLogin: z.string(),
  }),
  threads: z.array(reviewThreadSchema),
});
const mergeStatusInput = z.strictObject({ number: z.number().int().positive() });
const mergeInput = mergeStatusInput.extend({ ticketId: z.string().min(1).optional() });
const mergePolicySummarySchema = z.strictObject({
  mode: z.enum(["never", "when-ready"]),
  method: z.enum(["squash", "merge", "rebase"]),
  reviewer: z.string().nullable(),
});
const mergeStatusSchema = z.strictObject({
  number: z.number().int().positive(),
  decision: MergeDecisionSchema,
  policy: mergePolicySummarySchema,
  warning: z.string().nullable().describe("Set when the policy file could not be trusted and merging fell back to disabled."),
});
const mergeResultSchema = mergeStatusSchema.extend({
  result: z
    .enum(["merged", "queued", "auto-merge-enabled"])
    .nullable()
    .describe("Where the merge landed, read from the pull request after the call; null when blocked and nothing was merged."),
  ticket: TicketAdvanceResultSchema.optional().describe("The linked ticket's move, present when a ticket id was given and the PR merged."),
  ticketWarning: z.string().optional().describe("Set when the PR merged but the linked ticket did not move."),
});
const createdSchema = z.object({
  number: z.number().int().positive(),
  url: z.string().url(),
  ticket: TicketAdvanceResultSchema.optional().describe("The linked ticket's move to in review, present when a ticket id was given."),
  warning: z.string().optional(),
  unsentAttachments: z
    .array(UnsentAttachmentSchema)
    .optional()
    .describe("Attachments the pull request was opened without, each with the reason it could not be sent."),
});
const commentResultSchema = z.object({ url: z.string() });
const openPullRequestSchema = z.object({
  ticket: z.string(),
  number: z.number(),
  url: z.string(),
  headRefName: z.string(),
  baseRefName: z.string(),
  title: z.string(),
});
const rerunReviewResultSchema = z.object({
  number: z.number().int().positive(),
  headSha: z.string(),
  runId: z.number().int().positive(),
  checkName: z.string(),
  attempt: z.number().int().positive(),
});
const reviewerResultSchema = z.object({
  number: z.number().int().positive(),
  requested: z.array(z.string()),
  failed: z.array(z.object({ login: z.string(), error: z.string() })),
});

type PartialOr<TOutput> = TOutput | { status: "partial"; data: TOutput; error: { name: string; message: string } };

export interface PrOperations {
  operations(): OperationDescriptor[];
}

/** Shares pull-request behavior between CLI and operation transports, binding file access to launch cwd. */
export class DefaultPrOperations implements PrOperations {
  private readonly cwd: string;
  private readonly launchRoot: string;
  private readonly launchDevice: number;
  private readonly launchInode: number;
  private readonly getHost: () => PullRequestHost;
  private readonly getMergePolicySource: (defaultBranch: string) => MergePolicySource;
  private readonly evaluator = new MergePolicyEvaluator();
  private readonly threadResolution = new ThreadResolutionPolicy();
  private readonly getAdvancer: (() => TicketLifecycleAdvancer) | undefined;
  private readonly getMergeCoAuthor: (() => GitIdentity | undefined) | undefined;

  constructor(props: z.input<typeof propsSchema>) {
    const parsed = propsSchema.parse(props);
    this.cwd = resolve(parsed.cwd);
    this.launchRoot = realpathSync(this.cwd);
    const launchStat = statSync(this.launchRoot);
    this.launchDevice = launchStat.dev;
    this.launchInode = launchStat.ino;
    this.getHost = parsed.getHost;
    this.getAdvancer = parsed.getAdvancer;
    this.getMergeCoAuthor = parsed.getMergeCoAuthor;
    this.getMergePolicySource =
      parsed.getMergePolicySource ??
      ((defaultBranch) => new RepositoryMergePolicySource({ cwd: this.cwd, defaultBranch }));
  }

  operations(): OperationDescriptor[] {
    const effects: OperationEffect[] = ["write", "network", "process"];
    return [
      this.descriptor("pr-create", "Create a pull request from the validated PR template.", ["write", "network", "process"], ["pr", "create"], createInput, createdSchema, async (input) => {
        const template = PullRequestTemplateSchema.parse({
          type: input.type,
          scope: input.scope,
          description: input.description,
          whyWasItChanged: input.why,
          whatWasChanged: input.what,
          baseBranch: input.base,
          headBranch: input.head,
          ...(input.ots === undefined ? {} : { otsMaterials: input.ots }),
          ...(input.ticketId === undefined ? {} : { ticketId: input.ticketId }),
          ...(input.ticketUrl === undefined ? {} : { ticketUrl: input.ticketUrl }),
          closes: input.closes.map((issue) => (/^\d+$/.test(issue) ? `#${issue}` : issue)),
          reviewers: input.reviewer,
          labels: input.label,
        });
        this.validateAttachments(input.attach);
        const created = await this.getHost().createPullRequest(template, { attach: input.attach });
        const ticket = input.ticketId === undefined ? undefined : await this.advanceTicket(input.ticketId, "pr-opened");
        const data = {
          ...created,
          ...(ticket === undefined ? {} : { ticket }),
          ...(ticket?.outcome === "failed" ? { warning: `PR opened but ticket ${input.ticketId} did not move to in review: ${ticket.reason ?? "unknown error"}` } : {}),
        };
        const unsent = created.unsentAttachments ?? [];
        if (unsent.length === 0) return data;
        return {
          status: "partial" as const,
          data,
          error: {
            name: "AttachmentsNotSent",
            message: `PR opened without ${unsent.length} attachment(s): ${unsent.map(({ attachment, reason }) => `${attachment} (${reason})`).join("; ")}`,
          },
        };
      }),
      this.descriptor("pr-comment", "Post a comment on a pull request.", effects, ["pr", "comment"], commentInput, commentResultSchema, (input) => {
        this.validateAttachments(input.attach);
        return this.getHost().commentOnPullRequest(input.number, input.body, { attach: input.attach });
      }),
      this.descriptor("pr-edit", "Replace a pull request's title or body.", effects, ["pr", "edit"], editInput, editResultSchema, (input) =>
        this.getHost().editPullRequest(input.number, {
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.body === undefined ? {} : { body: input.body }),
        }),
      ),
      this.descriptor("pr-list", "List open pull requests matched to ticket identifiers.", ["read", "network", "process"], ["pr", "list"], listInput, z.array(openPullRequestSchema), (input) => this.getHost().listOpenPullRequestsForTickets(input.ticket)),
      this.descriptor("pr-threads", "List a pull request's review threads with trusted finding markers.", ["read", "network", "process"], ["pr", "threads"], threadsInput, pullRequestThreadsSchema, (input) => this.getHost().listReviewThreads(input.number, { trustedAuthors: input.trustedAuthors })),
      this.descriptor("pr-thread-reply", "Reply in an existing pull request review thread.", ["write", "network", "process"], ["pr", "thread-reply"], threadReplyInput, threadReplyResultSchema, (input) => this.getHost().replyToReviewThread(input.threadId, input.body)),
      this.descriptor("pr-thread-resolve", "Resolve an answered, non-blocking review thread, or one a person asked to resolve.", effects, ["pr", "thread-resolve"], threadResolveInput, threadResolveResultSchema, async (input) => {
        const host = this.getHost();
        const { threads } = await host.listReviewThreads(input.number, { trustedAuthors: input.trustedAuthors });
        const thread = threads.find(({ id }) => id === input.threadId);
        if (thread === undefined) throw new ReviewThreadNotFoundError(`pull request #${input.number} has no review thread ${input.threadId}`);

        const data = { threadId: thread.id, url: thread.comments[0]?.url ?? null, reason: null };
        if (thread.isResolved) return { ...data, outcome: "already-resolved" as const };

        const reason = input.requested ? null : this.threadResolution.refusal(thread);
        if (reason !== null) {
          return {
            status: "partial" as const,
            data: { ...data, outcome: "refused" as const, reason },
            error: { name: "ThreadResolutionRefused", message: `thread left open: ${reason}` },
          };
        }

        await host.resolveReviewThread(thread.id);
        return { ...data, outcome: "resolved" as const };
      }),
      this.descriptor("pr-request-review", "Request reviewers for a pull request and preserve each outcome.", effects, ["pr", "request-review"], reviewInput, reviewerResultSchema, async (input) => {
        const result = await this.getHost().requestReviewers(input.number, input.reviewer);
        if (result.failed.length > 0) {
          return {
            status: "partial" as const,
            data: result,
            error: {
              name: "ReviewerRequestPartialFailure",
              message: `reviewer request failed for: ${result.failed.map(({ login }) => login).join(", ")}`,
            },
          };
        }
        return result;
      }),
      this.descriptor("pr-rerun-review", "Re-run the reviewer's workflow run on a pull request's head commit.", effects, ["pr", "rerun-review"], mergeStatusInput, rerunReviewResultSchema, async (input) => {
        const defaultBranch = await this.getHost().defaultBranch();
        const { policy } = await this.getMergePolicySource(defaultBranch).read({ refresh: false });
        return this.getHost().rerunReview(input.number, { reviewer: policy.reviewer });
      }),
      this.descriptor("pr-merge-status", "Print the merge policy decision for a pull request without merging.", ["read", "network", "process"], ["pr", "merge-status"], mergeStatusInput, mergeStatusSchema, async (input) => {
        const { decision, ...status } = await this.evaluate(input.number, false);
        return { number: input.number, decision, ...status };
      }),
      this.descriptor("pr-update-branch", "Ask GitHub to merge the base branch into a pull request's branch, pinned to the current head.", effects, ["pr", "update-branch"], mergeStatusInput, PrUpdateBranchResultSchema, async (input) => {
        const host = this.getHost();
        const { headSha } = await host.pullRequestSignals(input.number, {});
        const { status, message } = await host.updateBranch(input.number, headSha);
        const data = { number: input.number, expectedHeadSha: headSha, status, message };
        if (status === "accepted") return data;
        return { status: "partial" as const, data, error: { name: "UpdateBranchRejected", message } };
      }),
      this.descriptor("pr-merge", "Merge a pull request only when the repository merge policy says ready, pinned to the evaluated head.", effects, ["pr", "merge"], mergeInput, mergeResultSchema, async (input) => {
        const evaluated = await this.evaluate(input.number, true);
        const { decision } = evaluated;
        const base = { number: input.number, ...evaluated };
        if (decision.status === "blocked") {
          return {
            status: "partial" as const,
            data: { ...base, result: null },
            error: {
              name: "MergeBlocked",
              message: `merge blocked: ${decision.reasons.map(({ code }) => code).join(", ")}`,
            },
          };
        }
        const body = await this.mergeBody(input.number, decision.method);
        const result = await this.getHost().mergePullRequest(input.number, {
          method: decision.method,
          expectedHeadOid: decision.headSha,
          deleteBranch: decision.deleteBranch,
          ...(body === undefined ? {} : { body }),
        });
        if (result !== "merged" || input.ticketId === undefined) return { ...base, result };
        const ticket = await this.advanceTicket(input.ticketId, "merged");
        if (ticket === undefined) return { ...base, result };
        return {
          ...base,
          result,
          ticket,
          ...(ticket.outcome === "failed" ? { ticketWarning: `PR merged but ticket ${input.ticketId} did not move: ${ticket.reason ?? "unknown error"}` } : {}),
        };
      }),
    ];
  }

  private async mergeBody(number: number, method: MergePolicy["method"]): Promise<string | undefined> {
    if (method === "rebase") return undefined;
    const coAuthor = this.getMergeCoAuthor?.();
    if (coAuthor === undefined) return undefined;
    const host = this.getHost();
    const commits = await host.commits(number);
    const headlines = commits.map((commit) => commit.headline);
    const bodies = commits.map((commit) => commit.body);
    const configured = `Co-authored-by: ${coAuthor.name} <${coAuthor.email}>`;
    const trailers = this.carriedCoAuthors(bodies, coAuthor.email);
    return [...headlines.map((headline) => `* ${headline}`), "", ...trailers, configured].join("\n");
  }

  private carriedCoAuthors(bodies: readonly string[], configuredEmail: string): string[] {
    const seen = new Set([configuredEmail.toLowerCase()]);
    const carried: string[] = [];
    for (const line of bodies.flatMap((body) => body.split(/\r?\n/))) {
      const email = /^\s*co-authored-by:[^<]*<([^<>\s]+)>\s*$/i.exec(line)?.[1]?.toLowerCase();
      if (email === undefined || seen.has(email) || attributionStripper.isAttribution(line)) continue;
      seen.add(email);
      carried.push(line.trim());
    }
    return carried;
  }

  private async advanceTicket(id: string, event: TicketLifecycleEvent): Promise<TicketAdvanceResult | undefined> {
    if (this.getAdvancer === undefined) return undefined;
    try {
      return await this.getAdvancer().advance(id, event);
    } catch (error) {
      return TrackerTicketLifecycleAdvancer.failed(id, event, error);
    }
  }

  private async evaluate(
    number: number,
    refresh: boolean,
  ): Promise<{ decision: MergeDecision; policy: { mode: MergePolicy["mode"]; method: MergePolicy["method"]; reviewer: string | null }; warning: string | null }> {
    const host = this.getHost();
    const defaultBranch = await host.defaultBranch();
    const source = this.getMergePolicySource(defaultBranch);
    const loaded = await source.read({ refresh });
    const signals = await host.pullRequestSignals(number, { reviewer: loaded.policy.reviewer });
    const { policy, warning } = await this.pinToPullRequestRepository(source, signals.url, loaded);
    return {
      decision: this.evaluator.evaluate(policy, signals),
      policy: { mode: policy.mode, method: policy.method, reviewer: policy.reviewer ?? null },
      warning,
    };
  }

  /** A policy read from a different repository than the PR's (a fork as `origin`, say) cannot authorize the merge. */
  private async pinToPullRequestRepository(source: MergePolicySource, pullRequestUrl: string, loaded: LoadedMergePolicy): Promise<LoadedMergePolicy> {
    const target = /^https:\/\/([^/]+\/[^/]+\/[^/]+)\/pull\/\d+/.exec(pullRequestUrl)?.[1]?.toLowerCase() ?? null;
    const origin = await source.originRepository();
    if (target !== null && origin !== null && origin === target) return loaded;
    return {
      policy: MergePolicySchema.parse({ v: 1 }),
      warning: `the origin remote (${origin ?? "unknown"}) is not the pull request's repository (${target ?? "unknown"}); merging is disabled`,
    };
  }

  private descriptor<TInput, TOutput>(
    id: string,
    description: string,
    effects: OperationEffect[],
    path: string[],
    inputSchema: z.ZodType<TInput>,
    outputSchema: z.ZodType<TOutput>,
    handler: (input: TInput) => PartialOr<TOutput> | Promise<PartialOr<TOutput>>,
  ): OperationDescriptor<TInput, TOutput> {
    return { id, description, effects, cli: { path, aliases: [] }, inputSchema, outputSchema, handler };
  }

  private validateAttachments(specs: readonly string[]): void {
    this.requireOriginalLaunchDirectory();
    for (const spec of specs) {
      const split = spec.indexOf("#");
      const pathname = split < 0 ? spec : spec.slice(0, split);
      if (pathname.length === 0 || (split >= 0 && spec.slice(split + 1).length === 0)) {
        throw new PullRequestAttachmentPathError(`Invalid attachment spec: ${spec}`);
      }
      const candidate = isAbsolute(pathname) ? pathname : resolve(this.cwd, pathname);
      let canonical: string;
      try {
        canonical = realpathSync(candidate);
        if (!statSync(canonical).isFile()) throw new Error("not a file");
      } catch {
        throw new PullRequestAttachmentPathError(`Attachment is not a readable file: ${pathname}`);
      }
      const fromRoot = relative(this.launchRoot, canonical);
      if (fromRoot === ".." || fromRoot.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) || isAbsolute(fromRoot)) {
        throw new PullRequestAttachmentPathError(`Attachment must be inside the launch checkout: ${pathname}`);
      }
    }
  }

  private requireOriginalLaunchDirectory(): void {
    try {
      const directory = statSync(this.cwd);
      if (
        realpathSync(this.cwd) !== this.launchRoot ||
        directory.dev !== this.launchDevice ||
        directory.ino !== this.launchInode
      ) {
        throw new Error("replaced");
      }
    } catch {
      throw new PullRequestAttachmentPathError(
        `The launch checkout was moved or replaced: ${this.cwd}`,
      );
    }
  }
}
