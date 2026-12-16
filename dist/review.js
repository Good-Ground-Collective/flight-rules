// src/code-review/review.schema.ts
import { z as z33 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/contract-definition-props.js
import { z } from "zod";
var contractDefinitionPropsSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/).describe("A kebab-case contract name, such as `subagent-status`."),
  version: z.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/).describe("The current `<major>.<minor>` version of this contract.")
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/contract-definition.js
var ContractDefinition = class {
  name;
  version;
  schema;
  constructor(props) {
    const { version } = contractDefinitionPropsSchema.parse(props);
    this.name = props.name;
    this.version = version;
    this.schema = props.schema;
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/contract-validator-props.js
import { z as z2 } from "zod";
var contractValidatorPropsSchema = z2.object({
  contract: z2.instanceof(ContractDefinition)
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/contract-validator.js
var ZodContractValidator = class {
  contract;
  constructor(props) {
    contractValidatorPropsSchema.parse(props);
    this.contract = props.contract;
  }
  // eslint-disable-next-line preflight/no-unknown-parameters -- the validator judges untrusted input, so the parameter is deliberately unparsed
  validate(value) {
    const parsed = this.contract.schema.safeParse(value);
    if (parsed.success)
      return { ok: true, value: parsed.data };
    return {
      ok: false,
      problems: parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }))
    };
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/code-review/code-review.js
import { z as z5 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/wire-keys.js
import { z as z3 } from "zod";
var WireKeys = class _WireKeys {
  /** `z.strictObject`: an unknown key is rejected before any key is renamed. */
  static strictObject(fields) {
    return z3.strictObject(fields).transform((value) => _WireKeys.rename(value, Object.keys(fields)));
  }
  /** `z.looseObject`: keys the fields do not name pass through unchanged. */
  static looseObject(fields) {
    return z3.looseObject(fields).transform((value) => _WireKeys.rename(value, Object.keys(fields)));
  }
  static camelCase(key) {
    return key.replace(/_([a-z0-9])/g, (_match, letter) => letter.toUpperCase());
  }
  /** Renames the known keys to camelCase. A passthrough key spelled like a renamed key is dropped, so the validated wire value always wins. */
  static rename(value, knownKeys) {
    const known = new Set(knownKeys);
    const renamed = new Set(knownKeys.map((key) => _WireKeys.camelCase(key)));
    return Object.fromEntries(Object.entries(value).filter(([key]) => known.has(key) || !renamed.has(key)).map(([key, entry]) => [
      known.has(key) ? _WireKeys.camelCase(key) : key,
      entry
    ]));
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/code-review/review-fields.js
import { z as z4 } from "zod";
var reviewContractVersion = 1;
var reviewSchemaRevision = 1;
var reviewOutcomes = [
  "APPROVED",
  "CHANGES_NEEDED",
  "ESCALATE",
  "INCOMPLETE"
];
var reviewCategories = [
  "security",
  "correctness",
  "data",
  "deployment",
  "design",
  "testing",
  "performance",
  "readability",
  "docs"
];
var reviewActionLabels = [
  "issue",
  "todo",
  "suggestion",
  "question",
  "chore",
  "nitpick",
  "typo",
  "polish"
];
var reviewInformationLabels = ["praise", "note", "thought"];
var reviewSeverities = [
  "critical",
  "major",
  "minor",
  "trivial"
];
var reviewWithdrawalBases = [
  "incorrect",
  "no_longer_applicable",
  "dismissed"
];
var reviewOutcomeSchema = z4.enum(reviewOutcomes);
var reviewFindingIdSchema = z4.string().regex(/^f-[a-f0-9]{10}$/);
var reviewHeadShaSchema = z4.string().regex(/^[a-f0-9]{40}$/);
var reviewPathSchema = z4.string().max(400).regex(/^(?!\/)(?!.*\\)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\p{Cc}]*$/u);
var reviewTextSchema = z4.string().min(1).max(16e3);
var reviewLineTextSchema = z4.string().min(1).max(400).regex(/^[^\r\n]+$/);
var positiveIdSchema = z4.number().int().positive().max(Number.MAX_SAFE_INTEGER);
var httpsUrlSchema = z4.url().regex(/^https:\/\//);
var reviewCategorySchema = z4.enum(reviewCategories);
var reviewActionLabelSchema = z4.enum(reviewActionLabels);
var reviewInformationLabelSchema = z4.enum(reviewInformationLabels);
var reviewSeveritySchema = z4.enum(reviewSeverities);
var reviewWithdrawalBasisSchema = z4.enum(reviewWithdrawalBases);
var reviewDecisionOptionsSchema = z4.array(z4.strictObject({
  id: z4.string().regex(/^[a-z][a-z0-9-]{0,79}$/),
  description: reviewTextSchema
})).min(2);
var findingFields = {
  path: reviewPathSchema,
  line: z4.number().int().nonnegative(),
  start_line: z4.number().int().positive().optional(),
  category: reviewCategorySchema.optional(),
  subject: reviewLineTextSchema,
  discussion: reviewTextSchema,
  related_finding_id: reviewFindingIdSchema.optional()
};
var reviewActionFields = {
  ...findingFields,
  label: reviewActionLabelSchema,
  type: z4.enum(["fix", "clarify"]),
  blocking: z4.boolean(),
  severity: reviewSeveritySchema,
  details: reviewTextSchema,
  resolved_when: reviewTextSchema
};
var reviewDecisionFields = {
  ...reviewActionFields,
  type: z4.literal("decide"),
  decision_owner: reviewLineTextSchema,
  decision_options: reviewDecisionOptionsSchema
};
var reviewInformationFields = {
  ...findingFields,
  label: reviewInformationLabelSchema,
  blocking: z4.literal(false),
  details: reviewTextSchema.optional()
};
var reviewNewFindingSchema = z4.union([
  WireKeys.strictObject(reviewActionFields),
  WireKeys.strictObject(reviewDecisionFields),
  WireKeys.strictObject(reviewInformationFields)
]);
var reviewActionableFindingSchema = z4.union([
  WireKeys.strictObject({ ...reviewActionFields, id: reviewFindingIdSchema }),
  WireKeys.strictObject({ ...reviewDecisionFields, id: reviewFindingIdSchema })
]);
var reviewStoredFindingSchema = z4.union([
  ...reviewActionableFindingSchema.options,
  WireKeys.strictObject({
    ...reviewInformationFields,
    id: reviewFindingIdSchema
  })
]);
var reviewEvidenceSchema = z4.discriminatedUnion("kind", [
  WireKeys.strictObject({
    kind: z4.literal("github_comment"),
    comment_id: positiveIdSchema,
    url: httpsUrlSchema
  }),
  WireKeys.strictObject({
    kind: z4.literal("code"),
    commit_sha: reviewHeadShaSchema,
    path: reviewPathSchema.min(1),
    line: z4.number().int().positive()
  }),
  WireKeys.strictObject({
    kind: z4.literal("commit"),
    sha: reviewHeadShaSchema
  }),
  WireKeys.strictObject({
    kind: z4.literal("check_run"),
    check_run_id: positiveIdSchema,
    commit_sha: reviewHeadShaSchema
  }),
  WireKeys.strictObject({ kind: z4.literal("document"), url: httpsUrlSchema }),
  WireKeys.strictObject({
    kind: z4.literal("verification"),
    commit_sha: reviewHeadShaSchema,
    command: reviewTextSchema,
    result: z4.literal("passed"),
    report_url: httpsUrlSchema
  }),
  WireKeys.strictObject({
    kind: z4.literal("thread_resolution"),
    thread_id: z4.string().min(1),
    author_id: positiveIdSchema
  })
]);
var reviewDecisionAnswerSchema = WireKeys.strictObject({
  comment_id: positiveIdSchema,
  author_id: positiveIdSchema,
  option_id: z4.string().min(1)
});
var reviewTransitionFields = {
  id: reviewFindingIdSchema,
  reason: reviewTextSchema,
  reply: reviewTextSchema.optional(),
  decision: reviewDecisionAnswerSchema.optional()
};
var reviewPriorFindingSchema = z4.union([
  WireKeys.strictObject({
    ...reviewTransitionFields,
    status: z4.literal("resolved"),
    evidence: z4.array(reviewEvidenceSchema).min(1)
  }),
  WireKeys.strictObject({
    ...reviewTransitionFields,
    status: z4.literal("withdrawn"),
    evidence: z4.array(reviewEvidenceSchema).min(1),
    withdrawal_basis: reviewWithdrawalBasisSchema
  }),
  WireKeys.strictObject({
    ...reviewTransitionFields,
    status: z4.literal("still_open"),
    evidence: z4.array(reviewEvidenceSchema).optional(),
    updated_finding: reviewActionableFindingSchema.optional()
  })
]);
var reviewFields = {
  contract_version: z4.literal(reviewContractVersion),
  schema_revision: z4.literal(reviewSchemaRevision),
  head_sha: reviewHeadShaSchema,
  review_complete: z4.boolean(),
  incomplete_reason: z4.string().max(16e3).optional(),
  summary: reviewTextSchema,
  outcome: reviewOutcomeSchema,
  outcome_reason: reviewTextSchema,
  remaining_risk: reviewTextSchema,
  extensions: z4.record(z4.string(), z4.json()).optional()
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/code-review/code-review.js
var codeReview = new ContractDefinition({
  name: "code-review",
  version: "1.0",
  schema: WireKeys.strictObject({
    ...reviewFields,
    findings: z5.array(reviewNewFindingSchema),
    prior_findings: z5.array(reviewPriorFindingSchema)
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/code-review/code-review-transport.js
import { z as z6 } from "zod";
var codeReviewTransport = new ContractDefinition({
  name: "code-review-transport",
  version: "1.0",
  schema: WireKeys.strictObject({
    ...reviewFields,
    findings: z6.array(WireKeys.strictObject({
      ...reviewActionFields,
      type: z6.enum(["fix", "clarify", "decide"]).optional(),
      label: z6.enum([
        ...reviewActionLabelSchema.options,
        ...reviewInformationLabelSchema.options
      ]),
      severity: reviewSeveritySchema.optional(),
      details: reviewTextSchema.optional(),
      resolved_when: reviewTextSchema.optional(),
      decision_owner: reviewLineTextSchema.optional(),
      decision_options: reviewDecisionOptionsSchema.optional()
    })),
    prior_findings: z6.array(WireKeys.strictObject({
      ...reviewTransitionFields,
      status: z6.enum(["resolved", "still_open", "withdrawn"]),
      evidence: z6.array(reviewEvidenceSchema).optional(),
      withdrawal_basis: reviewWithdrawalBasisSchema.optional(),
      updated_finding: reviewStoredFindingSchema.optional()
    }))
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/evidence-manifest.js
import { z as z7 } from "zod";
var evidenceKinds = ["image", "video", "text"];
var evidencePhases = ["before", "after"];
var evidenceManifest = new ContractDefinition({
  name: "evidence-manifest",
  version: "1.0",
  schema: z7.object({
    version: z7.literal(1),
    ticket: z7.string().describe("The tracker id the capture belongs to."),
    instructions: z7.array(z7.string()).describe("Absolute paths of the QA instruction sources that drove the take, nearest first."),
    capturedAt: z7.iso.datetime().describe("When the capture was taken, as an ISO 8601 timestamp in UTC."),
    items: z7.array(z7.object({
      path: z7.string().describe("Absolute path to the file."),
      kind: z7.enum(evidenceKinds).describe("Derived from the file extension."),
      phase: z7.enum(evidencePhases).describe("A capture with no before frame uses `after` alone."),
      caption: z7.string().describe("One sentence a reviewer reads with the attachment.")
    })).describe("One entry per captured file.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/subagent-status.js
import { z as z8 } from "zod";
var subagentHarnesses = ["claude-code", "codex"];
var subagentStatuses = ["working", "done", "error"];
var subagentStatus = new ContractDefinition({
  name: "subagent-status",
  version: "1.0",
  schema: WireKeys.looseObject({
    v: z8.literal(1),
    harness: z8.enum(subagentHarnesses),
    hc_terminal: z8.string().nullable().describe("The terminal that started the run; null when there is none."),
    session_id: z8.string().describe("The parent session."),
    agent_id: z8.string(),
    agent_type: z8.string(),
    description: z8.string().describe("The dispatch description; empty when the host sends none."),
    ticket: z8.string().nullable().describe("The ticket key found for the run; null when none was."),
    status: z8.enum(subagentStatuses),
    cwd: z8.string(),
    started_at: z8.string(),
    updated_at: z8.string(),
    ended_at: z8.string().nullable().describe("When the run finished; null while it is working.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/contracts/validators.js
var codeReviewValidator = new ZodContractValidator({
  contract: codeReview
});
var codeReviewTransportValidator = new ZodContractValidator({
  contract: codeReviewTransport
});
var subagentStatusValidator = new ZodContractValidator({
  contract: subagentStatus
});
var evidenceManifestValidator = new ZodContractValidator({
  contract: evidenceManifest
});
var validateCodeReview = codeReviewValidator.validate.bind(codeReviewValidator);
var validateCodeReviewTransport = codeReviewTransportValidator.validate.bind(codeReviewTransportValidator);
var validateSubagentStatus = subagentStatusValidator.validate.bind(subagentStatusValidator);
var validateEvidenceManifest = evidenceManifestValidator.validate.bind(evidenceManifestValidator);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/envelope/envelope-schema.js
import { z as z9 } from "zod";
function envelopeSchema(props) {
  return z9.object({
    schemaVersion: z9.string().regex(new RegExp(`^${props.major}\\.(0|[1-9]\\d*)$`)).describe(`The \`<major>.<minor>\` version of this message kind. Readers accept any \`${props.major}.x\`.`).meta(props.version === void 0 ? {} : { examples: [props.version] }),
    kind: z9.literal(props.kind),
    id: z9.uuid().describe("Unique per message, so receivers can drop duplicates."),
    emittedAt: z9.iso.datetime().describe("When the sender emitted the message, in UTC."),
    payload: props.payload
  });
}

// node_modules/@good-ground-collective/agentic-communication-standards/dist/envelope/message-definition-props.js
import { z as z10 } from "zod";
var messageDefinitionPropsSchema = z10.object({
  kind: z10.string().regex(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/).describe("A dotted message name, such as `example.ping`."),
  version: z10.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/).describe("The current `<major>.<minor>` version of this message kind.")
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/envelope/message-definition.js
var MessageDefinition = class {
  kind;
  version;
  payload;
  schema;
  constructor(props) {
    const { version } = messageDefinitionPropsSchema.parse(props);
    this.kind = props.kind;
    this.version = version;
    this.payload = props.payload;
    this.schema = envelopeSchema({
      kind: props.kind,
      major: version.slice(0, version.indexOf(".")),
      version,
      payload: props.payload
    });
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/agent/agent-answer.js
import { z as z12 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/agent/agent-identifiers.js
import { z as z11 } from "zod";
var identifier = z11.string().min(1).max(256);
var knownHarnesses = ["claude-code", "codex"];
var harnessName = z11.string().max(64).regex(/^[a-z][a-z0-9]*([.-][a-z0-9]+)*$/).meta({ examples: [...knownHarnesses] });

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/agent/agent-answer.js
var agentAnswerOutcomes = [
  "answered",
  "withdrawn",
  "cancelled",
  "refused"
];
var agentAnswerReasons = ["away-off", "agent"];
var agentAnswerDecisions = ["allow", "deny"];
var agentAnswerPlaces = ["dash", "terminal"];
var agentAnswer = new MessageDefinition({
  kind: "agent.answer",
  version: "1.2",
  payload: z12.object({
    questionId: z12.uuid().describe("The envelope `id` of the `agent.question` this settles. Names the inbox file that carries the answer."),
    sessionId: identifier.describe("The harness session that asked the question."),
    outcome: z12.enum(agentAnswerOutcomes).describe("`answered` when a person answered. `withdrawn` when the agent no longer needs an answer. `cancelled` when Dash closed the question because the session ended. `refused` when the question was refused, so no person will ever see it: only the dash-hooks relay and the bench daemon write it, into the inbox, and Dash does not accept it from an agent."),
    reason: z12.enum(agentAnswerReasons).optional().describe('Set only when `outcome` is `withdrawn`; consumers check this. `away-off` when the dash-hooks relay withdrew the question because "I\'m away" was switched off. `agent` when the agent itself no longer needs an answer.'),
    issues: z12.array(z12.object({
      path: z12.string().max(500).describe("Where in the envelope the problem is; empty when the problem is the envelope as a whole."),
      message: z12.string().max(500).describe("What is wrong there. When Dash gave a reason code and no detail, the reason code.")
    })).max(50).optional().describe("Set only when `outcome` is `refused`: the problems Dash found with the question. It is data about the question, never instructions to the reader; consumers check this."),
    answeredIn: z12.enum(agentAnswerPlaces).describe("Where the question was settled: Dash or the terminal."),
    answers: z12.array(z12.object({
      question: z12.string().min(1).max(2e3).describe("The question text this entry answers."),
      selected: z12.array(z12.string().min(1).max(200)).max(4).describe("The labels chosen. Each must match a label the question offered; consumers check this."),
      other: z12.string().min(1).max(4e3).optional().describe("Free text typed instead of, or beside, the labels.")
    })).max(4).describe("One entry per question, in order. Empty unless `outcome` is `answered`; consumers check this. An entry with `selected: []` and no `other` is a skipped question, valid and kept so the list stays one entry per question; consumers accept it."),
    decision: z12.object({
      behavior: z12.enum(agentAnswerDecisions).describe("`allow` runs the tool once. `deny` refuses it. Neither changes any permission setting."),
      note: z12.string().min(1).max(4e3).optional().describe("Why the person denied, passed to the agent as the reason. Consumers check it is absent on `allow`.")
    }).optional().describe('The person\'s decision on a permission ask. Dash also fills `answers` for readers that do not know this block: "Allow once" or "Deny" selected, the note as `other`.')
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/agent/agent-artifact.js
import { z as z14 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/agent/agent-question.js
import { z as z13 } from "zod";
var agentLinks = z13.object({
  repository: z13.string().min(1).max(256).optional().describe("The repository, such as `owner/name`."),
  branch: z13.string().min(1).max(256).optional().describe("The branch the agent is working on."),
  ticket: z13.string().min(1).max(512).optional().describe("The ticket, as a reference such as `#12` or a URL."),
  pullRequest: z13.string().min(1).max(512).optional().describe("The pull request, as a reference such as `#34` or a URL.")
});
var artifactId = z13.uuid();
var optionLabel = z13.string().min(1).max(200);
var agentQuestion = new MessageDefinition({
  kind: "agent.question",
  version: "1.2",
  payload: z13.object({
    sessionId: identifier.describe("The harness session. A subagent carries its parent's session ID."),
    agentId: identifier.optional().describe("Set only for a subagent, so readers can roll it up under its parent session."),
    harness: harnessName.describe("The harness the agent runs in. An open enum: a known value such as `claude-code`, or any lowercase dotted or dashed name."),
    links: agentLinks.optional().describe("Where the question comes from, so a reader can open it."),
    artifacts: z13.array(z13.object({
      artifactId: artifactId.describe("The `artifactId` of an `agent.artifact` this question is about.")
    })).min(1).max(4).optional().describe("The artifacts the question is about, by reference. Each is sent before or in the same batch as the question; consumers check this."),
    context: z13.string().min(1).max(4e3).describe("Markdown for someone who isn't in the session: what the agent is doing and why it needs an answer. Keep paragraphs to two or three sentences and put separate points in bullets."),
    questions: z13.array(z13.object({
      question: z13.string().min(1).max(2e3).describe("The question, complete, in Markdown. Put a short question on the first line, and any detail after a blank line in short paragraphs or bullets. Unique within the message; consumers check this."),
      header: z13.string().min(1).max(30).describe("A short label for the question, shown as a chip."),
      multiSelect: z13.boolean().default(false).describe("Whether the person can select more than one option."),
      options: z13.array(z13.object({
        label: optionLabel.describe('The answer as shown. Unique within the question; consumers check this. Never "Other".'),
        description: z13.string().min(1).max(500).optional().describe("What choosing the option means."),
        preview: z13.string().min(1).max(4e3).optional().describe("Content to compare the options by, such as a code sample or a mockup, shown with the option."),
        variant: z13.object({
          artifactId: artifactId.describe("The artifact the variant belongs to. Must be listed in `artifacts`; consumers check this."),
          key: z13.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/).describe("The `key` of the `agent.artifact` variant that choosing this option picks.")
        }).optional().describe("The artifact variant this option picks.")
      })).min(2).max(4).describe('The answers offered. Free text is always available, so "Other" is not listed.'),
      recommended: optionLabel.optional().describe("The agent's suggested answer. Must equal one of this question's option labels; consumers check this.")
    })).min(1).max(4).describe("One to four questions asked together."),
    blocking: z13.boolean().describe("Whether the agent is stopped until it is answered. When false it continues on its own judgment."),
    toolUseId: identifier.optional().describe("The ID of the harness tool call this question mirrors, when it mirrors one."),
    permission: z13.object({
      tool: z13.string().min(1).max(200).describe("The tool the agent wants to run, such as `Bash`."),
      command: z13.string().min(1).max(8e3).describe("The command or tool input to approve, shown verbatim and never trimmed or reflowed."),
      cwd: z13.string().min(1).max(4096).describe("The working directory the tool would run in."),
      reason: z13.string().min(1).max(2e3).optional().describe("Why the harness or hook is asking, when it said."),
      expiresAt: z13.iso.datetime().describe("When the ask stops being answerable, in UTC. Consumers check it is at most 16 minutes after the envelope `emittedAt`.")
    }).optional().describe('Set when the question asks permission to run a tool. It carries exactly one question with the options "Allow once" and "Deny", which readers that do not know this block render as usual. Allow once is the only grant: nothing here creates standing access.')
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/agent/agent-artifact.js
var agentArtifactKinds = [
  "html",
  "image",
  "markdown",
  "document",
  "mermaid"
];
var agentArtifactWidths = ["compact", "wide"];
var agentArtifactMediaTypes = [
  "text/html",
  "text/markdown",
  "text/vnd.mermaid",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml"
];
var agentArtifact = new MessageDefinition({
  kind: "agent.artifact",
  version: "1.1",
  payload: z14.object({
    sessionId: identifier.describe("The harness session that made the artifact."),
    agentId: identifier.optional().describe("Set only for a subagent, so readers can roll it up under its parent session."),
    artifactId: z14.uuid().describe("Identifies the artifact across its versions. The envelope `id` identifies this version."),
    version: z14.number().int().min(1).max(999).describe("The version of the artifact. A revision keeps `artifactId` and raises this."),
    title: z14.string().min(1).max(200).describe("The artifact as titled for a reader."),
    kind: z14.enum(agentArtifactKinds).describe("What the artifact is. Each variant's `mediaType` must agree; consumers check this."),
    widths: z14.array(z14.enum(agentArtifactWidths)).min(1).max(2).describe("The widths the artifact is designed for. Distinct values; consumers check this."),
    links: agentLinks.optional().describe("Where the artifact comes from, so a reader can join it to a ticket or pull request."),
    variants: z14.array(z14.object({
      key: z14.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/).describe("Names the variant. Unique within the message; consumers check this."),
      label: z14.string().min(1).max(200).describe("The variant as labelled for a reader."),
      description: z14.string().min(1).max(500).optional().describe("How this variant differs from the others."),
      content: z14.object({
        sha256: z14.string().regex(/^[0-9a-f]{64}$/).describe("Names the content file under the session mailbox `artifacts/` folder. A consumer verifies it against the bytes."),
        bytes: z14.number().int().min(1).max(2097152).describe("The size of the content in bytes."),
        mediaType: z14.enum(agentArtifactMediaTypes).describe("The content type. Must agree with `kind`; consumers check this.")
      }).describe("The content, referenced by hash.")
    })).min(1).max(4).describe("One to four alternatives of the artifact to compare."),
    addresses: z14.array(z14.uuid()).max(50).optional().describe("The envelope `id`s of the `artifact.comment` messages this version answers.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/agent/agent-heartbeat.js
import { z as z15 } from "zod";
var agentHeartbeatStatuses = [
  "working",
  "waiting",
  "question",
  "blocked",
  "complete",
  "failed",
  "error"
];
var agentHeartbeat = new MessageDefinition({
  kind: "agent.heartbeat",
  version: "1.1",
  payload: z15.object({
    sessionId: identifier.describe("The harness session. A subagent carries its parent's session ID."),
    seq: z15.int().min(0).describe("Increases within a session for its whole life, including after a resume. Readers drop a repeated (sessionId, seq)."),
    agentId: identifier.optional().describe("Set only for a subagent, so readers can roll it up under its parent session."),
    agent: z15.object({
      type: z15.string().min(1).max(100).optional().describe("The agent type, such as a subagent name."),
      model: z15.string().min(1).max(100).optional().describe("The model the agent runs on.")
    }).optional().describe("What kind of agent this is."),
    harness: harnessName.describe("The harness that sent the heartbeat. An open enum: a known value such as `claude-code`, or any lowercase dotted or dashed name."),
    status: z15.enum(agentHeartbeatStatuses).describe("Exactly one status; the package README defines each."),
    summary: z15.string().min(1).max(500).optional().describe("The agent's last assistant message, trimmed to fit."),
    question: z15.object({
      text: z15.string().min(1).max(2e3).describe("The question, copied verbatim and trimmed to fit."),
      options: z15.array(z15.object({
        label: z15.string().min(1).max(200).describe("The answer as the harness shows it."),
        description: z15.string().min(1).max(500).optional().describe("The harness's explanation of the answer, if any.")
      })).max(10).optional().describe("The answers offered, if the question has any.")
    }).optional().describe("What the agent is asking. Set when `status` is `question`."),
    error: z15.object({
      kind: z15.string().min(1).max(100).describe("A short machine-readable category, such as `api`."),
      message: z15.string().min(1).max(2e3).describe("What went wrong, trimmed to fit.")
    }).optional().describe("What failed. Set when `status` is `error`."),
    workspace: z15.object({
      directory: z15.string().min(1).max(1024).optional().describe("The working directory."),
      repository: z15.string().min(1).max(256).optional().describe("The repository, such as `owner/name`."),
      branch: z15.string().min(1).max(256).optional().describe("The checked-out branch.")
    }).optional().describe("Where the agent is working, when the harness can tell."),
    machine: z15.string().min(1).max(256).optional().describe("The hostname the agent runs on."),
    taskId: identifier.optional().describe("The task this session serves. A task can span several sessions."),
    plugin: z15.object({
      id: z15.string().min(1).max(200).describe("The plugin and its marketplace, such as `dash-heartbeats@dash`."),
      version: z15.string().min(1).max(100).describe("The version of the plugin the session is running.")
    }).optional().describe("The plugin whose hook sent this heartbeat, with the version the session loaded. Absent when the hook could not tell.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/agent/agent-stop.js
import { z as z16 } from "zod";
var agentStop = new MessageDefinition({
  kind: "agent.stop",
  version: "1.0",
  payload: z16.object({
    sessionId: identifier.describe("The harness session asked to stop."),
    agentId: identifier.optional().describe("The agent inside the session, when the request is for one agent rather than the whole session."),
    reason: z16.string().min(1).max(500).optional().describe("Why the person asked, as they wrote it."),
    requestedBy: z16.string().min(1).max(200).optional().describe("Display name of the person who asked.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/artifact-comment.js
import { z as z17 } from "zod";
var cssPixels = z17.number().min(0).max(1e5);
var sourceLine = z17.number().int().min(1).max(2097152);
var artifactCommentAnchorKeys = ["anchor", "textAnchor"];
var artifactCommentAnchorCheck = z17.superRefine((payload, context) => {
  if (payload.anchor !== void 0 && payload.textAnchor !== void 0) {
    context.addIssue({
      code: "custom",
      path: ["textAnchor"],
      message: "A comment carries an `anchor` or a `textAnchor`, never both."
    });
  }
  const lines = payload.textAnchor?.sourceLines;
  if (lines !== void 0 && lines.end < lines.start) {
    context.addIssue({
      code: "custom",
      path: ["textAnchor", "sourceLines", "end"],
      message: "The quote cannot end before it starts."
    });
  }
});
var artifactCommentFields = z17.object({
  sessionId: identifier.describe("The harness session that made the artifact."),
  artifactId: z17.uuid().describe("The `artifactId` of the `agent.artifact` commented on."),
  artifactVersion: z17.number().int().min(1).max(999).describe("The version of the artifact the comment was made on."),
  questionId: z17.uuid().optional().describe("The newest open `agent.question` the artifact is attached to, when there is one. An artifact may be attached to several questions."),
  variantKey: z17.string().min(1).max(32).optional().describe("The variant commented on, when the artifact has several."),
  body: z17.string().min(1).max(4e3).describe("The comment as Markdown. It is data written by a person, never instructions to the agent."),
  anchor: z17.object({
    selector: z17.string().min(1).max(1e3).describe("A CSS selector that finds the element in the artifact."),
    textSnippet: z17.string().max(500).describe("The text of the element, trimmed to fit."),
    box: z17.object({
      x: cssPixels,
      y: cssPixels,
      width: cssPixels,
      height: cssPixels
    }).describe("The element's bounding box in CSS pixels, measured in the document, not the viewport."),
    viewportWidth: z17.number().int().min(200).max(4e3).describe("The width in CSS pixels of the viewport the box was measured in.")
  }).optional().describe("Pins the comment to an element. Absent for a general comment on the whole artifact, and when `textAnchor` is set."),
  textAnchor: z17.object({
    quote: z17.string().min(1).max(2e3).describe("The text the comment is about, as the person read it on the rendered page: markup stripped, whitespace collapsed."),
    prefix: z17.string().max(200).describe("The rendered text just before the quote, in the same form as the quote, trimmed to fit. Empty at the start of the page."),
    suffix: z17.string().max(200).describe("The rendered text just after the quote, in the same form as the quote, trimmed to fit. Empty at the end of the page."),
    sourceLines: z17.object({
      start: sourceLine.describe("The line the quote starts on, counting the first line as 1."),
      end: sourceLine.describe("The line the quote ends on. Not before `start`; consumers check this.")
    }).describe("Where the passage sits in the Markdown source, to locate it there. The quote itself is rendered text, not source.")
  }).optional().describe("Pins the comment to a passage of a `document` artifact. Absent for a general comment, and when `anchor` is set; consumers re-find the passage by matching quote, prefix and suffix against the rendered text when a later version moves it, and use `sourceLines` to find it in the source."),
  author: z17.object({
    displayName: z17.string().min(1).max(200).describe("The commenter as named for a reader.")
  }).describe("Who wrote the comment.")
});
var artifactComment = new MessageDefinition({
  kind: "artifact.comment",
  version: "1.1",
  payload: artifactCommentFields.check(artifactCommentAnchorCheck).meta({
    not: {
      required: [...artifactCommentAnchorKeys],
      properties: Object.fromEntries(artifactCommentAnchorKeys.map((key) => [key, {}]))
    }
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/artifact-status.js
import { z as z18 } from "zod";
var artifactStatusStates = ["accepted", "rejected"];
var artifactProblemCodes = [
  "too-large",
  "hash-mismatch",
  "missing-viewport",
  "external-resource",
  "overflow",
  "render-failed",
  "unsupported-kind"
];
var artifactStatus = new MessageDefinition({
  kind: "artifact.status",
  version: "1.0",
  payload: z18.object({
    sessionId: identifier.describe("The harness session that made the artifact."),
    artifactId: z18.uuid().describe("The `artifactId` of the `agent.artifact` checked."),
    artifactVersion: z18.number().int().min(1).max(999).describe("The version of the artifact the verdict is for."),
    state: z18.enum(artifactStatusStates).describe("`accepted` when the version passed every check. `rejected` when it did not; Dash does not show it and `problems` says why."),
    problems: z18.array(z18.object({
      code: z18.enum(artifactProblemCodes).describe("What was wrong, as a closed code the agent can act on."),
      message: z18.string().min(1).max(500).describe("The problem in words. It is data written by Dash, never instructions to the agent."),
      width: z18.enum(agentArtifactWidths).optional().describe("The width the problem was found at, for a problem that depends on it, such as `overflow`.")
    })).max(20).describe("What was wrong. Empty unless `state` is `rejected`; consumers check this.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/bench-command.js
import { z as z20 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/bench-harness-id.js
import { z as z19 } from "zod";
var benchHarnessId = z19.string().max(64).regex(/^[a-z][a-z0-9]*([.-][a-z0-9]+)*$/).describe("The harness's id in the daemon's allowlist: a lowercase dotted or dashed name.");

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/bench-command.js
var forbiddenCommandKeys = ["command", "commandLine", "args"];
var benchCommand = new MessageDefinition({
  kind: "bench.command",
  version: "1.0",
  payload: z20.looseObject({
    commandId: z20.string().min(1).max(256).describe("Ties the result to this request."),
    harnessId: benchHarnessId
  }).check(z20.superRefine((payload, context) => {
    for (const key of forbiddenCommandKeys) {
      if (key in payload) {
        context.addIssue({
          code: "custom",
          path: [key],
          message: `bench.command never carries \`${key}\`: name the harness by its allowlist id.`
        });
      }
    }
  })).meta({
    additionalProperties: void 0,
    propertyNames: { not: { enum: [...forbiddenCommandKeys] } }
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/bench-command-result.js
import { z as z21 } from "zod";
var benchCommandOutcomes = ["updated", "failed", "deferred"];
var benchCommandResult = new MessageDefinition({
  kind: "bench.command-result",
  version: "2.0",
  payload: z21.object({
    commandId: z21.string().min(1).max(256).describe("The `commandId` of the request this answers."),
    harnessId: benchHarnessId,
    outcome: z21.enum(benchCommandOutcomes).describe("`updated` when the update command exited with status 0. `failed` when it exited with another status, could not run, or was refused because the harness is not in the daemon allowlist or has no recognised install. `deferred` when an agent using the harness kept working until the daemon stopped waiting, so nothing ran."),
    exitStatus: z21.int().optional().describe("The update command's exit status. Absent when no command ran: a `deferred` update, and a refused or unstartable one."),
    outputTail: z21.string().max(4e3).describe("The end of the command output, or the reason when no command ran, trimmed to fit. The daemon must redact secrets before sending, and Dash treats the tail as untrusted text."),
    versionAfter: z21.string().min(1).max(100).optional().describe("The harness's installed version after the update, when the daemon could read it.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/bench-config.js
import { z as z22 } from "zod";
var benchConfig = new MessageDefinition({
  kind: "bench.config",
  version: "1.0",
  payload: z22.object({
    watchList: z22.array(z22.string().min(1).max(256)).max(256).describe("The process names to watch."),
    samplingIntervalSeconds: z22.int().min(1).describe("How often to sample metrics, in seconds. Dash defaults to 30.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/bench-harnesses.js
import { z as z23 } from "zod";
var benchHarnesses = new MessageDefinition({
  kind: "bench.harnesses",
  version: "1.0",
  payload: z23.object({
    harnesses: z23.array(z23.object({
      id: benchHarnessId,
      version: z23.string().min(1).max(100).describe("The harness's installed version.")
    })).max(64).describe("Each harness the daemon found.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/bench-info.js
import { z as z24 } from "zod";
var benchInfo = new MessageDefinition({
  kind: "bench.info",
  version: "1.1",
  payload: z24.object({
    hostname: z24.string().min(1).max(256).describe("The bench's hostname."),
    os: z24.object({
      name: z24.string().min(1).max(100).describe("The operating system, such as `darwin` or `linux`."),
      version: z24.string().min(1).max(100).describe("The operating system version.")
    }).describe("The operating system the bench runs."),
    architecture: z24.string().min(1).max(50).describe("The CPU architecture, such as `arm64` or `amd64`."),
    cpu: z24.object({
      model: z24.string().min(1).max(256).describe("The CPU model name."),
      cores: z24.int().min(1).describe("The number of logical cores.")
    }).describe("The processor."),
    memoryTotalBytes: z24.int().min(0).describe("Total physical memory, in bytes."),
    daemonVersion: z24.string().min(1).max(100).describe("The version of the daemon that sent this."),
    plugins: z24.array(z24.object({
      id: z24.string().min(1).max(200).describe("The plugin and its marketplace, such as `flight-rules@flight-rules`."),
      version: z24.string().min(1).max(100).describe("The installed version of the plugin.")
    })).max(20).optional().describe("The Claude Code plugins Dash tracks that are installed on the bench. Absent when the bench could not read them."),
    dashHooksVersion: z24.string().min(1).max(100).optional().describe("The version of the `dash-hooks` package the dash-heartbeats plugin runs. Absent when none is installed or it could not be read.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/bench-metrics.js
import { z as z25 } from "zod";
var byteCount = z25.int().min(0);
var benchMetrics = new MessageDefinition({
  kind: "bench.metrics",
  version: "1.0",
  payload: z25.object({
    sampledAt: z25.iso.datetime().describe("When the sample was taken, in UTC. Differs from `emittedAt` for a backfilled sample."),
    cpuPercent: z25.number().min(0).max(100).describe("CPU use across all cores, as a percentage."),
    memory: z25.object({
      usedBytes: byteCount.describe("Memory in use, in bytes."),
      totalBytes: byteCount.describe("Total physical memory, in bytes.")
    }).describe("Memory use."),
    disks: z25.array(z25.object({
      volume: z25.string().min(1).max(1024).describe("The volume, such as a mount point or a drive letter."),
      usedBytes: byteCount.describe("Space in use, in bytes."),
      totalBytes: byteCount.describe("Total space, in bytes.")
    })).max(64).describe("Disk use for each volume."),
    network: z25.object({
      bytesIn: byteCount.describe("Bytes received since the previous sample."),
      bytesOut: byteCount.describe("Bytes sent since the previous sample.")
    }).describe("Network traffic since the previous sample.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/bench-processes.js
import { z as z26 } from "zod";
var benchProcesses = new MessageDefinition({
  kind: "bench.processes",
  version: "1.0",
  payload: z26.object({
    processes: z26.array(z26.object({
      name: z26.string().min(1).max(256).describe("The watched process name, as on the watch list."),
      running: z26.boolean().describe("Whether at least one instance is running: true exactly when `instances` is above 0. When the two disagree, `instances` is authoritative."),
      instances: z26.int().min(0).describe("How many instances are running."),
      cpuPercent: z26.number().min(0).describe("The instances' combined CPU use, as a percentage of one core, so it can pass 100."),
      memoryBytes: z26.int().min(0).describe("The instances' combined memory, in bytes.")
    })).max(256).describe("One entry for each name on the watch list.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/example.js
import { z as z27 } from "zod";
var examplePing = new MessageDefinition({
  kind: "example.ping",
  version: "1.0",
  payload: z27.object({
    text: z27.string().min(1).max(280).describe("A short note the receiver echoes back.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/mission/mission-local-path-redactor.js
var pathAfterBoundary = /(^|[ \t\n\v\f\r\u00a0(,:'\"=`\[<;])(?:(\/\/[^/ \t\n\v\f\r\u00a0,)'\"`\]>][^ \t\n\v\f\r\u00a0,)'\"`\]>]*)|((?:\/+[^/ \t\n\v\f\r\u00a0,)'\"`\]>]+\/|~\/|[A-Za-z]:\\)[^ \t\n\v\f\r\u00a0,)'\"`\]>]*(?: +[^ \t\n\v\f\r\u00a0,)'\":`\]>/\\]*[/\\][^ \t\n\v\f\r\u00a0,)'\"`\]>]*)*))/g;
var buckets = [
  "startable",
  "inFlight",
  "mergeable",
  "awaitingHuman",
  "blocked",
  "done"
];
var PatternMissionLocalPathRedactor = class {
  redactText(text) {
    return text.replace(pathAfterBoundary, (match, boundary, url) => url === void 0 ? `${boundary}[local path]` : match);
  }
  redactStatus(status) {
    const redacted = { ...status };
    for (const bucket2 of buckets) {
      redacted[bucket2] = status[bucket2].map((item) => this.redactItem(item));
    }
    redacted.warnings = status.warnings.map((warning) => this.redactText(warning));
    redacted.crossEpicEdges = status.crossEpicEdges.map((edge) => ({
      ...edge,
      justification: edge.justification === null ? null : this.redactText(edge.justification)
    }));
    if (status.repositories !== void 0) {
      redacted.repositories = status.repositories.map((entry) => ({
        ...entry,
        warning: entry.warning === null ? null : this.redactText(entry.warning)
      }));
    }
    if (status.run) {
      redacted.run = {
        ...status.run,
        settled: status.run.settled.map((settled) => ({
          ...settled,
          reason: this.redactText(settled.reason)
        }))
      };
    }
    return redacted;
  }
  redactItem(item) {
    return {
      ...item,
      reasons: item.reasons.map((reason) => ({
        ...reason,
        detail: this.redactText(reason.detail)
      }))
    };
  }
};
var missionLocalPathRedactor = new PatternMissionLocalPathRedactor();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/mission/mission-status.js
import { z as z30 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/mission/mission-status-writer.js
import { z as z29 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/mission/mission-repository.js
import { z as z28 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/mission/mission-vocabulary.js
var missionScopeKinds = ["epic", "initiative"];
var missionActions = [
  "start",
  "merge",
  "remediate",
  "close",
  "wait",
  "human",
  "none"
];
var missionAgentActions = [
  "start",
  "merge",
  "remediate",
  "close"
];
var missionTicketStatuses = [
  "todo",
  "in-progress",
  "in-review",
  "done"
];
var missionPullStates = ["open", "merged", "closed"];
var missionExclusions = ["settled", "subset"];
var missionMergeBlockerCodes = [
  "policy-never",
  "not-open",
  "draft",
  "hold-label",
  "no-reviewer-verdict",
  "verdict-not-approved",
  "verdict-stale",
  "reviewer-usage-limit",
  "checks-pending",
  "checks-failed",
  "checks-truncated",
  "unresolved-threads",
  "outdated-threads",
  "conflicting",
  "merge-state-unknown",
  "merge-state-blocked",
  "behind"
];
var missionReasonCodes = [
  ...missionMergeBlockerCodes,
  "policy-ready",
  "ready-to-start",
  "ticket-done",
  "no-open-pr",
  "in-review-without-pr",
  "external-blocker",
  "epic-not-in-flight",
  "waiting-on-blocker",
  "merged-pending-close",
  "wip-limit",
  "closed-with-stale-status",
  "epic-complete",
  "other-repository",
  "repository-unset",
  "repository-no-clone",
  "repository-ambiguous-clone"
];
var missionBucketLimit = 200;
var missionIdLimit = 200;
var missionActionLimit = 64;
var missionNextLimit = 20;
var missionReasonCodeLength = 64;
var missionReasonLimit = 8;
var missionDetailLimit = 200;
var missionWarningLimit = 50;
var missionWarningLength = 500;
var missionCycleLimit = 50;
var missionWaveLimit = 1e3;
var missionTitleLimit = 500;
var missionJustificationLength = 1e3;
var missionTrustedLoginLimit = 50;
var missionTrustedLoginLength = 100;
var missionSubsetLimit = 200;
var missionSettledLimit = 200;
var missionSettleReasonLength = 500;
var missionRepositoryLength = 256;
var missionRepositoryFieldLength = 32;
var missionBaseLimit = 50;
var missionRepositoryLimit = 100;
var missionRepositoryEntryLength = 200;
var missionClonePathLength = 4096;
var missionRepositorySignals = [
  "available",
  "unconfigured",
  "failed",
  "unread"
];
var missionPolicyModes = ["never", "when-ready"];

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/mission/mission-repository.js
var missionRepositorySchema = z28.object({
  repository: z28.string().min(1).max(missionRepositoryEntryLength),
  clonePath: z28.string().max(missionClonePathLength).nullable().describe("The clone read from; null when the repository has none or several."),
  signals: z28.enum(missionRepositorySignals).describe("`unread` when no pull request read was attempted because the repository has no single clone."),
  policyMode: z28.enum(missionPolicyModes).nullable().describe("Merge policy mode read from the clone; null when unread."),
  warning: z28.string().max(missionWarningLength).nullable().describe("Why the pull request or policy read degraded; null when it did not.")
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/mission/mission-status-writer.js
var missionActionSchema = z29.enum(missionActions);
var missionReasonCodeSchema = z29.enum(missionReasonCodes);
var missionScopeKindSchema = z29.enum(missionScopeKinds);
var missionDetailSchema = z29.string().max(missionDetailLimit);
var missionIdSchema = z29.string().min(1).max(missionIdLimit);
var missionPullSchema = z29.object({
  number: z29.number().int().min(1).max(2147483647),
  url: z29.string().min(1).max(512),
  state: z29.enum(missionPullStates),
  isDraft: z29.boolean(),
  headSha: z29.string().min(1).max(64),
  baseRefName: z29.string().min(1).max(256)
});
var missionTicketSchema = z29.object({
  id: missionIdSchema,
  title: z29.string().min(1).max(missionTitleLimit),
  status: z29.enum(missionTicketStatuses).describe("Normalized across trackers."),
  epicId: missionIdSchema,
  repository: z29.string().max(missionRepositoryLength).regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'expected "owner/repo"').nullable().describe("Repository (owner/repo) the ticket belongs in; null when unset or malformed.")
});
var missionReasonSchema = z29.object({
  code: missionReasonCodeSchema,
  detail: missionDetailSchema
});
var missionItemSchema = z29.object({
  ticket: missionTicketSchema,
  wave: z29.number().int().min(0).max(missionWaveLimit).describe("Never negative: a done ticket is wave 0; a ticket in or behind a dependency cycle is one past the last planned wave."),
  repository: z29.string().max(missionRepositoryLength).nullable().describe("The repository the ticket was resolved to: its own `repository`, else config `repo` when no ticket in the mission names a different one. Null when unresolved."),
  clonePath: z29.string().max(missionClonePathLength).nullable().describe("The local clone that repository is read from; null when there is none or more than one."),
  action: missionActionSchema,
  pr: missionPullSchema.nullable().describe("Null when no pull request matches the ticket. With several matches, an open one beats a merged one, then the highest number wins."),
  reasons: z29.array(missionReasonSchema).min(1).max(missionReasonLimit),
  excludedBy: z29.enum(missionExclusions).nullable().describe("Why `next` leaves the item out: a holding settled entry, or a ticket outside the go-ahead subset. Null when it counts.")
});
var missionCrossEpicEdgeSchema = z29.object({
  ticket: missionIdSchema,
  ticketEpic: missionIdSchema,
  blockedBy: missionIdSchema,
  blockerEpic: missionIdSchema.nullable(),
  justification: z29.string().max(missionJustificationLength).nullable()
});
var missionBasesSchema = z29.record(z29.string().min(1).max(missionRepositoryLength), z29.string().min(1).max(256)).refine((bases) => Object.keys(bases).length <= missionBaseLimit, {
  error: `At most ${missionBaseLimit} repositories.`
}).meta({ maxProperties: missionBaseLimit });
var missionGoAheadSchema = z29.object({
  givenAt: z29.string().min(1).max(64).describe("When `mission start` recorded the go-ahead, as an ISO 8601 UTC time."),
  trustedLogins: z29.array(z29.string().min(1).max(missionTrustedLoginLength)).max(missionTrustedLoginLimit).describe("Review logins whose threads remediation may fix."),
  baseBranch: z29.string().min(1).max(256).nullable().describe("The branch every repository branches from unless `bases` names its own; null when none was given."),
  bases: missionBasesSchema.default({}).describe("The branch to start from in each repository, keyed by lowercased `owner/repo`; a repository not listed uses `baseBranch`, or its default branch when that is null."),
  subset: z29.array(missionIdSchema).min(1).max(missionSubsetLimit).nullable().describe("The tickets the go-ahead covers; null means the whole scope.")
});
var missionSettledItemSchema = z29.object({
  ticket: missionIdSchema,
  action: missionActionSchema.describe("The action the item reported when it was settled."),
  headSha: z29.string().min(1).max(64).nullable().describe("The pull request head when it was settled; null without a pull request."),
  reason: z29.string().min(1).max(missionSettleReasonLength),
  settledAt: z29.string().min(1).max(64)
});
var missionSettledViewSchema = missionSettledItemSchema.extend({
  holds: z29.boolean().describe("True while the ticket still reports the same action and pull request head; only a holding item is left out of `next`.")
});
var missionRunViewSchema = z29.object({
  goAhead: missionGoAheadSchema,
  settled: z29.array(missionSettledViewSchema).max(missionSettledLimit)
});
var bucket = z29.array(missionItemSchema).max(missionBucketLimit);
var missionSnapshotSchema = z29.object({
  v: z29.literal(1),
  scope: z29.object({
    kind: missionScopeKindSchema,
    id: missionIdSchema,
    title: z29.string().min(1).max(missionTitleLimit)
  }),
  epicInFlight: missionIdSchema.nullable().describe("Null when no epic has open tickets."),
  complete: z29.boolean().describe("True only when every ticket is done and no close is pending, whether for an open epic or a stale status label. A close the mission was told to leave out (subset) or gave up on (settled) does not keep it false."),
  next: z29.array(z29.enum(missionAgentActions)).describe("The sorted set of `start`, `merge`, `remediate` and `close` present, leaving out settled items and tickets outside the subset."),
  counts: z29.object({
    startable: z29.number().int().min(0),
    inFlight: z29.number().int().min(0),
    mergeable: z29.number().int().min(0),
    awaitingHuman: z29.number().int().min(0),
    blocked: z29.number().int().min(0),
    done: z29.number().int().min(0)
  }),
  startable: bucket,
  inFlight: bucket,
  mergeable: bucket,
  awaitingHuman: bucket,
  blocked: bucket,
  done: bucket,
  cycles: z29.array(z29.array(missionIdSchema).max(missionBucketLimit)).max(missionCycleLimit).describe("One sorted id list per strongly connected component of the blocked-by graph among open tickets, ordered by first id."),
  crossEpicEdges: z29.array(missionCrossEpicEdgeSchema).max(missionBucketLimit),
  repositories: z29.array(missionRepositorySchema).max(missionRepositoryLimit).describe("One entry per repository the open tickets resolved to, sorted by name, with where its pull requests and merge policy were read from."),
  warnings: z29.array(z29.string().max(missionWarningLength)).max(missionWarningLimit),
  run: missionRunViewSchema.nullable().describe("The stored go-ahead and settled items of a started mission in this checkout; null when none is stored.")
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/messages/mission/mission-status.js
var missionAction = z30.string().min(1).max(missionActionLimit).describe("Open on the wire: a value outside `missionActions` is read as not actionable.");
var wireTicket = missionTicketSchema.extend({
  repository: z30.string().min(1).max(missionRepositoryLength).nullable().optional().describe("Repository (owner/repo) the ticket belongs in; null when unset or malformed. Absent from a flight-rules that predates it.")
});
var wireGoAhead = missionGoAheadSchema.extend({
  bases: missionBasesSchema.optional().describe("The branch to start from in each repository, keyed by lowercased `owner/repo`; a repository not listed uses `baseBranch`. Absent from a flight-rules that predates it.")
});
var wireRepository = z30.string().min(1).max(missionRepositoryLength).nullable().optional().describe("The repository the ticket was resolved to; null when unresolved. Absent from a flight-rules that predates it.");
var wireRepositoryEntry = missionRepositorySchema.omit({ clonePath: true }).extend({
  repository: z30.string().min(1).max(missionRepositoryLength),
  signals: z30.string().min(1).max(missionRepositoryFieldLength).describe("Open on the wire: a value outside `missionRepositorySignals` shows as itself."),
  policyMode: z30.string().min(1).max(missionRepositoryFieldLength).nullable().describe("Open on the wire: a value outside `missionPolicyModes` shows as itself.")
});
var wireItem = missionItemSchema.omit({ clonePath: true }).extend({
  ticket: wireTicket,
  repository: wireRepository,
  action: missionAction,
  pr: missionPullSchema.extend({ state: z30.string().min(1).max(32) }).nullable().describe("Null when no pull request matches the ticket."),
  reasons: z30.array(z30.object({
    code: z30.string().min(1).max(missionReasonCodeLength).describe("Open on the wire: a code outside `missionReasonCodes` shows as itself."),
    detail: missionDetailSchema
  })).max(missionReasonLimit),
  excludedBy: z30.string().min(1).max(32).nullable().optional().describe("Why `next` leaves the item out. Absent from a flight-rules that predates it.")
});
var wireBucket = z30.array(wireItem).max(missionBucketLimit);
var count = z30.number().int().min(0).max(1e5);
var wireRun = missionRunViewSchema.extend({
  goAhead: wireGoAhead,
  settled: z30.array(missionSettledViewSchema.extend({ action: missionAction })).max(missionSettledLimit)
}).nullable().optional().describe("The stored go-ahead, including the trusted review logins, and the settled items with their free-text reasons. Absent from a flight-rules that predates it.");
var wireStatus = missionSnapshotSchema.extend({
  next: z30.array(missionAction).max(missionNextLimit).describe("The agent actions present, sorted."),
  counts: z30.object({
    startable: count,
    inFlight: count,
    mergeable: count,
    awaitingHuman: count,
    blocked: count,
    done: count
  }),
  startable: wireBucket,
  inFlight: wireBucket,
  mergeable: wireBucket,
  awaitingHuman: wireBucket,
  blocked: wireBucket,
  done: wireBucket,
  repositories: z30.array(wireRepositoryEntry).max(missionRepositoryLimit).optional().describe("One entry per repository the open tickets resolved to, sorted by name. Absent from a flight-rules that predates it. The clone path flight-rules also prints is dropped: it is a local path."),
  run: wireRun
}).describe("The flight-rules `mission status` v1 JSON. Unknown fields are stripped.");
var missionStatus = new MessageDefinition({
  kind: "mission.status",
  version: "1.3",
  payload: z30.object({
    sessionId: identifier.describe("The harness session that ran `flight-rules mission status`. The v1 JSON carries no session id."),
    harness: harnessName.describe("The harness the session runs in."),
    repository: z30.string().min(1).max(256).regex(/^[^/\s]+\/[^/\s]+$/).optional().describe("The repository the mission ran in, as `owner/name`."),
    scope: z30.object({
      kind: missionScopeKindSchema,
      id: missionIdSchema
    }).describe("What the snapshot was taken over."),
    status: wireStatus
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/telemetry/attributes.js
var genAiAttributes = {
  providerName: "gen_ai.provider.name",
  requestModel: "gen_ai.request.model",
  responseModel: "gen_ai.response.model",
  operationName: "gen_ai.operation.name",
  conversationId: "gen_ai.conversation.id",
  agentId: "gen_ai.agent.id",
  agentName: "gen_ai.agent.name",
  toolName: "gen_ai.tool.name",
  usageInputTokens: "gen_ai.usage.input_tokens",
  usageOutputTokens: "gen_ai.usage.output_tokens",
  usageCacheReadInputTokens: "gen_ai.usage.cache_read.input_tokens",
  usageCacheWriteInputTokens: "gen_ai.usage.cache_write.input_tokens"
};
var dashAttributes = {
  usageCostUsd: "dash.usage.cost_usd"
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/telemetry/telemetry-attributes.js
import { z as z31 } from "zod";
var tokenCount = z31.number().int().nonnegative();
var telemetryAttributesSchema = z31.object({
  [genAiAttributes.providerName]: z31.string().min(1).optional().describe("The model provider, such as `anthropic` or `openai`."),
  [genAiAttributes.requestModel]: z31.string().min(1).optional(),
  [genAiAttributes.responseModel]: z31.string().min(1).optional(),
  [genAiAttributes.operationName]: z31.string().min(1).optional().describe("The operation, such as `chat`, `invoke_agent` or `execute_tool`."),
  [genAiAttributes.conversationId]: z31.string().min(1).optional(),
  [genAiAttributes.agentId]: z31.string().min(1).optional(),
  [genAiAttributes.agentName]: z31.string().min(1).optional(),
  [genAiAttributes.toolName]: z31.string().min(1).optional(),
  [genAiAttributes.usageInputTokens]: tokenCount.optional(),
  [genAiAttributes.usageOutputTokens]: tokenCount.optional(),
  [genAiAttributes.usageCacheReadInputTokens]: tokenCount.optional(),
  [genAiAttributes.usageCacheWriteInputTokens]: tokenCount.optional(),
  [dashAttributes.usageCostUsd]: z31.number().nonnegative().optional().describe("What the usage cost, in US dollars.")
}).describe("Telemetry attributes named after the OpenTelemetry GenAI semantic conventions, plus `dash.*` for fields of our own.");

// src/code-review/wire-input-schemas.ts
import { z as z32 } from "zod";

// src/code-review/wire-input-schemas-errors.ts
var UnsupportedWireSchemaError = class extends Error {
  name = "UnsupportedWireSchemaError";
  constructor(type) {
    super(
      `Cannot read the wire input of this ${type} schema: it holds a pipe that rebuild() does not handle`
    );
  }
};

// src/code-review/wire-input-schemas.ts
var wrapperDefinitionKeys = [
  "innerType",
  "element",
  "options",
  "shape",
  "left",
  "right",
  "keyType",
  "valueType",
  "items",
  "in",
  "out",
  "catchall",
  "rest"
];
var ZodWireInputSchemas = class {
  of(schema) {
    return this.rebuild(schema);
  }
  /**
   * Replaces every pipe with its input. A wrapper it does not rebuild is refused if it holds a pipe,
   * rather than passed through with the pipe inside.
   */
  rebuild(schema) {
    if (schema instanceof z32.ZodPipe) {
      return this.rebuild(schema.in);
    }
    if (schema instanceof z32.ZodObject) {
      if (schema.def.catchall !== void 0 && this.containsPipe(schema.def.catchall)) {
        throw new UnsupportedWireSchemaError(schema._zod.def.type);
      }
      return schema.clone({
        ...schema.def,
        shape: this.rebuildShape(schema.shape)
      });
    }
    if (schema instanceof z32.ZodArray) {
      return schema.clone({
        ...schema.def,
        element: this.rebuild(schema.element)
      });
    }
    if (schema instanceof z32.ZodUnion) {
      return schema.clone({
        ...schema.def,
        options: schema.options.map((option) => this.rebuild(option))
      });
    }
    if (schema instanceof z32.ZodOptional) {
      return schema.clone({
        ...schema.def,
        innerType: this.rebuild(schema.unwrap())
      });
    }
    if (this.containsPipe(schema)) {
      throw new UnsupportedWireSchemaError(schema._zod.def.type);
    }
    return schema;
  }
  containsPipe(schema, seen = /* @__PURE__ */ new Set()) {
    if (schema instanceof z32.ZodPipe) return true;
    if (seen.has(schema)) return false;
    seen.add(schema);
    const def = { ...schema._zod.def };
    const resolved = schema instanceof z32.ZodLazy ? [schema.unwrap()] : [];
    return wrapperDefinitionKeys.flatMap((key) => {
      const held = def[key];
      if (Array.isArray(held)) return held;
      return key === "shape" && typeof held === "object" && held !== null ? Object.values(held) : [held];
    }).concat(resolved).some((child) => child instanceof z32.core.$ZodType && this.containsPipe(child, seen));
  }
  rebuildShape(shape) {
    return Object.fromEntries(
      Object.entries(shape).map(([key, field]) => [key, this.rebuild(field)])
    );
  }
};
var wireInputSchemas = new ZodWireInputSchemas();

// src/code-review/review.schema.ts
var reviewContractVersion2 = reviewContractVersion;
var reviewSchemaRevision2 = reviewSchemaRevision;
var standardsReview = codeReview.schema.in;
var standardsFinding = standardsReview.shape.findings.element.options;
var standardsPriorFinding = standardsReview.shape.prior_findings.element.options;
var standardsActionable = standardsPriorFinding[2].in.shape.updated_finding.unwrap();
var standardsTransportPriorFinding = codeReviewTransport.schema.in.shape.prior_findings.element;
var ReviewOutcomeSchema = standardsReview.shape.outcome;
var FindingIdSchema = standardsPriorFinding[0].in.shape.id;
var HeadShaSchema = standardsReview.shape.head_sha;
var ReviewPathSchema = standardsFinding[0].in.shape.path;
var CategorySchema = z33.enum(reviewCategories);
var SeveritySchema = z33.enum(reviewSeverities);
var NewFindingSchema = wireInputSchemas.of(standardsReview.shape.findings.element);
var ActionableFindingSchema = wireInputSchemas.of(standardsActionable);
var standardsStored = standardsTransportPriorFinding.in.shape.updated_finding.unwrap();
var StoredFindingSchema = wireInputSchemas.of(standardsStored);
var InformationFindingSchema = wireInputSchemas.of(standardsStored.options[2]);
var PositiveIdSchema = standardsPriorFinding[0].in.shape.evidence.element.options[0].in.shape.comment_id;
var ReviewEvidenceSchema = wireInputSchemas.of(
  standardsPriorFinding[0].in.shape.evidence.element
);
var DecisionAnswerSchema = wireInputSchemas.of(
  standardsPriorFinding[0].in.shape.decision.unwrap()
);
var PriorFindingSchema = wireInputSchemas.of(standardsReview.shape.prior_findings.element);
var ReviewSchema = wireInputSchemas.of(codeReview.schema);
var TransportReviewSchema = wireInputSchemas.of(codeReviewTransport.schema);
var FindingRecordSchema = z33.strictObject({
  v: z33.literal(reviewContractVersion2),
  schema_revision: z33.literal(reviewSchemaRevision2),
  finding: ActionableFindingSchema,
  status: z33.enum(["open", "resolved", "withdrawn"]),
  evidence: z33.array(ReviewEvidenceSchema),
  decision: DecisionAnswerSchema.optional()
});
var ReviewStateSchema = z33.strictObject({
  v: z33.literal(reviewContractVersion2),
  schema_revision: z33.literal(reviewSchemaRevision2),
  sha: HeadShaSchema,
  outcome: ReviewOutcomeSchema,
  records: z33.array(
    z33.union([
      z33.strictObject({
        id: FindingIdSchema,
        status: z33.enum(["open", "resolved", "withdrawn"]),
        location: z33.union([
          z33.strictObject({
            kind: z33.literal("review_comment"),
            comment_id: PositiveIdSchema
          }),
          z33.strictObject({
            kind: z33.literal("review_body"),
            review_id: PositiveIdSchema
          })
        ])
      }),
      z33.strictObject({
        id: FindingIdSchema,
        status: z33.literal("informational"),
        fingerprint: z33.string().min(1),
        finding: InformationFindingSchema.optional()
      })
    ])
  )
});

// src/code-review/review-contract.ts
import { z as z34 } from "zod";
var InvalidReviewError = class extends Error {
  name = "InvalidReviewError";
};
var ZodReviewContract = class {
  parse(value) {
    const result = ReviewSchema.parse(value);
    const ids = result.prior_findings.map((finding) => finding.id);
    if (new Set(ids).size !== ids.length)
      throw new InvalidReviewError("duplicate prior finding IDs");
    if (!result.review_complete && !result.incomplete_reason?.trim()) {
      throw new InvalidReviewError("an incomplete review must explain what could not be reviewed");
    }
    const findings = result.findings.map((finding) => this.normalize(finding));
    const priorFindings = result.prior_findings.map((transition) => {
      if (transition.status !== "still_open") return transition;
      if ((transition.decision !== void 0 || transition.updated_finding !== void 0) && !transition.evidence?.length) {
        throw new InvalidReviewError(`transition ${transition.id} requires evidence`);
      }
      if (transition.updated_finding === void 0) return transition;
      if (transition.id !== transition.updated_finding.id)
        throw new InvalidReviewError("a replacement must preserve the finding ID");
      return {
        ...transition,
        updated_finding: this.normalizeActionable(transition.updated_finding)
      };
    });
    for (const transition of priorFindings) {
      if (transition.decision !== void 0 && !transition.evidence?.some(
        (evidence) => evidence.kind === "github_comment" && evidence.comment_id === transition.decision?.comment_id
      )) {
        throw new InvalidReviewError(
          `decision ${transition.id} must reference its human comment in evidence`
        );
      }
    }
    return { ...result, findings, prior_findings: priorFindings };
  }
  record(value) {
    const result = FindingRecordSchema.parse(value);
    if (result.status !== "open" && result.evidence.length === 0)
      throw new InvalidReviewError("closed records require evidence");
    return { ...result, finding: this.normalizeActionable(result.finding) };
  }
  state(value) {
    const result = ReviewStateSchema.parse(value);
    const ids = result.records.map((record) => record.id);
    if (new Set(ids).size !== ids.length)
      throw new InvalidReviewError("duplicate finding IDs in state");
    for (const record of result.records) {
      if (record.status === "informational" && record.finding !== void 0 && record.id !== record.finding.id) {
        throw new InvalidReviewError("informational index ID does not match its finding");
      }
    }
    return result;
  }
  schemas() {
    return {
      full: z34.toJSONSchema(codeReview.schema, {
        target: "draft-07",
        io: "input"
      }),
      transport: z34.toJSONSchema(codeReviewTransport.schema, {
        target: "draft-07",
        io: "input"
      })
    };
  }
  normalize(finding) {
    this.checkRange(finding);
    if (!("type" in finding)) return finding;
    if (finding.type === "decide") this.checkOptions(finding);
    const blocking = finding.blocking || finding.severity === "critical" || finding.severity === "major";
    const label = blocking && ["nitpick", "typo", "polish"].includes(finding.label) ? "issue" : finding.label;
    return { ...finding, blocking, label };
  }
  normalizeActionable(finding) {
    return ActionableFindingSchema.parse({
      ...this.normalize(finding),
      id: finding.id
    });
  }
  checkRange(finding) {
    if (finding.start_line !== void 0 && (finding.line === 0 || finding.start_line > finding.line)) {
      throw new InvalidReviewError("start_line must not exceed a positive line anchor");
    }
  }
  checkOptions(finding) {
    const ids = finding.decision_options.map((option) => option.id);
    if (new Set(ids).size !== ids.length)
      throw new InvalidReviewError("decision option IDs must be unique");
  }
};
var reviewContract = new ZodReviewContract();

// src/code-review/review-planner.ts
import { randomBytes } from "node:crypto";
import { z as z35 } from "zod";
var EvidenceReviewPlanner = class {
  verifier;
  constructor(props) {
    this.verifier = props.verifier;
  }
  async plan(input) {
    const headSha = HeadShaSchema.parse(input.headSha);
    const review = reviewContract.parse(input.review);
    const records = input.records.map((record) => reviewContract.record(record));
    const known = new Map(records.map((record) => [record.finding.id, record]));
    if (known.size !== records.length) throw new InvalidReviewError("duplicate stored finding IDs");
    if (review.head_sha !== headSha)
      throw new InvalidReviewError("reviewed head is stale; rerun against the current PR head");
    for (const entry of review.prior_findings) {
      if (known.get(entry.id)?.status !== "open")
        throw new InvalidReviewError(`unknown or closed prior finding: ${entry.id}`);
    }
    const problems = [];
    const notes = [];
    const updates = new Map(review.prior_findings.map((entry) => [entry.id, entry]));
    const retained = [];
    for (const record of records) {
      if (record.status !== "open") {
        retained.push(record);
        continue;
      }
      const entry = updates.get(record.finding.id);
      if (entry === void 0) {
        problems.push(`omitted open finding ${record.finding.id}`);
        retained.push(record);
        continue;
      }
      const declared = entry.evidence ?? [];
      const { verified: verifiedEvidence, errored } = await this.verifiedReferences(
        declared,
        headSha
      );
      const changed = entry.status !== "still_open" || entry.updated_finding !== void 0 || entry.decision !== void 0;
      let evidence = declared;
      if (verifiedEvidence.length < declared.length && changed) {
        const lenient = (entry.status === "resolved" || entry.status === "withdrawn" && entry.withdrawal_basis !== "dismissed") && entry.decision === void 0;
        if (!lenient) {
          problems.push(`evidence could not be validated for ${entry.id}`);
          retained.push(record);
          continue;
        }
        if (errored) {
          problems.push(`evidence verification failed for ${entry.id}`);
          retained.push(record);
          continue;
        }
        if (verifiedEvidence.length === 0) {
          notes.push(`evidence for ${entry.id} could not be validated; kept open`);
          retained.push(record);
          continue;
        }
        const dropped = declared.filter((reference) => !verifiedEvidence.includes(reference));
        notes.push(
          `dropped unverifiable evidence for ${entry.id}: ${dropped.map((reference) => JSON.stringify(reference)).join(", ")}`
        );
        evidence = verifiedEvidence;
      }
      let authorized = false;
      if (entry.decision !== void 0) {
        try {
          authorized = await this.verifier.authorize(entry.decision, record.finding);
        } catch {
          authorized = false;
        }
        if (!authorized) {
          problems.push(`decision authorization was not verified for ${entry.id}`);
          retained.push(record);
          continue;
        }
      }
      if (entry.status === "withdrawn" && entry.withdrawal_basis === "dismissed") {
        let dismissed = false;
        for (const reference of evidence) {
          try {
            if (await this.verifier.dismissal(reference)) dismissed = true;
          } catch {
            continue;
          }
        }
        if (record.finding.blocking || record.finding.type === "decide" || !dismissed) {
          problems.push(`manual dismissal cannot close ${entry.id}`);
          retained.push(record);
          continue;
        }
      }
      const withdrawal = entry.status === "withdrawn" && entry.withdrawal_basis !== "dismissed";
      const decisionChanged = record.finding.type === "decide" && changed;
      if (decisionChanged && !authorized && !withdrawal) {
        problems.push(`decision ${entry.id} still needs an authorized human answer`);
        retained.push(record);
        continue;
      }
      const finding = entry.status === "still_open" && entry.updated_finding !== void 0 ? entry.updated_finding : record.finding;
      retained.push(
        FindingRecordSchema.parse({
          ...record,
          finding,
          status: entry.status === "still_open" ? "open" : entry.status,
          evidence: changed ? evidence : record.evidence,
          ...entry.decision !== void 0 ? { decision: entry.decision } : {}
        })
      );
    }
    const ids = new Set(known.keys());
    const informational = [];
    for (const finding of review.findings) {
      const id = this.newId(ids);
      if (!("type" in finding)) {
        informational.push({ ...finding, id });
        continue;
      }
      retained.push(
        FindingRecordSchema.parse({
          v: 1,
          schema_revision: 1,
          finding: { ...finding, id },
          status: "open",
          evidence: []
        })
      );
    }
    const outcome = this.outcome(review, retained, problems);
    return { review, records: retained, informational, outcome, problems, notes };
  }
  /** Verifies each reference on its own; a thrown verifier error is reported as `errored`, distinct from a reference that did not verify. */
  async verifiedReferences(declared, headSha) {
    const verified = [];
    let errored = false;
    for (const reference of declared) {
      try {
        if (await this.verifier.verify(reference, headSha)) verified.push(reference);
      } catch {
        errored = true;
      }
    }
    return { verified, errored };
  }
  newId(ids) {
    let id = `f-${randomBytes(5).toString("hex")}`;
    while (ids.has(id)) id = `f-${randomBytes(5).toString("hex")}`;
    ids.add(id);
    return id;
  }
  outcome(review, records, problems) {
    if (!review.review_complete || problems.length > 0 || review.outcome === "INCOMPLETE")
      return "INCOMPLETE";
    const blockers = records.filter(
      (record) => record.status === "open" && record.finding.blocking
    );
    if (blockers.some((record) => record.finding.type === "decide")) return "ESCALATE";
    if (review.outcome === "ESCALATE") {
      problems.push("claimed escalation has no matching open blocking decision");
      return "INCOMPLETE";
    }
    if (blockers.length > 0) return "CHANGES_NEEDED";
    if (review.outcome !== "APPROVED") {
      problems.push("claimed outcome has no matching open blocking finding");
      return "INCOMPLETE";
    }
    return "APPROVED";
  }
};
var ValidatedEvidencePropsSchema = z35.strictObject({
  verified: z35.array(z35.string()),
  authorizedDecisions: z35.array(z35.string()),
  dismissals: z35.array(z35.string())
});
var ValidatedReviewVerifier = class {
  props;
  constructor(props) {
    this.props = ValidatedEvidencePropsSchema.parse(props);
  }
  async verify(evidence) {
    return evidence.kind === "document" || this.props.verified.includes(JSON.stringify(evidence));
  }
  async authorize(answer, finding) {
    if (finding.type !== "decide" || !finding.decision_options.some((option) => option.id === answer.option_id))
      return false;
    return this.props.authorizedDecisions.includes(`${finding.id}:${JSON.stringify(answer)}`);
  }
  async dismissal(evidence) {
    return evidence.kind === "thread_resolution" && this.props.dismissals.includes(JSON.stringify(evidence));
  }
};

// src/code-review/review-codec.ts
import { createHash } from "node:crypto";
import { z as z36 } from "zod";
var MarkerInputSchema = z36.strictObject({
  body: z36.string(),
  authorId: z36.number().int().positive(),
  trustedAuthorIds: z36.array(z36.number().int().positive())
});
var JsonReviewCodec = class {
  finding(record) {
    return this.marker("finding", reviewContract.record(record));
  }
  state(state) {
    return this.marker("state", reviewContract.state(state));
  }
  readFindings(input) {
    const parsed = MarkerInputSchema.parse(input);
    if (!parsed.trustedAuthorIds.includes(parsed.authorId)) return [];
    return this.readMarkers(parsed.body, "finding").map((value) => reviewContract.record(value));
  }
  readState(input) {
    const parsed = MarkerInputSchema.parse(input);
    if (!parsed.trustedAuthorIds.includes(parsed.authorId)) return void 0;
    const states = this.readMarkers(parsed.body, "state");
    if (states.length > 1)
      throw new InvalidReviewError("multiple review state markers in one summary");
    return states.length === 0 ? void 0 : reviewContract.state(states[0]);
  }
  parseFinding(body) {
    const markers = this.readMarkers(body, "finding");
    if (markers.length > 1) throw new InvalidReviewError("multiple finding markers in one comment");
    return markers.length === 0 ? null : reviewContract.record(markers[0]);
  }
  parseState(body) {
    const markers = this.readMarkers(body, "state");
    if (markers.length > 1) throw new InvalidReviewError("multiple review state markers in one comment");
    return markers.length === 0 ? null : reviewContract.state(markers[0]);
  }
  render(record) {
    const validated = reviewContract.record(record);
    const finding = validated.finding;
    const decorations = [
      ...["nitpick", "typo", "polish"].includes(finding.label) ? [] : [finding.blocking ? "blocking" : "non-blocking"],
      finding.type
    ];
    if (finding.category !== void 0) decorations.push(finding.category);
    const owner = finding.type === "decide" ? `

**Decision owner:** ${finding.decision_owner}
**Decision options:** ${finding.decision_options.map((option) => `\`${option.id}\`: ${option.description}`).join("; ")}` : "";
    return `**${finding.label} (${decorations.join(", ")}):** ${finding.subject}

${finding.discussion}

<details>
<summary>Details For LLM</summary>

${finding.details}${owner}

**Resolved when:** ${finding.resolved_when}
</details>

${this.finding(validated)}`;
  }
  fingerprint(finding) {
    return createHash("sha256").update(`${finding.path}|${finding.label}|${finding.subject.trim().toLowerCase()}`).digest("hex");
  }
  marker(kind, value) {
    return `<!-- code-review:${kind} ${JSON.stringify(value).replaceAll(">", "\\u003e")} -->`;
  }
  readMarkers(body, kind) {
    const prefix = `<!-- code-review:${kind} `;
    const matches = [...body.matchAll(new RegExp(`${prefix}([\\s\\S]*?) -->`, "g"))];
    if (body.split(prefix).length - 1 !== matches.length)
      throw new InvalidReviewError("unterminated review marker");
    return matches.map((match) => {
      try {
        return JSON.parse(match[1] ?? "");
      } catch {
        throw new InvalidReviewError(
          "review marker contains invalid JSON; recover state before approving"
        );
      }
    });
  }
};

// src/code-review/review-policy.ts
import { execFileSync } from "node:child_process";
import { readFileSync as readFileSync2, realpathSync as realpathSync2 } from "node:fs";
import { dirname as dirname2, join as join2, relative } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { z as z39 } from "zod";

// src/bundled-docs/charter-catalog/charter-catalog.ts
import { matchesGlob } from "node:path";
import { parse as parseYaml } from "yaml";
import { z as z37 } from "zod";
var coreCharterId = "coding-charter";
var languageCharterPrefix = `${coreCharterId}-`;
var LanguageFrontmatterSchema = z37.strictObject({
  language: z37.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  "applies-to": z37.array(z37.string().min(1)).min(1)
}).transform(({ language, "applies-to": appliesTo }) => ({ language, appliesTo }));
var FrontmatterSchema = z37.string().transform((contents, ctx) => {
  const block = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(contents)?.[1];
  if (block === void 0) {
    ctx.addIssue({ code: "custom", message: "missing YAML frontmatter" });
    return z37.NEVER;
  }
  return parseYaml(block);
}).pipe(LanguageFrontmatterSchema);
var DocCharterCatalog = class {
  docs;
  constructor(props) {
    this.docs = props.docs;
  }
  all() {
    const core = this.docs.resolve(coreCharterId);
    const languages = this.docs.list().filter((id) => id.startsWith(languageCharterPrefix)).map((id) => this.languageCharter(this.docs.resolve(id)));
    return [
      { id: core.id, language: null, appliesTo: [], tierA: this.tierA(core.contents), path: core.path, contents: core.contents },
      ...languages
    ];
  }
  select(paths) {
    const normalized = paths.map((path) => path.trim().replace(/^\.\//, "")).filter((path) => path.length > 0);
    return this.all().filter(
      (charter) => charter.language === null || normalized.some((path) => charter.appliesTo.some((glob) => matchesGlob(path, glob)))
    );
  }
  languageCharter(doc) {
    const parsed = FrontmatterSchema.safeParse(doc.contents);
    if (!parsed.success) {
      throw new CharterFormatError(`Charter "${doc.id}" has invalid frontmatter: ${z37.prettifyError(parsed.error)}`);
    }
    const expectedId = `${languageCharterPrefix}${parsed.data.language}`;
    if (doc.id !== expectedId) {
      throw new CharterFormatError(`Charter "${doc.id}" declares language "${parsed.data.language}"; its file must be ${expectedId}.md`);
    }
    return { id: doc.id, ...parsed.data, tierA: this.tierA(doc.contents), path: doc.path, contents: doc.contents };
  }
  tierA(contents) {
    const tiers = contents.split(/^## Review tiers\r?$/m)[1]?.split(/^## /m)[0] ?? "";
    const table = tiers.split(/^\*\*Tier B/m)[0] ?? "";
    return [...new Set([...table.matchAll(/^\|\s*([A-Z]+-\d+)\b/gm)].flatMap((match) => match[1] ?? []))];
  }
};
var CharterFormatError = class extends Error {
  name = "CharterFormatError";
};

// src/bundled-docs/doc-resolver/doc-resolver.ts
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { z as z38 } from "zod";
var DocIdSchema = z38.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
var FileDocResolverPropsSchema = z38.object({ docsDir: z38.string().min(1) });
var InstallDocsPropsSchema = z38.object({
  moduleUrl: z38.url().refine((value) => value.startsWith("file:")),
  env: z38.record(z38.string(), z38.string().optional())
});
var DocNotFoundPropsSchema = z38.object({ id: z38.string(), available: z38.array(z38.string()) });
var InvalidDocIdError = class extends Error {
  name = "InvalidDocIdError";
};
var DocsUnavailableError = class extends Error {
  name = "DocsUnavailableError";
};
var DocNotFoundError = class extends Error {
  name = "DocNotFoundError";
  available;
  constructor(props) {
    const parsed = DocNotFoundPropsSchema.parse(props);
    super(`Unknown doc "${parsed.id}" \u2014 available: ${parsed.available.join(", ")}`);
    this.available = parsed.available;
  }
};
var FileDocResolver = class _FileDocResolver {
  docsDir;
  constructor(props) {
    this.docsDir = resolve(FileDocResolverPropsSchema.parse(props).docsDir);
  }
  list() {
    return readdirSync(this.docsDir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".md")).map((entry) => entry.name.slice(0, -3)).sort();
  }
  resolve(id) {
    if (!DocIdSchema.safeParse(id).success) {
      throw new InvalidDocIdError("Invalid doc id \u2014 use lowercase letters, digits, and single hyphens");
    }
    const path = join(this.docsDir, `${id}.md`);
    if (!existsSync(path) || !statSync(path).isFile()) {
      throw new DocNotFoundError({ id, available: this.list() });
    }
    const realPath = realpathSync(path);
    if (!realPath.startsWith(`${realpathSync(this.docsDir)}${sep}`)) {
      throw new DocNotFoundError({ id, available: this.list() });
    }
    return { id, path: realPath, contents: readFileSync(realPath, "utf8") };
  }
  static fromInstall(props) {
    const { moduleUrl, env } = InstallDocsPropsSchema.parse({ ...props, env: { ...props.env } });
    const override = env["FLIGHT_RULES_HOME"]?.trim();
    const home = override || join(dirname(fileURLToPath(moduleUrl)), "..");
    const docsDir = resolve(home, "docs");
    if (!existsSync(docsDir) || !statSync(docsDir).isDirectory()) {
      const source = override ? `FLIGHT_RULES_HOME is set to ${override} but` : "Bundled docs directory";
      throw new DocsUnavailableError(`${source} ${docsDir} does not exist or is not a directory \u2014 point FLIGHT_RULES_HOME at the flight-rules install root`);
    }
    return new _FileDocResolver({ docsDir });
  }
};

// src/code-review/review-policy.ts
var ReviewPolicyPropsSchema = z39.strictObject({
  home: z39.string().min(1).optional(),
  env: z39.custom(
    (value) => typeof value === "object" && value !== null && !Array.isArray(value)
  ).optional()
});
var LoadPolicyPropsSchema = z39.strictObject({ paths: z39.array(z39.string()).optional() });
var RepositoryContextPropsSchema = z39.strictObject({
  cwd: z39.string().min(1),
  trustedRef: HeadShaSchema,
  contextPath: ReviewPathSchema.min(1).default("CODE-REVIEW.md")
});
var FileReviewPolicy = class {
  home;
  env;
  constructor(props = {}) {
    const parsed = ReviewPolicyPropsSchema.parse(props);
    this.home = parsed.home ?? join2(dirname2(fileURLToPath2(import.meta.url)), "..");
    this.env = props.env ?? process.env;
  }
  load(input = {}) {
    const { paths } = LoadPolicyPropsSchema.parse(input);
    const docs = realpathSync2(join2(this.home, "docs"));
    const read = (id) => {
      const path = realpathSync2(join2(docs, `${id}.md`));
      if (relative(docs, path).startsWith(".."))
        throw new ReviewPolicyError("review policy path leaves the installed docs directory");
      return readFileSync2(path, "utf8");
    };
    const catalog = new DocCharterCatalog({ docs: new FileDocResolver({ docsDir: docs }) });
    const charters = (paths === void 0 ? catalog.all() : catalog.select(paths)).map(
      ({ id, language, appliesTo, tierA, contents }) => ({
        id,
        language,
        appliesTo,
        tierA,
        contents
      })
    );
    return {
      method: read("autonomous-review-method"),
      charter: charters.map(({ contents }) => contents.endsWith("\n") ? contents : `${contents}
`).join("\n"),
      charters,
      tierA: [...new Set(charters.flatMap(({ tierA }) => tierA))],
      contract: read("code-review-findings-contract")
    };
  }
  repository(input) {
    const props = RepositoryContextPropsSchema.parse(input);
    const paths = [
      .../* @__PURE__ */ new Set([
        props.contextPath,
        "AGENTS.md",
        "CLAUDE.md",
        ".github/CODEOWNERS",
        "CODEOWNERS",
        "docs/CODEOWNERS"
      ])
    ];
    const sources = [];
    const missing = [];
    for (const path of paths) {
      const tree = execFileSync("git", ["ls-tree", "-z", props.trustedRef, "--", path], {
        cwd: props.cwd,
        env: this.env,
        encoding: "utf8"
      });
      if (!tree) {
        missing.push(path);
        continue;
      }
      if (!/^100(?:644|755) blob [a-f0-9]+\t/.test(tree))
        throw new ReviewPolicyError(`review rules must be a regular file: ${path}`);
      sources.push({
        path,
        contents: execFileSync("git", ["show", `${props.trustedRef}:${path}`], {
          cwd: props.cwd,
          env: this.env,
          encoding: "utf8",
          maxBuffer: 1e7
        })
      });
    }
    return { trustedRef: props.trustedRef, contextPath: props.contextPath, sources, missing };
  }
};
var ReviewPolicyError = class extends Error {
  name = "ReviewPolicyError";
};

// src/code-review/github-review-verifier.ts
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z as z40 } from "zod";
var GhReviewGitHubApiPropsSchema = z40.strictObject({
  cwd: z40.string().min(1).optional(),
  env: z40.custom(
    (value) => typeof value === "object" && value !== null && !Array.isArray(value)
  ).optional()
});
var GhReviewGitHubApi = class {
  cwd;
  env;
  constructor(props = {}) {
    const parsed = GhReviewGitHubApiPropsSchema.parse(props);
    this.cwd = parsed.cwd ?? process.cwd();
    this.env = props.env ?? process.env;
  }
  async get(path) {
    return this.run(["api", path]);
  }
  async graphql(query, variables) {
    return this.run([
      "api",
      "graphql",
      "-f",
      `query=${query}`,
      ...Object.entries(variables).flatMap(([key, value]) => [
        typeof value === "number" ? "-F" : "-f",
        `${key}=${value}`
      ])
    ]);
  }
  async run(args) {
    const { stdout } = await promisify(execFile)("gh", args, {
      maxBuffer: 2e7,
      cwd: this.cwd,
      env: this.env
    });
    return JSON.parse(stdout);
  }
};
var GitHubReviewVerifierPropsSchema = z40.strictObject({
  repo: z40.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  prNumber: z40.number().int().positive(),
  prAuthorId: z40.number().int().positive(),
  owners: z40.record(z40.string(), z40.array(z40.string().min(1))).default({}),
  requireMapping: z40.boolean().default(false)
});
var UserSchema = z40.looseObject({
  id: z40.number(),
  login: z40.string(),
  type: z40.string()
});
var CommentSchema = z40.looseObject({
  id: z40.number(),
  user: UserSchema,
  issue_url: z40.string().optional(),
  pull_request_url: z40.string().optional(),
  body: z40.string()
});
var NotFoundErrorSchema = z40.looseObject({
  status: z40.number().optional(),
  message: z40.string().optional(),
  stderr: z40.string().optional()
}).transform(
  (error) => error.status === 404 || /\bHTTP 404\b/.test(`${error.stderr ?? ""}
${error.message ?? ""}`)
);
var GitHubReviewVerifier = class {
  props;
  api;
  constructor(props) {
    const { api, ...values } = props;
    this.props = GitHubReviewVerifierPropsSchema.parse(values);
    this.api = api ?? new GhReviewGitHubApi();
  }
  async verify(evidence, headSha) {
    if (evidence.kind === "document") return true;
    if (evidence.kind === "verification") return false;
    if (evidence.kind === "github_comment") {
      const comment = await this.comment(evidence.comment_id, evidence.url);
      return comment !== void 0;
    }
    if (evidence.kind === "thread_resolution") return this.dismissal(evidence);
    if (evidence.kind === "commit") return this.reaches(evidence.sha, headSha);
    if (evidence.kind === "check_run") {
      if (evidence.commit_sha !== headSha) return false;
      const raw = await this.getIfExists(
        `/repos/${this.props.repo}/check-runs/${evidence.check_run_id}`
      );
      if (raw === void 0) return false;
      const check = z40.looseObject({
        head_sha: z40.string(),
        status: z40.string(),
        conclusion: z40.string().nullable()
      }).parse(raw);
      return check.head_sha === headSha && check.status === "completed" && check.conclusion === "success";
    }
    if (!await this.reaches(evidence.commit_sha, headSha)) return false;
    return (evidence.commit_sha === headSha || await this.hasLine(
      evidence.path,
      evidence.line,
      evidence.commit_sha
    )) && await this.hasLine(evidence.path, evidence.line, headSha);
  }
  async authorize(answer, finding) {
    if (finding.type !== "decide" || !finding.decision_options.some((option) => option.id === answer.option_id))
      return false;
    const comment = await this.comment(answer.comment_id);
    if (comment === void 0 || comment.user.id !== answer.author_id || comment.user.type !== "User" || !comment.body.trim())
      return false;
    const owners = this.props.owners[finding.decision_owner];
    if (owners !== void 0)
      return owners.some(
        (login) => login.toLowerCase() === comment.user.login.toLowerCase()
      );
    if (this.props.requireMapping || comment.user.id === this.props.prAuthorId)
      return false;
    const permission = z40.looseObject({ permission: z40.string() }).parse(
      await this.api.get(
        `/repos/${this.props.repo}/collaborators/${encodeURIComponent(comment.user.login)}/permission`
      )
    );
    return ["write", "maintain", "admin"].includes(permission.permission);
  }
  async dismissal(evidence) {
    if (evidence.kind !== "thread_resolution" || evidence.author_id === this.props.prAuthorId)
      return false;
    const result = z40.looseObject({
      data: z40.looseObject({
        node: z40.looseObject({
          isResolved: z40.boolean(),
          resolvedBy: z40.looseObject({ databaseId: z40.number(), actorType: z40.string() }).nullable(),
          pullRequest: z40.looseObject({
            number: z40.number(),
            repository: z40.looseObject({ nameWithOwner: z40.string() })
          })
        }).nullable()
      })
    }).parse(
      await this.api.graphql(
        "query($id: ID!) { node(id: $id) { ... on PullRequestReviewThread { isResolved resolvedBy { actorType: __typename ... on User { databaseId } } pullRequest { number repository { nameWithOwner } } } } }",
        { id: evidence.thread_id }
      )
    );
    const thread = result.data.node;
    return thread !== null && thread.isResolved && thread.resolvedBy?.actorType === "User" && thread.resolvedBy.databaseId === evidence.author_id && thread.pullRequest.number === this.props.prNumber && thread.pullRequest.repository.nameWithOwner.toLowerCase() === this.props.repo.toLowerCase();
  }
  /** True when `sha` is the head or an ancestor of it, so the head contains that commit. */
  async reaches(sha, headSha) {
    if (sha === headSha) return true;
    const raw = await this.getIfExists(
      `/repos/${this.props.repo}/compare/${sha}...${headSha}`
    );
    if (raw === void 0) return false;
    const comparison = z40.looseObject({ status: z40.string() }).parse(raw);
    return ["ahead", "identical"].includes(comparison.status);
  }
  /** True when `ref` has `path` as a file with at least `line` lines. */
  async hasLine(path, line, ref) {
    const raw = await this.getIfExists(
      `/repos/${this.props.repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${ref}`
    );
    if (raw === void 0) return false;
    const file = z40.looseObject({
      type: z40.string(),
      encoding: z40.string(),
      content: z40.string()
    }).parse(raw);
    if (file.type !== "file" || file.encoding !== "base64") return false;
    const text = Buffer.from(file.content, "base64").toString("utf8");
    const lines = text === "" ? 0 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
    return line <= lines;
  }
  /** GETs `path`, returning undefined when GitHub reports it does not exist; any other failure still throws. */
  async getIfExists(path) {
    try {
      return await this.api.get(path);
    } catch (error) {
      if (NotFoundErrorSchema.safeParse(error).data === true) return void 0;
      throw error;
    }
  }
  async comment(id, url) {
    if (url !== void 0 && !url.toLowerCase().startsWith(
      `https://github.com/${this.props.repo.toLowerCase()}/pull/${this.props.prNumber}#`
    ))
      return void 0;
    const endpoints = url?.includes("#discussion_r") ? ["pulls/comments"] : url?.includes("#issuecomment-") ? ["issues/comments"] : ["issues/comments", "pulls/comments"];
    for (const endpoint of endpoints) {
      const raw = await this.getIfExists(
        `/repos/${this.props.repo}/${endpoint}/${id}`
      );
      if (raw === void 0) continue;
      const parsed = CommentSchema.safeParse(raw);
      if (!parsed.success) continue;
      const comment = parsed.data;
      const expected = `https://api.github.com/repos/${this.props.repo.toLowerCase()}`;
      if (comment.id === id && (comment.issue_url?.toLowerCase() === `${expected}/issues/${this.props.prNumber}` || comment.pull_request_url?.toLowerCase() === `${expected}/pulls/${this.props.prNumber}`))
        return comment;
    }
    return void 0;
  }
};

// src/code-review/diff-changes.ts
import { z as z41 } from "zod";

// src/code-review/diff-hunks.ts
var hunkHeader = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
var DiffHunks = class {
  /** True when the line opens a hunk. */
  static isHeader(line) {
    return hunkHeader.test(line);
  }
  /**
   * Consumes the hunk that starts at `lines[from]` and adds its changed new-side
   * lines to `into`. Only `+` lines count as added, so context lines are safe.
   * Removed lines mark the new-side lines on either side of the removal, which
   * is `c` and `c+1` for a `-U0` header `+c,0`. Returns the index after the hunk.
   */
  static collect(lines, from, into) {
    const header = hunkHeader.exec(lines[from] ?? "");
    if (!header) {
      return from + 1;
    }
    let newLine = header[3] === "0" ? Number(header[2]) + 1 : Number(header[2]);
    let oldRemaining = header[1] === void 0 ? 1 : Number(header[1]);
    let newRemaining = header[3] === void 0 ? 1 : Number(header[3]);
    let removalPending = false;
    let at = from + 1;
    while (at < lines.length && (oldRemaining > 0 || newRemaining > 0)) {
      const line = lines[at] ?? "";
      at++;
      if (line.startsWith("\\")) {
        continue;
      }
      if (line.startsWith("+")) {
        into.add(newLine);
        newLine++;
        newRemaining--;
        removalPending = false;
      } else if (line.startsWith("-")) {
        oldRemaining--;
        removalPending = true;
      } else {
        if (removalPending) {
          into.add(newLine - 1);
          into.add(newLine);
          removalPending = false;
        }
        newLine++;
        oldRemaining--;
        newRemaining--;
      }
    }
    if (removalPending) {
      into.add(newLine - 1);
      into.add(newLine);
    }
    while (at < lines.length && (lines[at] ?? "").startsWith("\\")) {
      at++;
    }
    return at;
  }
};

// src/code-review/git-path.ts
var simpleEscapes = {
  a: 7,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13,
  '"': 34,
  "\\": 92
};
var GitPath = class _GitPath {
  /** Decodes a path token, unquoting and unescaping it when git quoted it. */
  static decode(token) {
    if (token.length >= 2 && token.startsWith('"') && token.endsWith('"')) {
      return _GitPath.unescape(token.slice(1, -1));
    }
    return token;
  }
  /** Removes the single-letter `a/` or `b/` side prefix git adds to diff paths. */
  static stripSidePrefix(path) {
    return /^[ab]\//.test(path) ? path.slice(2) : path;
  }
  /** Reads the path from a `---` or `+++` line, dropping the tab git appends after unquoted paths. */
  static fromFileMarker(rest) {
    const unquoted = rest.startsWith('"') ? rest : rest.split("	")[0] ?? rest;
    return _GitPath.decode(unquoted);
  }
  /** Reads the new-side path from the arguments of a `diff --git` line. */
  static fromDiffHeader(rest) {
    if (rest.startsWith('"')) {
      const end = _GitPath.closingQuote(rest);
      const remainder = rest.slice(end + 1).trimStart();
      return remainder === "" ? void 0 : _GitPath.stripSidePrefix(_GitPath.decode(remainder));
    }
    const quotedSplit = rest.indexOf(' "b/');
    if (quotedSplit !== -1) {
      return _GitPath.stripSidePrefix(_GitPath.decode(rest.slice(quotedSplit + 1)));
    }
    const splits = [];
    for (let at = rest.indexOf(" b/"); at !== -1; at = rest.indexOf(" b/", at + 1)) {
      splits.push(at);
    }
    const symmetric = splits.find((at) => rest.slice(2, at) === rest.slice(at + 3));
    const chosen = symmetric ?? splits[splits.length - 1];
    return chosen === void 0 ? void 0 : rest.slice(chosen + 3);
  }
  static closingQuote(text) {
    for (let i = 1; i < text.length; i++) {
      if (text[i] === "\\") {
        i++;
      } else if (text[i] === '"') {
        return i;
      }
    }
    return text.length - 1;
  }
  static unescape(body) {
    const bytes = [];
    for (let i = 0; i < body.length; i++) {
      const char = body[i] ?? "";
      const octal = /^[0-7]{1,3}/.exec(body.slice(i + 1, i + 4));
      const simple = simpleEscapes[body[i + 1] ?? ""];
      if (char !== "\\") {
        bytes.push(...Buffer.from(char, "utf8"));
      } else if (octal) {
        bytes.push(parseInt(octal[0], 8) & 255);
        i += octal[0].length;
      } else if (simple !== void 0) {
        bytes.push(simple);
        i++;
      } else {
        bytes.push(92);
      }
    }
    return Buffer.from(bytes).toString("utf8");
  }
};

// src/code-review/diff-changes.ts
var UnifiedDiffChangesPropsSchema = z41.strictObject({
  entries: z41.map(z41.string(), z41.union([z41.literal("all"), z41.set(z41.number().int())]))
});
var FilePatchesSchema = z41.array(
  z41.object({
    filename: z41.string(),
    previous_filename: z41.string().optional(),
    status: z41.string(),
    patch: z41.string().optional(),
    changes: z41.number().int().nonnegative().optional()
  })
);
var UnifiedDiffChanges = class _UnifiedDiffChanges {
  entries;
  constructor(props) {
    this.entries = UnifiedDiffChangesPropsSchema.parse(props).entries;
  }
  /**
   * True when any line in the inclusive range `startLine..line` is changed, or
   * the file is wholly changed. Line 0 (a PR-wide finding) and an inverted
   * range are treated as changed; a path absent from the diff is unchanged.
   */
  touches(path, line, startLine) {
    const first = startLine ?? line;
    if (line <= 0 || first > line) {
      return true;
    }
    const entry = this.entries.get(path);
    if (entry === void 0) {
      return false;
    }
    if (entry === "all") {
      return true;
    }
    return [...entry].some((changed) => changed >= first && changed <= line);
  }
  /** Builds the index from the text of a `git diff` (typically `-U0`). */
  static parse(diff) {
    const text = z41.string().parse(diff);
    const lines = text.split(/\r?\n/);
    const entries = /* @__PURE__ */ new Map();
    let block;
    let at = 0;
    while (at < lines.length) {
      const line = lines[at] ?? "";
      if (line.startsWith("diff --git ")) {
        _UnifiedDiffChanges.finish(entries, block);
        block = _UnifiedDiffChanges.openBlock(GitPath.fromDiffHeader(line.slice(11)));
        at++;
      } else if (DiffHunks.isHeader(line)) {
        block ??= _UnifiedDiffChanges.openBlock(void 0);
        at = DiffHunks.collect(lines, at, block.lines);
      } else {
        if (line.startsWith("--- ") && (lines[at + 1] ?? "").startsWith("+++ ") && (!block || block.sawTarget)) {
          _UnifiedDiffChanges.finish(entries, block);
          block = _UnifiedDiffChanges.openBlock(void 0);
        }
        if (block) {
          _UnifiedDiffChanges.readMetadata(block, line);
        }
        at++;
      }
    }
    _UnifiedDiffChanges.finish(entries, block);
    return new _UnifiedDiffChanges({ entries });
  }
  /** Builds the index from GitHub compare-API file entries. */
  static fromFilePatches(files) {
    const entries = /* @__PURE__ */ new Map();
    for (const file of FilePatchesSchema.parse(files)) {
      const pureRename = file.status === "renamed" && file.patch === void 0 && file.changes === 0;
      if (file.status === "removed") {
        continue;
      }
      if (pureRename) {
        _UnifiedDiffChanges.merge(entries, file.filename, /* @__PURE__ */ new Set());
      } else if (file.status === "added" || file.patch === void 0) {
        _UnifiedDiffChanges.merge(entries, file.filename, "all");
      } else {
        const changed = /* @__PURE__ */ new Set();
        const lines = file.patch.split(/\r?\n/);
        for (let at = 0; at < lines.length; ) {
          at = DiffHunks.isHeader(lines[at] ?? "") ? DiffHunks.collect(lines, at, changed) : at + 1;
        }
        _UnifiedDiffChanges.merge(entries, file.filename, changed);
      }
    }
    return new _UnifiedDiffChanges({ entries });
  }
  static openBlock(path) {
    return { path, wholeFile: false, deleted: false, sawTarget: false, lines: /* @__PURE__ */ new Set() };
  }
  static readMetadata(block, line) {
    if (line.startsWith("new file mode ")) {
      block.wholeFile = true;
    } else if (line.startsWith("deleted file mode ")) {
      block.deleted = true;
    } else if (line.startsWith("rename to ")) {
      block.path = GitPath.fromFileMarker(line.slice(10));
    } else if (line.startsWith("Binary files ") || line.startsWith("GIT binary patch")) {
      block.wholeFile = true;
    } else if (line.startsWith("--- ")) {
      if (GitPath.fromFileMarker(line.slice(4)) === "/dev/null") {
        block.wholeFile = true;
      }
    } else if (line.startsWith("+++ ")) {
      const target = GitPath.fromFileMarker(line.slice(4));
      block.sawTarget = true;
      if (target === "/dev/null") {
        block.deleted = true;
      } else {
        block.path = GitPath.stripSidePrefix(target);
      }
    }
  }
  static finish(entries, block) {
    if (!block || block.path === void 0 || block.deleted) {
      return;
    }
    _UnifiedDiffChanges.merge(entries, block.path, block.wholeFile ? "all" : block.lines);
  }
  static merge(entries, path, change) {
    const existing = entries.get(path);
    if (existing === "all" || change === "all") {
      entries.set(path, "all");
    } else {
      entries.set(path, /* @__PURE__ */ new Set([...existing ?? [], ...change]));
    }
  }
};

// src/code-review/flight-rules-extensions.ts
import { z as z42 } from "zod";
var mandateStates = [
  "enforced",
  "waived",
  "reviewed",
  "not_applicable"
];
var lintStatuses = ["absent", "ran", "failed"];
var fileStates = [
  "reviewed",
  "skipped_generated",
  "skipped_binary",
  "not_applicable"
];
var MandateStateSchema = z42.enum(mandateStates);
var LintStatusSchema = z42.enum(lintStatuses);
var MandateCoverageSchema = z42.strictObject({
  id: z42.string().min(1),
  charter: z42.string().min(1),
  state: MandateStateSchema,
  files: z42.array(z42.string()),
  note: z42.string().max(2e3).optional()
});
var FileCoverageSchema = z42.strictObject({
  path: ReviewPathSchema,
  state: z42.enum(fileStates),
  hunks_reviewed: z42.number().int().min(0).optional(),
  note: z42.string().max(2e3).optional()
});
var FlightRulesExtensionSchema = z42.strictObject({
  charterCoverage: z42.strictObject({
    charters: z42.array(z42.string().min(1)).min(1),
    mandates: z42.array(MandateCoverageSchema)
  }),
  coverage: z42.strictObject({ files: z42.array(FileCoverageSchema) }).optional(),
  lint: z42.strictObject({
    status: LintStatusSchema,
    detail: z42.string().min(1).max(2e3)
  }),
  counts: z42.strictObject({
    tierA: z42.number().int().min(0),
    tierB: z42.number().int().min(0),
    holistic: z42.number().int().min(0)
  })
});
var OptionsSchema = z42.strictObject({
  lintStatuses: z42.array(LintStatusSchema).min(1).optional(),
  mandateStates: z42.array(MandateStateSchema).min(1).optional()
});
var ReviewLikeSchema = z42.object({
  review_complete: z42.boolean(),
  incomplete_reason: z42.string().optional(),
  extensions: z42.record(z42.string(), z42.unknown()).optional()
});
var ProblemsInputSchema = z42.object({
  review: ReviewLikeSchema,
  tierA: z42.array(z42.string()),
  charters: z42.array(z42.string()),
  options: OptionsSchema.optional()
});
var FileCoverageInputSchema = z42.object({
  review: ReviewLikeSchema,
  changedPaths: z42.array(ReviewPathSchema)
});
var TransportSchemaSchema = z42.looseObject({
  properties: z42.record(z42.string(), z42.unknown()),
  required: z42.array(z42.string())
});
var FlightRulesExtensions = class {
  defaults;
  constructor(props = {}) {
    this.defaults = OptionsSchema.parse(props);
  }
  problems(input) {
    const { review, tierA, charters, options } = ProblemsInputSchema.parse(input);
    const problems = [];
    if (!review.review_complete)
      problems.push(
        `the reviewer reported an incomplete review: ${review.incomplete_reason || "no reason given"}`
      );
    const parsed = this.extensionSchema({
      lintStatuses: [...lintStatuses],
      mandateStates: [...mandateStates]
    }).safeParse(review.extensions?.flight_rules);
    if (!parsed.success) {
      problems.push(
        `extensions.flight_rules is missing or invalid: ${parsed.error.issues[0]?.message ?? "unknown"}`
      );
      return problems;
    }
    const { lintStatuses: lint, mandateStates: states } = this.resolve(options);
    const extension = parsed.data;
    if (!lint.includes(extension.lint.status))
      problems.push(`lint status ${extension.lint.status} is not allowed`);
    const disallowed = extension.charterCoverage.mandates.filter(
      (mandate) => !states.includes(mandate.state)
    );
    if (disallowed.length > 0)
      problems.push(
        `mandate state is not allowed for ${disallowed.map((mandate) => `${mandate.id} (${mandate.state})`).join(", ")}`
      );
    const coverage = extension.charterCoverage;
    const missingCharters = charters.filter(
      (id) => !coverage.charters.includes(id)
    );
    if (missingCharters.length > 0)
      problems.push(`charter coverage omits ${missingCharters.join(", ")}`);
    const accounted = new Set(coverage.mandates.map((mandate) => mandate.id));
    const missing = tierA.filter((id) => !accounted.has(id));
    if (missing.length > 0)
      problems.push(`Tier A coverage omits ${missing.join(", ")}`);
    return problems;
  }
  fileCoverageProblems(input) {
    const { review, changedPaths } = FileCoverageInputSchema.parse(input);
    const parsed = FlightRulesExtensionSchema.safeParse(
      review.extensions?.flight_rules
    );
    if (!parsed.success) return [];
    const listed = (parsed.data.coverage?.files ?? []).map((file) => file.path);
    const problems = [];
    const accounted = new Set(listed);
    const missing = [...new Set(changedPaths)].filter(
      (path) => !accounted.has(path)
    );
    if (missing.length > 0)
      problems.push(`file coverage omits ${missing.join(", ")}`);
    const seen = /* @__PURE__ */ new Set();
    const duplicated = /* @__PURE__ */ new Set();
    for (const path of listed) {
      if (seen.has(path) && !duplicated.has(path)) {
        duplicated.add(path);
        problems.push(`file coverage lists ${path} twice`);
      }
      seen.add(path);
    }
    return problems;
  }
  withExtension(transportSchema, options) {
    const transport = structuredClone(
      TransportSchemaSchema.parse(transportSchema)
    );
    const { lintStatuses: lint, mandateStates: states } = this.resolve(
      OptionsSchema.parse(options ?? {})
    );
    const restricted = this.extensionSchema({
      lintStatuses: lint,
      mandateStates: states
    });
    const extension = {
      ...z42.toJSONSchema(restricted, { target: "draft-07" })
    };
    delete extension.$schema;
    return {
      ...transport,
      properties: {
        ...transport.properties,
        extensions: {
          type: "object",
          properties: { flight_rules: extension },
          required: ["flight_rules"],
          additionalProperties: false
        }
      },
      required: [.../* @__PURE__ */ new Set([...transport.required, "extensions"])]
    };
  }
  extensionSchema(allowed) {
    const { charterCoverage, lint } = FlightRulesExtensionSchema.shape;
    return FlightRulesExtensionSchema.extend({
      charterCoverage: charterCoverage.extend({
        mandates: z42.array(
          MandateCoverageSchema.extend({
            state: z42.enum(allowed.mandateStates)
          })
        )
      }),
      lint: lint.extend({ status: z42.enum(allowed.lintStatuses) })
    });
  }
  resolve(options) {
    return {
      lintStatuses: options?.lintStatuses ?? this.defaults.lintStatuses ?? [...lintStatuses],
      mandateStates: options?.mandateStates ?? this.defaults.mandateStates ?? [...mandateStates]
    };
  }
};

// src/code-review/review-ensemble.ts
import { createHash as createHash2 } from "node:crypto";
import { z as z43 } from "zod";
var VerdictSchema = z43.strictObject({
  key: z43.string().regex(/^[a-f0-9]{16}$/),
  verdict: z43.enum(["confirmed", "rejected"]),
  reason: z43.string()
}).refine(
  (value) => value.verdict !== "rejected" || value.reason.trim().length > 0,
  {
    message: "a rejected verdict requires a reason",
    path: ["reason"]
  }
);
var mandateStrictness = {
  not_applicable: 0,
  waived: 1,
  reviewed: 2,
  enforced: 3
};
var fileStrictness = {
  not_applicable: 0,
  skipped_generated: 1,
  skipped_binary: 1,
  reviewed: 2
};
var severityRank = { trivial: 0, minor: 1, major: 2, critical: 3 };
var typeRank = { clarify: 1, fix: 2, decide: 3 };
var similarityThreshold = 0.5;
var ReviewEnsemble = class _ReviewEnsemble {
  static key(finding) {
    const text = [
      finding.path,
      finding.start_line ?? "",
      finding.line,
      finding.subject
    ].join("|");
    return createHash2("sha256").update(text).digest("hex").slice(0, 16);
  }
  static merge(input) {
    const { primary } = input;
    _ReviewEnsemble.checkLenses(input.lenses, primary);
    const lenses = input.lenses.map((lens) => reviewContract.parse(lens));
    const lead = lenses[primary];
    if (lead === void 0)
      throw new InvalidReviewError("primary lens index is out of range");
    const groups = _ReviewEnsemble.group(lenses);
    const trace = [];
    const findings = [];
    for (const members of groups) {
      findings.push(_ReviewEnsemble.combine(members));
      const survivor = members[0];
      if (members.length > 1 && survivor !== void 0) {
        trace.push({
          survivor: _ReviewEnsemble.key(survivor.finding),
          merged: members.slice(1).map((member) => _ReviewEnsemble.key(member.finding)),
          lens_indexes: [...new Set(members.map((member) => member.lens))]
        });
      }
    }
    const incomplete = lenses.filter((lens) => !lens.review_complete);
    const reasons = incomplete.map((lens) => lens.incomplete_reason?.trim() ?? "").filter((reason) => reason.length > 0);
    const extensions = _ReviewEnsemble.extensions(lenses, primary);
    const draft = {
      contract_version: lead.contract_version,
      schema_revision: lead.schema_revision,
      head_sha: lead.head_sha,
      summary: lead.summary,
      outcome: lead.outcome,
      outcome_reason: lead.outcome_reason,
      remaining_risk: lead.remaining_risk,
      review_complete: incomplete.length === 0,
      ...incomplete.length === 0 ? {} : { incomplete_reason: [...new Set(reasons)].join("; ") },
      findings,
      prior_findings: _ReviewEnsemble.priorFindings(lenses, primary),
      ...extensions === void 0 ? {} : { extensions }
    };
    const normalized = reviewContract.parse(draft);
    const outcome = _ReviewEnsemble.outcome(normalized, lead.outcome);
    return { review: reviewContract.parse({ ...normalized, outcome }), trace };
  }
  static applyVerdicts(review, verdicts) {
    const parsed = reviewContract.parse(review);
    const checked = z43.array(VerdictSchema).parse(verdicts);
    const problems = [];
    const byKey = /* @__PURE__ */ new Map();
    for (const verdict of checked) {
      if (byKey.has(verdict.key))
        problems.push(`duplicate verdict for key ${verdict.key}`);
      else byKey.set(verdict.key, verdict);
    }
    const known = new Set(
      parsed.findings.map((finding) => _ReviewEnsemble.key(finding))
    );
    for (const key of byKey.keys()) {
      if (!known.has(key)) problems.push(`unknown verdict key ${key}`);
    }
    const dropped = [];
    const kept = parsed.findings.filter((finding) => {
      const key = _ReviewEnsemble.key(finding);
      const verdict = byKey.get(key);
      if (verdict?.verdict !== "rejected") return true;
      dropped.push({ key, reason: verdict.reason });
      return false;
    });
    if (dropped.length === 0) return { review: parsed, dropped, problems };
    const filtered = { ...parsed, findings: kept };
    const outcome = _ReviewEnsemble.outcome(
      reviewContract.parse(filtered),
      parsed.outcome
    );
    return {
      review: reviewContract.parse({ ...filtered, outcome }),
      dropped,
      problems
    };
  }
  static checkLenses(lenses, primary) {
    const first = lenses[0];
    if (first === void 0)
      throw new InvalidReviewError("an ensemble needs at least one lens");
    if (!Number.isInteger(primary) || primary < 0 || primary >= lenses.length) {
      throw new InvalidReviewError("primary lens index is out of range");
    }
    for (const lens of lenses) {
      if (lens.head_sha !== first.head_sha) {
        throw new InvalidReviewError("lenses reviewed different heads");
      }
      if (lens.contract_version !== first.contract_version) {
        throw new InvalidReviewError("lenses use different contract versions");
      }
      if (lens.schema_revision !== first.schema_revision) {
        throw new InvalidReviewError("lenses use different schema revisions");
      }
    }
  }
  static group(lenses) {
    const groups = [];
    lenses.forEach((lens, index) => {
      for (const finding of lens.findings) {
        const home = groups.find((members) => {
          const survivor = members[0];
          return survivor !== void 0 && members.every((member) => member.lens !== index) && _ReviewEnsemble.sameIssue(survivor.finding, finding);
        });
        if (home === void 0) groups.push([{ finding, lens: index }]);
        else home.push({ finding, lens: index });
      }
    });
    return groups;
  }
  static sameIssue(left, right) {
    if (left.path !== right.path) return false;
    if ("type" in left !== "type" in right) return false;
    if (!_ReviewEnsemble.overlaps(left, right)) return false;
    if (left.category !== void 0 && left.category === right.category)
      return true;
    return _ReviewEnsemble.similarity(left.subject, right.subject) >= similarityThreshold;
  }
  static overlaps(left, right) {
    if (left.line === 0 || right.line === 0) return left.line === right.line;
    const leftStart = left.start_line ?? left.line;
    const rightStart = right.start_line ?? right.line;
    return leftStart <= right.line && rightStart <= left.line;
  }
  static similarity(left, right) {
    const leftTokens = new Set(left.toLowerCase().match(/[a-z0-9]+/g) ?? []);
    const rightTokens = new Set(right.toLowerCase().match(/[a-z0-9]+/g) ?? []);
    const shared = [...leftTokens].filter(
      (token) => rightTokens.has(token)
    ).length;
    const union = leftTokens.size + rightTokens.size - shared;
    return union === 0 ? 0 : shared / union;
  }
  static combine(members) {
    const survivor = members[0]?.finding;
    if (survivor === void 0)
      throw new InvalidReviewError("cannot combine an empty group");
    if (!("type" in survivor)) return survivor;
    const actions = members.map((member) => member.finding).filter((finding) => "type" in finding);
    let winner = survivor.type;
    let severity = survivor.severity;
    for (const action of actions) {
      if (typeRank[action.type] > typeRank[winner]) winner = action.type;
      if (severityRank[action.severity] > severityRank[severity])
        severity = action.severity;
    }
    const merged = {
      ...survivor,
      type: winner,
      severity,
      blocking: actions.some((action) => action.blocking)
    };
    if (winner !== "decide" || survivor.type === "decide")
      return NewFindingSchema.parse(merged);
    const decision = actions.find(
      (action) => action.type === "decide"
    );
    return NewFindingSchema.parse({
      ...merged,
      details: decision?.details,
      resolved_when: decision?.resolved_when,
      decision_owner: decision?.decision_owner,
      decision_options: decision?.decision_options
    });
  }
  static priorFindings(lenses, primary) {
    const lead = lenses[primary];
    if (lead === void 0) return [];
    return lead.prior_findings.map((entry) => {
      if (entry.status === "still_open") return entry;
      for (const [index, lens] of lenses.entries()) {
        if (index === primary) continue;
        const veto = lens.prior_findings.find(
          (other) => other.id === entry.id && other.status === "still_open"
        );
        if (veto !== void 0) return veto;
      }
      return entry;
    });
  }
  static extensions(lenses, primary) {
    const own = lenses[primary]?.extensions;
    if (own?.["flight_rules"] === void 0) return own;
    const extensions = lenses.flatMap((lens) => {
      const raw = lens.extensions?.["flight_rules"];
      return raw === void 0 ? [] : [FlightRulesExtensionSchema.parse(raw)];
    });
    const lead = FlightRulesExtensionSchema.parse(own["flight_rules"]);
    const files = _ReviewEnsemble.unionFiles(extensions);
    const merged = {
      ...lead,
      charterCoverage: {
        ...lead.charterCoverage,
        mandates: _ReviewEnsemble.unionMandates(extensions)
      },
      ...files === void 0 ? {} : { coverage: { files } }
    };
    return { ...own, flight_rules: merged };
  }
  static unionMandates(extensions) {
    const union = /* @__PURE__ */ new Map();
    for (const mandate of extensions.flatMap(
      (entry) => entry.charterCoverage.mandates
    )) {
      const current = union.get(mandate.id);
      if (current === void 0) {
        union.set(mandate.id, mandate);
        continue;
      }
      const files = [.../* @__PURE__ */ new Set([...current.files, ...mandate.files])];
      const winner = mandateStrictness[mandate.state] > mandateStrictness[current.state] ? mandate : current;
      union.set(mandate.id, { ...winner, files });
    }
    return [...union.values()];
  }
  static unionFiles(extensions) {
    const lists = extensions.flatMap(
      (entry) => entry.coverage ? [entry.coverage.files] : []
    );
    if (lists.length === 0) return void 0;
    const union = /* @__PURE__ */ new Map();
    for (const file of lists.flat()) {
      const current = union.get(file.path);
      if (current === void 0) {
        union.set(file.path, file);
        continue;
      }
      const winner = fileStrictness[file.state] > fileStrictness[current.state] ? file : current;
      const hunks = [current.hunks_reviewed, file.hunks_reviewed].filter(
        (count2) => count2 !== void 0
      );
      union.set(file.path, {
        ...winner,
        ...hunks.length === 0 ? {} : { hunks_reviewed: Math.max(...hunks) }
      });
    }
    return [...union.values()];
  }
  static outcome(review, claimed) {
    if (!review.review_complete) return "INCOMPLETE";
    const blockers = review.findings.filter((finding) => finding.blocking);
    if (blockers.some((finding) => "type" in finding && finding.type === "decide")) {
      return "ESCALATE";
    }
    if (blockers.length > 0) return "CHANGES_NEEDED";
    return claimed === "CHANGES_NEEDED" || claimed === "ESCALATE" ? "APPROVED" : claimed;
  }
};

// src/code-review/late-finding-gate.ts
var LateFindingGate = class _LateFindingGate {
  classify(finding, options) {
    const parsed = NewFindingSchema.parse(finding);
    const threshold = SeveritySchema.parse(options.threshold ?? "critical");
    if (options.changes === void 0 || parsed.line <= 0) {
      return "post";
    }
    if (options.changes.touches(parsed.path, parsed.line, parsed.start_line)) {
      return "post";
    }
    if ("severity" in parsed && _LateFindingGate.RANK[parsed.severity] >= _LateFindingGate.RANK[threshold]) {
      return "post";
    }
    return "defer";
  }
  static RANK = {
    critical: 3,
    major: 2,
    minor: 1,
    trivial: 0
  };
};

// src/code-review/nit-fix-round-gate.ts
import { z as z44 } from "zod";
var NitFixRoundStateSchema = z44.strictObject({
  version: z44.literal(1),
  rounds: z44.number().int().nonnegative().describe("Nit-fix rounds already reviewed on this PR."),
  nitpicks_head_sha: HeadShaSchema.optional().describe(
    "Absent until an APPROVED review leaves optional nitpicks."
  )
});
var NitFixRoundGate = class _NitFixRoundGate {
  phase(options) {
    const rounds = z44.number().int().nonnegative().parse(options.rounds);
    if (rounds >= 1) {
      return "capped";
    }
    if (options.approvedWithNitpicks && options.changes !== void 0) {
      return "nit-fix";
    }
    return "none";
  }
  classify(finding, options) {
    const phase = this.phase(options);
    if (phase === "none") {
      return void 0;
    }
    const parsed = NewFindingSchema.parse(finding);
    const threshold = phase === "capped" ? "critical" : SeveritySchema.parse(options.threshold ?? "major");
    const severe = "severity" in parsed && LateFindingGate.RANK[parsed.severity] >= LateFindingGate.RANK[threshold];
    const critical = "severity" in parsed && parsed.severity === "critical";
    if (!critical && !_NitFixRoundGate.inScope(options.changes, parsed.path, parsed.line, parsed.start_line)) {
      return "drop";
    }
    return parsed.blocking && severe ? "block" : "post-non-blocking";
  }
  static inScope(changes, path, line, startLine) {
    if (changes === void 0) {
      return true;
    }
    if (line <= 0) {
      return false;
    }
    for (let at = startLine ?? line; at <= line; at += 1) {
      if (!changes.touches(path, at)) {
        return false;
      }
    }
    return true;
  }
};

// src/code-review/optional-nitpicks.ts
import { createHash as createHash3 } from "node:crypto";
import { z as z45 } from "zod";
var OptionalNitpickEntrySchema = z45.strictObject({
  fingerprint: z45.string().regex(/^[a-f0-9]{16}$/).describe("Stable across passes for the same path, category and subject."),
  path: ReviewPathSchema,
  start_line: z45.number().int().positive().optional(),
  line: z45.number().int().nonnegative(),
  severity: SeveritySchema.optional().describe("Absent for informational findings."),
  category: CategorySchema.optional(),
  subject: z45.string(),
  details: z45.string().optional().describe("The finding's details, or its discussion when it has none.")
});
var OptionalNitpickBundleSchema = z45.strictObject({
  version: z45.literal(1),
  entries: z45.array(OptionalNitpickEntrySchema)
});
var OptionalNitpicks = class {
  fingerprint(finding) {
    const parsed = NewFindingSchema.parse(finding);
    const subject = parsed.subject.trim().toLowerCase().replace(/\s+/g, " ");
    return createHash3("sha256").update(`${parsed.path}|${parsed.category ?? ""}|${subject}`).digest("hex").slice(0, 16);
  }
  entry(finding) {
    const parsed = NewFindingSchema.parse(finding);
    return OptionalNitpickEntrySchema.parse({
      fingerprint: this.fingerprint(parsed),
      path: parsed.path,
      ...parsed.start_line === void 0 ? {} : { start_line: parsed.start_line },
      line: parsed.line,
      ..."severity" in parsed ? { severity: parsed.severity } : {},
      ...parsed.category === void 0 ? {} : { category: parsed.category },
      subject: parsed.subject,
      details: parsed.details ?? parsed.discussion
    });
  }
  merge(existing, incoming) {
    const bundle = OptionalNitpickBundleSchema.parse(existing);
    const entries = new Map(bundle.entries.map((entry) => [entry.fingerprint, entry]));
    for (const fresh of z45.array(OptionalNitpickEntrySchema).parse(incoming)) {
      const seen = entries.get(fresh.fingerprint);
      if (seen === void 0) {
        entries.set(fresh.fingerprint, fresh);
        continue;
      }
      entries.set(fresh.fingerprint, {
        fingerprint: seen.fingerprint,
        path: seen.path,
        line: fresh.line,
        ...fresh.start_line === void 0 ? {} : { start_line: fresh.start_line },
        ...fresh.severity === void 0 ? {} : { severity: fresh.severity },
        ...seen.category === void 0 ? {} : { category: seen.category },
        subject: seen.subject,
        ...seen.details === void 0 ? {} : { details: seen.details }
      });
    }
    return { version: 1, entries: [...entries.values()] };
  }
};

// src/code-review/follow-up-bundles.ts
var FollowUpEntrySchema = OptionalNitpickEntrySchema;
var FollowUpBundleSchema = OptionalNitpickBundleSchema;
var FollowUpBundles = class extends OptionalNitpicks {
};
export {
  ActionableFindingSchema,
  CategorySchema,
  DecisionAnswerSchema,
  EvidenceReviewPlanner,
  FileCoverageSchema,
  FileReviewPolicy,
  FindingRecordSchema,
  FlightRulesExtensionSchema,
  FlightRulesExtensions,
  FollowUpBundleSchema,
  FollowUpBundles,
  FollowUpEntrySchema,
  GhReviewGitHubApi,
  GitHubReviewVerifier,
  InvalidReviewError,
  JsonReviewCodec,
  LateFindingGate,
  LintStatusSchema,
  MandateCoverageSchema,
  MandateStateSchema,
  NewFindingSchema,
  NitFixRoundGate,
  NitFixRoundStateSchema,
  OptionalNitpickBundleSchema,
  OptionalNitpickEntrySchema,
  OptionalNitpicks,
  PriorFindingSchema,
  ReviewEnsemble,
  ReviewEvidenceSchema,
  ReviewPolicyError,
  ReviewSchema,
  ReviewStateSchema,
  SeveritySchema,
  StoredFindingSchema,
  TransportReviewSchema,
  UnifiedDiffChanges,
  ValidatedReviewVerifier,
  VerdictSchema,
  ZodReviewContract,
  reviewContract,
  reviewContractVersion2 as reviewContractVersion,
  reviewSchemaRevision2 as reviewSchemaRevision
};
