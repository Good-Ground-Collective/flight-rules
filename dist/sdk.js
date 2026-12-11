// src/sdk/instruction-catalog-core.ts
import { existsSync, readFileSync as readFileSync2, readdirSync as readdirSync2, realpathSync, statSync } from "node:fs";
import { basename as basename2, dirname, isAbsolute, join as join2, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { z as z3 } from "zod";

// src/agents/agent-registry/agent-registry.ts
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { z as z2 } from "zod";

// src/agents/agent-frontmatter/agent-frontmatter.ts
import { parse as parseYaml } from "yaml";

// src/agents/agent-frontmatter/agent-frontmatter.schema.ts
import { z } from "zod";
var agentCapabilities = ["read", "edit", "shell", "web", "spawn", "ask"];
var modelTiers = ["standard", "escalated", "expert"];
var reasoningLevels = ["low", "medium", "high"];
var claudeAgentColors = ["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan"];
var AgentCapabilitySchema = z.enum(agentCapabilities);
var ModelTierSchema = z.enum(modelTiers);
var AgentFrontmatterSchema = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9-]*$/),
  description: z.string().min(1),
  capabilities: z.array(AgentCapabilitySchema).min(1).refine(
    (capabilities) => new Set(capabilities).size === capabilities.length,
    { message: "duplicate capability" }
  ),
  model: ModelTierSchema,
  modelReason: z.string().trim().min(1).optional(),
  reasoning: z.enum(reasoningLevels).optional(),
  sandbox: z.strictObject({
    fs: z.enum(["read-only", "workspace-write"]),
    network: z.enum(["none", "enabled"])
  }).optional(),
  dispatch: z.strictObject({
    maxConcurrent: z.int().positive(),
    maxDepth: z.int().positive()
  }).optional(),
  "x-claude": z.strictObject({ color: z.enum(claudeAgentColors).optional() }).optional()
});
var AgentRegistrationSchema = AgentFrontmatterSchema.refine(
  (agent) => agent.model !== "expert" || agent.modelReason !== void 0,
  { message: "expert tier requires modelReason", path: ["modelReason"] }
);

// src/agents/agent-frontmatter/agent-frontmatter.ts
var MissingFrontmatterError = class extends Error {
  name = "MissingFrontmatterError";
};
var YamlAgentFrontmatterParser = class {
  parse(markdown) {
    const match = /^---\r?\n([\s\S]*?)^---(?:\r?\n|$)/m.exec(markdown);
    if (match === null || match.index !== 0 || match[1] === void 0) {
      throw new MissingFrontmatterError("agent file has no leading --- frontmatter block");
    }
    const raw = parseYaml(match[1]);
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      throw new MissingFrontmatterError("frontmatter is not a YAML mapping");
    }
    return AgentFrontmatterSchema.parse(raw);
  }
};
var agentFrontmatterParser = new YamlAgentFrontmatterParser();

// src/agents/agent-registry/agent-registry.ts
var AgentNameSchema = AgentFrontmatterSchema.shape.name;
var AgentVariantSchema = z2.strictObject({
  name: AgentNameSchema,
  extends: AgentNameSchema,
  description: AgentFrontmatterSchema.shape.description,
  model: ModelTierSchema,
  modelReason: z2.string().trim().min(1).optional()
});
var AgentVariantsSchema = z2.array(AgentVariantSchema);
var InvalidAgentDefinitionError = class extends Error {
  name = "InvalidAgentDefinitionError";
};
var FileAgentRegistry = class {
  load(directory) {
    const agents = readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".md")).sort((a, b) => a.name.localeCompare(b.name)).map((entry) => {
      const markdown = readFileSync(join(directory, entry.name), "utf8");
      const frontmatter = AgentRegistrationSchema.parse(agentFrontmatterParser.parse(markdown));
      const body = markdown.replace(/^---\r?\n[\s\S]*?^---(?:\r?\n|$)/m, "");
      if (frontmatter.name !== basename(entry.name, ".md") || body.trim() === "") {
        throw new InvalidAgentDefinitionError(`Agent ${entry.name} needs a matching name and a nonempty prompt`);
      }
      return { frontmatter, body };
    });
    const canonical = new Map(agents.map((agent) => [agent.frontmatter.name, agent]));
    const names = new Set(canonical.keys());
    const variants = AgentVariantsSchema.parse(JSON.parse(readFileSync(join(directory, "variants.json"), "utf8")));
    for (const variant of variants) {
      const base = canonical.get(variant.extends);
      if (base === void 0 || names.has(variant.name)) {
        throw new InvalidAgentDefinitionError(`Variant ${variant.name} needs a unique name and canonical base ${variant.extends}`);
      }
      const { name, description, model, modelReason } = variant;
      const frontmatter = AgentRegistrationSchema.parse({
        ...base.frontmatter,
        name,
        description,
        model,
        modelReason
      });
      agents.push({ frontmatter, body: base.body });
      names.add(variant.name);
    }
    return agents.sort((a, b) => a.frontmatter.name.localeCompare(b.frontmatter.name));
  }
};

// src/sdk/instruction-catalog-core.ts
var CatalogPropsSchema = z3.strictObject({
  moduleUrl: z3.string().min(1),
  env: z3.record(z3.string(), z3.string().optional())
});
var ResourceNameSchema = z3.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
var UnknownInstructionError = class extends Error {
  name = "UnknownInstructionError";
};
var InstructionsUnavailableError = class extends Error {
  name = "InstructionsUnavailableError";
};
var UnsafeInstructionPathError = class extends Error {
  name = "UnsafeInstructionPathError";
};
var ModulePackageHomeLocator = class {
  locate(props) {
    const parsed = CatalogPropsSchema.parse({ ...props, env: { ...props.env } });
    const override = parsed.env["FLIGHT_RULES_HOME"]?.trim();
    if (override) return override;
    const moduleDirectory = dirname(fileURLToPath(parsed.moduleUrl));
    if (basename2(moduleDirectory) === "sdk") return resolve(moduleDirectory, "../..");
    const bindingParent = dirname(moduleDirectory);
    if (basename2(bindingParent) === "sdk" && basename2(dirname(bindingParent)) === "src") {
      return resolve(moduleDirectory, "../../..");
    }
    return resolve(moduleDirectory, "..");
  }
};
var packageHomeLocator = new ModulePackageHomeLocator();
var FileInstructionCatalog = class {
  skillDir;
  agentDir;
  agents;
  constructor(props) {
    const parsed = CatalogPropsSchema.parse({ ...props, env: { ...props.env } });
    const home = packageHomeLocator.locate(parsed);
    this.skillDir = this.findResourceDirectory(home, ["skills"]);
    this.agentDir = this.findResourceDirectory(home, [
      "bin/resources/agents",
      "agents",
      "resources/agents"
    ]);
    this.safePath(join2(this.agentDir, "variants.json"), this.agentDir);
    this.agents = new Map(
      new FileAgentRegistry().load(this.agentDir).map((agent) => [agent.frontmatter.name, agent])
    );
  }
  listSkills() {
    return readdirSync2(this.skillDir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && entry.name === "SKILL.md").map((entry) => relative(this.skillDir, join2(entry.parentPath, entry.name)).split(sep)[0]).filter((name) => name !== void 0).sort();
  }
  loadSkill(name) {
    const parsed = ResourceNameSchema.safeParse(name);
    if (!parsed.success) throw new UnsafeInstructionPathError(`Invalid skill name: ${name}`);
    const path = join2(this.skillDir, parsed.data, "SKILL.md");
    return {
      name: parsed.data,
      path: this.safePath(path, this.skillDir),
      contents: readFileSync2(this.safePath(path, this.skillDir), "utf8")
    };
  }
  listAgents() {
    return [...this.agents.keys()].sort();
  }
  loadAgent(name) {
    const parsed = ResourceNameSchema.safeParse(name);
    if (!parsed.success) throw new UnsafeInstructionPathError(`Invalid agent name: ${name}`);
    const agent = this.agents.get(parsed.data);
    if (agent === void 0) throw new UnknownInstructionError(`Unknown agent "${name}"`);
    return agent;
  }
  findResourceDirectory(home, candidates) {
    if (!existsSync(home) || !statSync(home).isDirectory()) {
      throw new InstructionsUnavailableError(
        `The flight-rules installation directory is unavailable: ${home}`
      );
    }
    const installationRoot = realpathSync(home);
    for (const candidate of candidates) {
      const path = resolve(installationRoot, candidate);
      if (!existsSync(path) || !statSync(path).isDirectory()) continue;
      const realPath = realpathSync(path);
      const relativePath = relative(installationRoot, realPath);
      if (relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
        throw new UnsafeInstructionPathError(
          `Instruction directory escapes its installation home: ${path}`
        );
      }
      return realPath;
    }
    throw new InstructionsUnavailableError(`Canonical resources are unavailable under ${home}`);
  }
  safePath(path, root) {
    if (!isAbsolute(path) || !existsSync(path) || !statSync(path).isFile())
      throw new UnknownInstructionError(`Unknown instruction resource: ${path}`);
    const realPath = realpathSync(path);
    const relativePath = relative(root, realPath);
    if (relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
      throw new UnsafeInstructionPathError(
        `Instruction resource escapes its installation directory: ${path}`
      );
    }
    return realPath;
  }
};

// src/sdk/instruction-catalog.ts
var instructionCatalog = new FileInstructionCatalog({
  moduleUrl: import.meta.url,
  env: process.env
});

// src/sdk/report-codec.ts
import { z as z7 } from "zod";
import { parse as parseYaml2 } from "yaml";

// src/orchestration/implementation-loop.schema.ts
import { z as z5 } from "zod";

// src/orchestration/orchestration.schema.ts
import { isAbsolute as isAbsolute2, relative as relative2, sep as sep2 } from "node:path";
import { z as z4 } from "zod";
var OrchestrationTextSchema = z4.string().refine((value) => value.trim().length > 0, "must not be blank");
var AbsolutePathSchema = OrchestrationTextSchema.refine(
  isAbsolute2,
  "must be an absolute path on this host"
);
var CapabilityNameSchema = z4.string().regex(/^[a-z][a-zA-Z0-9:.-]*$/);
var RunContextObjectSchema = z4.strictObject({
  runId: OrchestrationTextSchema,
  taskId: OrchestrationTextSchema,
  cwd: AbsolutePathSchema,
  repositoryRoot: AbsolutePathSchema,
  baseRef: OrchestrationTextSchema,
  skill: OrchestrationTextSchema
});
var RunContextSchema = RunContextObjectSchema.refine((value) => {
  const path = relative2(value.repositoryRoot, value.cwd);
  return path !== ".." && !path.startsWith(`..${sep2}`) && !isAbsolute2(path);
}, "working directory must be inside the active repository root");
var CallerContextSchema = RunContextSchema.safeExtend({ attempt: z4.int().positive() });
var CapabilityEvidenceSchema = z4.discriminatedUnion("state", [
  z4.strictObject({ state: z4.literal("available"), evidence: OrchestrationTextSchema }),
  z4.strictObject({
    state: z4.enum(["denied", "unknown"]),
    evidence: OrchestrationTextSchema,
    remedy: OrchestrationTextSchema
  })
]);
var AdapterLimitsSchema = z4.strictObject({
  maxConcurrent: z4.int().nonnegative().nullable(),
  activeWorkers: z4.int().nonnegative(),
  currentDepth: z4.int().nonnegative(),
  maxDepth: z4.int().nonnegative().nullable(),
  source: OrchestrationTextSchema
});
var RuntimeSnapshotSchema = z4.strictObject({
  context: CallerContextSchema,
  host: z4.strictObject({ name: OrchestrationTextSchema, version: OrchestrationTextSchema }),
  observedAt: z4.iso.datetime(),
  agent: AgentFrontmatterSchema.shape.name.nullable(),
  spawn: CapabilityEvidenceSchema,
  ask: CapabilityEvidenceSchema,
  permissions: z4.record(CapabilityNameSchema, CapabilityEvidenceSchema),
  limits: AdapterLimitsSchema
});
var DispatchRequestSchema = z4.strictObject({
  id: OrchestrationTextSchema,
  agent: AgentFrontmatterSchema.shape.name,
  context: CallerContextSchema,
  input: z4.record(z4.string(), z4.json()),
  requiredCapabilities: z4.array(CapabilityNameSchema).optional()
});
var OrchestrationFailureSchema = z4.strictObject({
  code: z4.enum([
    "UNKNOWN_AGENT",
    "UNSUPPORTED_AGENT_SETTINGS",
    "CONTEXT_MISMATCH",
    "CAPABILITY_DENIED",
    "CAPABILITY_UNKNOWN",
    "DISPATCH_UNAVAILABLE",
    "LIMITS_UNKNOWN",
    "CAPACITY_EXHAUSTED",
    "DEPTH_EXCEEDED",
    "QUESTIONS_DISABLED",
    "QUESTIONS_UNAVAILABLE",
    "INVALID_HANDOFF",
    "INVALID_REPORT",
    "INVALID_HISTORY",
    "OPEN_QUESTIONS",
    "UNVERIFIABLE",
    "ATTEMPTS_EXHAUSTED",
    "EXECUTION_FAILED",
    "CANCELLED"
  ]),
  message: OrchestrationTextSchema,
  remedy: OrchestrationTextSchema,
  capability: CapabilityNameSchema.optional()
});
var OutcomeIdentitySchema = z4.strictObject({
  dispatchId: OrchestrationTextSchema,
  agent: AgentFrontmatterSchema.shape.name,
  context: CallerContextSchema
});
var DispatchOutcomeSchema = z4.discriminatedUnion("status", [
  OutcomeIdentitySchema.extend({
    status: z4.literal("completed"),
    report: z4.record(z4.string(), z4.json())
  }),
  OutcomeIdentitySchema.extend({
    status: z4.enum(["failed", "unavailable"]),
    failure: OrchestrationFailureSchema
  })
]);
var QuestionRequestSchema = z4.strictObject({
  context: CallerContextSchema,
  question: OrchestrationTextSchema,
  allowHumanQuestions: z4.boolean()
});
var SiblingSkillRequestSchema = z4.strictObject({
  context: CallerContextSchema,
  skill: OrchestrationTextSchema,
  input: z4.record(z4.string(), z4.json())
});

// src/orchestration/implementation-loop.schema.ts
var ImplementationReportSchema = z5.strictObject({
  summary: OrchestrationTextSchema,
  filesChanged: z5.array(
    z5.strictObject({ path: OrchestrationTextSchema, why: OrchestrationTextSchema })
  ),
  testsRun: z5.array(
    z5.strictObject({ command: OrchestrationTextSchema, result: OrchestrationTextSchema })
  ),
  approach: OrchestrationTextSchema,
  openQuestions: z5.array(OrchestrationTextSchema).optional()
});
var CriterionResultSchema = z5.strictObject({
  criterion: OrchestrationTextSchema,
  verdict: z5.enum(["PASS", "FAIL", "UNVERIFIABLE"]),
  evidence: OrchestrationTextSchema
});
var VerificationReportSchema = z5.strictObject({
  summary: OrchestrationTextSchema,
  criteria: z5.array(CriterionResultSchema).min(1),
  charterConcerns: z5.array(OrchestrationTextSchema).optional(),
  openQuestions: z5.array(OrchestrationTextSchema).optional(),
  verified: z5.boolean()
}).refine(
  (report) => report.verified === report.criteria.every((criterion) => criterion.verdict === "PASS"),
  "verified must agree with every itemized verdict"
);
var HandoffRecordSchema = z5.strictObject({
  request: DispatchRequestSchema,
  outcome: z5.unknown()
});
var ImplementationRunSchema = z5.strictObject({
  context: RunContextSchema,
  criteria: z5.array(OrchestrationTextSchema).min(1).refine((criteria) => new Set(criteria).size === criteria.length, "criteria must be distinct"),
  implementationInput: z5.record(z5.string(), z5.json()).refine(
    (input) => !Object.hasOwn(input, "verifierFailures"),
    "verifierFailures is reserved for validated retry evidence"
  ),
  history: z5.array(
    z5.strictObject({ implementation: HandoffRecordSchema, verification: HandoffRecordSchema })
  ).max(3)
});

// src/orchestration/review-triage.schema.ts
import { z as z6 } from "zod";
var FindingDispositionSchema = z6.discriminatedUnion("disposition", [
  z6.strictObject({
    id: OrchestrationTextSchema,
    disposition: z6.literal("fix"),
    evidence: OrchestrationTextSchema,
    criterion: OrchestrationTextSchema
  }),
  z6.strictObject({
    id: OrchestrationTextSchema,
    disposition: z6.literal("ignore"),
    evidence: OrchestrationTextSchema
  }),
  z6.strictObject({
    id: OrchestrationTextSchema,
    disposition: z6.literal("needs_input"),
    evidence: OrchestrationTextSchema,
    question: OrchestrationTextSchema
  })
]);
var ReviewTriageReportSchema = z6.strictObject({
  summary: OrchestrationTextSchema,
  headSha: z6.string().regex(/^[a-f0-9]{40}$/),
  findings: z6.array(FindingDispositionSchema).refine(
    (findings) => new Set(findings.map((finding) => finding.id)).size === findings.length,
    "Each finding must have exactly one disposition"
  ),
  openQuestions: z6.array(OrchestrationTextSchema).optional()
}).refine(
  (report) => report.findings.every(
    (finding) => finding.disposition !== "needs_input" || report.openQuestions?.includes(finding.question)
  ),
  "Every needs_input question must also appear in openQuestions"
);

// src/sdk/report-codec.ts
var reportText = OrchestrationTextSchema;
var JsonReportValueSchema = z7.json();
var InternalResearchSchema = z7.strictObject({
  files: z7.array(z7.strictObject({ path: reportText, why: reportText })),
  patterns: z7.array(reportText),
  integrationPoints: z7.array(reportText),
  risks: z7.array(reportText)
});
var ExternalResearchSchema = z7.strictObject({
  answer: reportText,
  sources: z7.array(z7.strictObject({ url: z7.url(), title: reportText })),
  exampleUsage: reportText.nullable(),
  caveats: z7.array(reportText)
});
var ResearchReportSchema = z7.strictObject({
  summary: reportText,
  confidence: z7.enum(["low", "med", "high"]),
  internal: InternalResearchSchema.optional(),
  external: ExternalResearchSchema.optional()
});
var EvidenceSchema = z7.strictObject({
  dir: reportText,
  items: z7.array(
    z7.strictObject({
      path: reportText,
      kind: z7.enum(["image", "video", "text"]),
      phase: z7.enum(["before", "after"]),
      caption: reportText
    })
  )
});
var QaReproduceSchema = z7.discriminatedUnion("reproduced", [
  z7.strictObject({
    summary: reportText,
    reproduced: z7.literal(true),
    needs: z7.array(reportText).optional(),
    steps: z7.array(reportText),
    after: z7.array(reportText),
    rootCause: reportText,
    trapForQA: reportText,
    fixedWhen: z7.array(reportText),
    evidence: EvidenceSchema,
    openQuestions: z7.array(reportText).optional()
  }),
  z7.strictObject({
    summary: reportText,
    reproduced: z7.literal(false),
    reason: reportText,
    needs: z7.array(reportText).optional(),
    evidence: EvidenceSchema,
    openQuestions: z7.array(reportText).optional()
  })
]);
var QaVerifySchema = z7.strictObject({
  summary: reportText,
  items: z7.array(
    z7.strictObject({
      item: reportText,
      verdict: z7.enum(["PASS", "FAIL", "UNVERIFIABLE"]),
      evidence: reportText
    })
  ),
  evidence: EvidenceSchema,
  verified: z7.boolean(),
  needs: z7.array(reportText).optional(),
  openQuestions: z7.array(reportText).optional()
}).refine(
  (report) => report.verified === report.items.every((item) => item.verdict === "PASS"),
  "verified must agree with every item verdict"
);
var WriterFindingSchema = z7.strictObject({
  excerpt: reportText,
  location: reportText,
  mandate: reportText,
  problem: reportText,
  suggestion: reportText
});
var WriterFeedbackSchema = z7.strictObject({
  summary: reportText,
  verdict: z7.enum(["CLEAN", "MINOR", "HEAVY"]),
  findings: z7.array(WriterFindingSchema),
  strengths: z7.array(reportText),
  openQuestions: z7.array(reportText).optional()
});
var WriterChangeSchema = z7.strictObject({
  before: reportText,
  after: reportText,
  mandate: reportText,
  why: reportText
});
var WriterRewriteSchema = z7.strictObject({
  summary: reportText,
  verdict: z7.enum(["CLEAN", "MINOR", "HEAVY"]),
  changes: z7.array(WriterChangeSchema).optional(),
  rewritten: reportText.optional(),
  preserved: z7.array(reportText),
  openQuestions: z7.array(reportText).optional()
}).refine(
  (report) => report.changes === void 0 !== (report.rewritten === void 0),
  "rewrite reports must contain either file changes or inline rewritten text"
);
var WriterAuthorSchema = z7.strictObject({
  summary: reportText,
  whatWasChanged: z7.array(reportText.max(256)).min(1).max(5),
  whyWasItChanged: reportText,
  otsMaterials: reportText,
  openQuestions: z7.array(reportText).optional()
});
var ReportModeSchema = z7.union([
  z7.strictObject({ agent: z7.literal("code-implementation"), mode: z7.literal("implement") }),
  z7.strictObject({
    agent: z7.literal("code-implementation-escalated"),
    mode: z7.literal("implement")
  }),
  z7.strictObject({ agent: z7.literal("code-verifier"), mode: z7.literal("verify") }),
  z7.strictObject({ agent: z7.literal("code-verifier"), mode: z7.literal("triage") }),
  z7.strictObject({
    agent: z7.literal("research-agent"),
    mode: z7.enum(["internal", "external", "mixed"])
  }),
  z7.strictObject({ agent: z7.literal("qa-engineer"), mode: z7.literal("reproduce") }),
  z7.strictObject({ agent: z7.literal("qa-engineer"), mode: z7.literal("verify") }),
  z7.strictObject({ agent: z7.literal("qa-engineer-verify"), mode: z7.literal("verify") }),
  z7.strictObject({ agent: z7.literal("tech-writer"), mode: z7.literal("feedback") }),
  z7.strictObject({ agent: z7.literal("tech-writer"), mode: z7.literal("rewrite") }),
  z7.strictObject({ agent: z7.literal("tech-writer"), mode: z7.literal("author") })
]);
var InvalidWorkerReportError = class extends Error {
  name = "InvalidWorkerReportError";
};
var WorkerReportCodec = class {
  parse(input, requested) {
    let mode;
    try {
      mode = ReportModeSchema.parse(requested);
    } catch (cause) {
      throw new InvalidWorkerReportError(cause instanceof Error ? cause.message : String(cause));
    }
    const report = this.pipelineFor(mode).safeParse(input);
    if (!report.success) throw new InvalidWorkerReportError(report.error.message);
    return report.data;
  }
  pipelineFor(mode) {
    return z7.string().transform((input, context) => {
      const blocks = [...input.matchAll(/```yaml\s*\r?\n([\s\S]*?)\r?\n```/gi)];
      const block = blocks.at(0);
      const before = block === void 0 ? "" : input.slice(0, block.index);
      const after = block === void 0 ? input : input.slice(block.index + block[0].length);
      if (blocks.length !== 1 || block === void 0 || after.trim() !== "" || before.trim() !== "" && mode.agent !== "research-agent" || before.includes("```")) {
        context.addIssue({
          code: "custom",
          message: "Return one final fenced YAML report; only research reports may have prose before it"
        });
        return z7.NEVER;
      }
      return block[1] ?? "";
    }).transform((yaml, context) => {
      try {
        return parseYaml2(yaml);
      } catch (cause) {
        context.addIssue({
          code: "custom",
          message: `Malformed YAML report: ${cause instanceof Error ? cause.message : String(cause)}`
        });
        return z7.NEVER;
      }
    }).pipe(JsonReportValueSchema).pipe(z7.preprocess((report) => report, this.schemaFor(mode)));
  }
  schemaFor(mode) {
    if (mode.agent === "code-implementation" || mode.agent === "code-implementation-escalated")
      return ImplementationReportSchema;
    if (mode.agent === "code-verifier")
      return mode.mode === "triage" ? ReviewTriageReportSchema : VerificationReportSchema;
    if (mode.agent === "research-agent")
      return ResearchReportSchema.refine(
        (report) => (mode.mode === "external" || report.internal !== void 0) && (mode.mode === "internal" || report.external !== void 0),
        `research report must include the ${mode.mode} findings slots`
      );
    if (mode.agent === "qa-engineer" || mode.agent === "qa-engineer-verify")
      return mode.mode === "reproduce" ? QaReproduceSchema : QaVerifySchema;
    if (mode.mode === "feedback") return WriterFeedbackSchema;
    if (mode.mode === "rewrite") return WriterRewriteSchema;
    return WriterAuthorSchema;
  }
};
var workerReportCodec = new WorkerReportCodec();

// src/orchestration/implementation-loop.ts
import { isDeepStrictEqual as isDeepStrictEqual2 } from "node:util";

// src/orchestration/report-handoff.ts
import { isDeepStrictEqual } from "node:util";
var ValidatedReportHandoff = class {
  accept(request, outcome, reportSchema) {
    const expected = DispatchRequestSchema.parse(request);
    const parsed = DispatchOutcomeSchema.safeParse(outcome);
    if (!parsed.success) {
      return {
        status: "rejected",
        failure: {
          code: "INVALID_HANDOFF",
          message: parsed.error.message,
          remedy: "Return a complete structured outcome with the original dispatch identity and caller context."
        }
      };
    }
    const value = parsed.data;
    if (value.dispatchId !== expected.id || value.agent !== expected.agent || !isDeepStrictEqual(value.context, expected.context)) {
      return {
        status: "rejected",
        failure: {
          code: "INVALID_HANDOFF",
          message: "The result does not belong to this dispatch, agent and caller context.",
          remedy: "Reconcile the original invocation; do not route another task or attempt's report into this run."
        }
      };
    }
    if (value.status !== "completed") return { status: "accepted", outcome: value };
    const report = reportSchema.safeParse(value.report);
    if (!report.success) {
      return {
        status: "rejected",
        failure: {
          code: "INVALID_REPORT",
          message: report.error.message,
          remedy: "Obtain a report matching the requested role's schema; do not fabricate or infer a successful result."
        }
      };
    }
    return { status: "accepted", outcome: { ...value, status: "completed", report: report.data } };
  }
};

// src/orchestration/implementation-loop.ts
var VerifiedImplementationLoop = class {
  reports = new ValidatedReportHandoff();
  next(run2) {
    const parsed = ImplementationRunSchema.safeParse(run2);
    if (!parsed.success) {
      return {
        status: "stopped",
        failure: {
          code: "INVALID_HISTORY",
          message: parsed.error.message,
          remedy: "Supply the original run context and at most three ordered implementation/verification receipts."
        }
      };
    }
    const input = parsed.data;
    const filesChanged = /* @__PURE__ */ new Set();
    let failures = [];
    for (const [index, round] of input.history.entries()) {
      const expected = this.implementationRequest(input, index + 1, failures);
      const implementation = this.readReport(
        expected,
        round.implementation,
        ImplementationReportSchema
      );
      if (implementation.status === "stopped") return implementation;
      if (implementation.report.openQuestions?.length)
        return this.openQuestions(implementation.report.openQuestions);
      for (const file of implementation.report.filesChanged) filesChanged.add(file.path);
      const verification = this.readReport(
        this.verificationRequest(input, index + 1, [...filesChanged]),
        round.verification,
        VerificationReportSchema
      );
      if (verification.status === "stopped") return verification;
      const report = verification.report;
      if (!isDeepStrictEqual2(
        report.criteria.map((criterion) => criterion.criterion),
        input.criteria
      )) {
        return {
          status: "stopped",
          failure: {
            code: "INVALID_REPORT",
            message: "Verifier criteria do not match the original criteria in order and text.",
            remedy: "Have the verifier quote each original criterion exactly once, in its original order."
          }
        };
      }
      const terminal = report.verified || report.criteria.some((criterion) => criterion.verdict === "UNVERIFIABLE") || Boolean(report.openQuestions?.length);
      if (terminal && index < input.history.length - 1) {
        return {
          status: "stopped",
          failure: {
            code: "INVALID_HISTORY",
            message: "History continues after a terminal verification result.",
            remedy: "Reconcile the stopped run before starting further work; do not reinterpret it as a retry."
          }
        };
      }
      if (report.openQuestions?.length) return this.openQuestions(report.openQuestions);
      if (report.criteria.some((criterion) => criterion.verdict === "UNVERIFIABLE")) {
        return {
          status: "stopped",
          failure: {
            code: "UNVERIFIABLE",
            message: "At least one acceptance criterion could not be verified.",
            remedy: "Resolve the missing evidence or access described in the verifier report before starting a new run."
          }
        };
      }
      if (report.verified) return { status: "verified", report, filesChanged: [...filesChanged] };
      failures = report.criteria.filter((criterion) => criterion.verdict === "FAIL");
    }
    if (input.history.length === 3) {
      return {
        status: "stopped",
        failure: {
          code: "ATTEMPTS_EXHAUSTED",
          message: "Three implementation attempts received verifier FAIL results.",
          remedy: "Return all remaining failed criteria to the caller for a decision; do not dispatch a fourth attempt."
        }
      };
    }
    return {
      status: "implement",
      request: this.implementationRequest(input, input.history.length + 1, failures),
      filesChanged: [...filesChanged]
    };
  }
  verify(run2, implementation) {
    const decision = this.next(run2);
    if (decision.status === "stopped") return decision;
    if (decision.status === "verified") {
      return {
        status: "stopped",
        failure: {
          code: "INVALID_HISTORY",
          message: "This run already passed verification.",
          remedy: "Use the verified result; start a separate run if the task or checkout changes."
        }
      };
    }
    const receipt = HandoffRecordSchema.safeParse(implementation);
    if (!receipt.success) {
      return {
        status: "stopped",
        failure: {
          code: "INVALID_HANDOFF",
          message: receipt.error.message,
          remedy: "Supply the original implementation request and its structured outcome."
        }
      };
    }
    const result = this.readReport(decision.request, receipt.data, ImplementationReportSchema);
    if (result.status === "stopped") return result;
    if (result.report.openQuestions?.length) return this.openQuestions(result.report.openQuestions);
    const filesChanged = [
      .../* @__PURE__ */ new Set([
        ...decision.filesChanged,
        ...result.report.filesChanged.map((file) => file.path)
      ])
    ];
    return {
      status: "verify",
      request: this.verificationRequest(run2, decision.request.context.attempt, filesChanged)
    };
  }
  implementationRequest(run2, attempt, failures) {
    return {
      id: `${run2.context.runId}:implementation:${attempt}`,
      agent: attempt === 3 ? "code-implementation-escalated" : "code-implementation",
      context: { ...run2.context, attempt },
      input: {
        ...run2.implementationInput,
        mode: "implement",
        criteria: [...run2.criteria],
        ...failures.length ? { verifierFailures: failures } : {}
      }
    };
  }
  verificationRequest(run2, attempt, filesChanged) {
    return {
      id: `${run2.context.runId}:verification:${attempt}`,
      agent: "code-verifier",
      context: { ...run2.context, attempt },
      input: {
        mode: "verify",
        criteria: [...run2.criteria],
        filesChanged: filesChanged.map((path) => ({ path }))
      }
    };
  }
  readReport(expected, record, schema) {
    if (!isDeepStrictEqual2(expected, record.request)) {
      return {
        status: "stopped",
        failure: {
          code: "INVALID_HISTORY",
          message: "Recorded dispatch differs from the request derived from this run.",
          remedy: "Preserve the original task, attempt, agent and input; do not substitute or enrich verifier requests."
        }
      };
    }
    const handoff = this.reports.accept(expected, record.outcome, schema);
    if (handoff.status === "rejected") return { status: "stopped", failure: handoff.failure };
    if (handoff.outcome.status !== "completed")
      return { status: "stopped", failure: handoff.outcome.failure };
    return { status: "completed", report: handoff.outcome.report };
  }
  openQuestions(questions) {
    return {
      status: "stopped",
      failure: {
        code: "OPEN_QUESTIONS",
        message: questions.join("\n"),
        remedy: "Return these questions to the caller. Use the question policy only when this invocation explicitly permits human questions."
      }
    };
  }
};

// src/operations/operation-registry.ts
import { z as z9 } from "zod";

// src/operations/operation.schema.ts
import { z as z8 } from "zod";
var OperationEffectSchema = z8.enum(["read", "write", "network", "process"]);
var OperationIdSchema = z8.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
var CliRouteSchema = z8.object({
  path: z8.array(z8.string().min(1)).min(1),
  aliases: z8.array(z8.string().min(1)).default([])
});
var OperationErrorSchema = z8.object({
  name: z8.string().min(1),
  message: z8.string()
});
var OperationEnvelopeSchema = z8.discriminatedUnion("status", [
  z8.object({ status: z8.literal("success"), data: z8.unknown() }),
  z8.object({ status: z8.literal("error"), error: OperationErrorSchema }),
  z8.object({ status: z8.literal("partial"), data: z8.unknown(), error: OperationErrorSchema })
]);

// src/operations/operation-registry.ts
var OperationDescriptorSchema = z9.object({
  id: OperationIdSchema,
  description: z9.string().min(1),
  inputSchema: z9.custom((value) => value instanceof z9.ZodType),
  outputSchema: z9.custom((value) => value instanceof z9.ZodType),
  effects: z9.array(OperationEffectSchema),
  cli: CliRouteSchema,
  handler: z9.custom((value) => typeof value === "function")
});
var OperationRegistryPropsSchema = z9.object({
  operations: z9.array(z9.custom()),
  policy: z9.custom().optional()
});
var AccessPolicyPropsSchema = z9.object({
  allowedOperationIds: z9.array(OperationIdSchema).default([]),
  allowedEffects: z9.array(OperationEffectSchema).default([])
});
var LaunchOperationAccessPolicy = class {
  operationIds;
  effects;
  constructor(props = {}) {
    const grants = AccessPolicyPropsSchema.parse(props);
    this.operationIds = new Set(grants.allowedOperationIds);
    this.effects = new Set(grants.allowedEffects);
  }
  allows(operation) {
    return this.operationIds.has(operation.id) || operation.effects.every((effect) => this.effects.has(effect));
  }
};
var OperationInputShape = class {
  fieldsOf(schema) {
    let json;
    try {
      json = z9.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
    } catch {
      return [];
    }
    const parsed = z9.object({
      properties: z9.record(z9.string(), z9.unknown()).optional(),
      required: z9.array(z9.string()).optional()
    }).safeParse(json);
    if (!parsed.success) return [];
    const required = new Set(parsed.data.required ?? []);
    return Object.entries(parsed.data.properties ?? {}).map(([name, property]) => ({
      name,
      type: this.typeOf(property),
      required: required.has(name)
    }));
  }
  render(fields2) {
    if (fields2.length === 0) return "{}";
    return `{ ${fields2.map(({ name, type, required }) => `${name}${required ? "" : "?"}: ${type}`).join(", ")} }`;
  }
  typeOf(property) {
    const parsed = z9.object({
      type: z9.union([z9.string(), z9.array(z9.string())]).optional(),
      enum: z9.array(z9.unknown()).optional(),
      const: z9.unknown().optional(),
      items: z9.unknown().optional(),
      anyOf: z9.array(z9.unknown()).optional()
    }).safeParse(property);
    if (!parsed.success) return "unknown";
    const { type, enum: options, items, anyOf } = parsed.data;
    if (options !== void 0) return options.map((value) => JSON.stringify(value)).join(" | ");
    if (parsed.data.const !== void 0) return JSON.stringify(parsed.data.const);
    if (anyOf !== void 0) return [...new Set(anyOf.map((entry) => this.typeOf(entry)))].join(" | ");
    if (Array.isArray(type)) return type.join(" | ");
    if (type === "array") return `${items === void 0 ? "unknown" : this.typeOf(items)}[]`;
    return type ?? "unknown";
  }
};
var operationInputShape = new OperationInputShape();
var OperationInputError = class extends Error {
  name = "OperationInputError";
};
var OperationOutputError = class extends Error {
  name = "OperationOutputError";
};
var OperationAccessDeniedError = class extends Error {
  name = "OperationAccessDeniedError";
};
var UnknownOperationError = class extends Error {
  name = "UnknownOperationError";
};
var DuplicateOperationIdError = class extends Error {
  name = "DuplicateOperationIdError";
  constructor(operationId) {
    super(`Duplicate operation id: ${operationId}`);
  }
};
var OperationCliError = class extends Error {
  name = "OperationCliError";
  operationId;
  operationErrorName;
  partialData;
  constructor(props) {
    super(props.message);
    this.operationId = props.operationId;
    this.operationErrorName = props.errorName;
    this.partialData = props.partialData;
  }
};
var MapOperationRegistry = class {
  operations;
  policy;
  constructor(props) {
    const parsed = OperationRegistryPropsSchema.parse(props);
    this.policy = parsed.policy ?? new LaunchOperationAccessPolicy();
    this.operations = /* @__PURE__ */ new Map();
    for (const descriptor of parsed.operations) {
      const valid = OperationDescriptorSchema.parse(descriptor);
      if (this.operations.has(valid.id)) throw new DuplicateOperationIdError(valid.id);
      const registered = Object.freeze({
        id: valid.id,
        description: valid.description,
        inputSchema: valid.inputSchema,
        outputSchema: valid.outputSchema,
        effects: Object.freeze([...valid.effects]),
        cli: Object.freeze({
          path: [...valid.cli.path],
          aliases: [...valid.cli.aliases]
        }),
        handler: descriptor.handler.bind(descriptor)
      });
      this.operations.set(registered.id, registered);
    }
  }
  list() {
    return [...this.operations.values()].map(({ id, description, effects, cli }) => ({
      id,
      description,
      effects: [...effects],
      cli: { path: [...cli.path], aliases: [...cli.aliases] }
    }));
  }
  admitted() {
    const admitted = new Set(
      [...this.operations.values()].filter((operation) => this.policy.allows(operation)).map(({ id }) => id)
    );
    return this.list().filter(({ id }) => admitted.has(id)).map((summary) => {
      const operation = this.operations.get(summary.id);
      return operation === void 0 ? summary : { ...summary, input: operationInputShape.fieldsOf(operation.inputSchema) };
    });
  }
  async invoke(id, input) {
    const operation = this.operations.get(id);
    if (operation === void 0) throw new UnknownOperationError(`Unknown operation: ${id}`);
    const parsedInput = operation.inputSchema.safeParse(input);
    if (!parsedInput.success)
      throw new OperationInputError(`Invalid input for ${id}: ${parsedInput.error.message}`);
    if (!this.policy.allows(operation)) {
      return OperationEnvelopeSchema.parse({
        status: "error",
        error: {
          name: "OperationAccessDeniedError",
          message: `Access denied for operation: ${id}`
        }
      });
    }
    try {
      const output = await operation.handler(parsedInput.data);
      const partial = z9.object({
        status: z9.literal("partial"),
        data: z9.unknown(),
        error: z9.object({ name: z9.string().min(1), message: z9.string() })
      }).safeParse(output);
      if (partial.success) {
        const parsedPartial = operation.outputSchema.safeParse(partial.data.data);
        if (!parsedPartial.success)
          throw new OperationOutputError(
            `Invalid partial output for ${id}: ${parsedPartial.error.message}`
          );
        return OperationEnvelopeSchema.parse({
          status: "partial",
          data: parsedPartial.data,
          error: partial.data.error
        });
      }
      const parsedOutput = operation.outputSchema.safeParse(output);
      if (!parsedOutput.success)
        throw new OperationOutputError(`Invalid output for ${id}: ${parsedOutput.error.message}`);
      return OperationEnvelopeSchema.parse({ status: "success", data: parsedOutput.data });
    } catch (error) {
      return OperationEnvelopeSchema.parse({
        status: "error",
        error: {
          name: error instanceof Error ? error.name : "Error",
          message: error instanceof Error ? error.message : String(error)
        }
      });
    }
  }
};

// src/operations/doc-operation.ts
import { z as z11 } from "zod";

// src/bundled-docs/doc-resolver/doc-resolver.ts
import { existsSync as existsSync2, readFileSync as readFileSync3, readdirSync as readdirSync3, realpathSync as realpathSync2, statSync as statSync2 } from "node:fs";
import { dirname as dirname2, join as join3, resolve as resolve2, sep as sep3 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { z as z10 } from "zod";
var DocIdSchema = z10.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
var FileDocResolverPropsSchema = z10.object({ docsDir: z10.string().min(1) });
var InstallDocsPropsSchema = z10.object({
  moduleUrl: z10.url().refine((value) => value.startsWith("file:")),
  env: z10.record(z10.string(), z10.string().optional())
});
var DocNotFoundPropsSchema = z10.object({ id: z10.string(), available: z10.array(z10.string()) });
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
    this.docsDir = resolve2(FileDocResolverPropsSchema.parse(props).docsDir);
  }
  list() {
    return readdirSync3(this.docsDir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".md")).map((entry) => entry.name.slice(0, -3)).sort();
  }
  resolve(id) {
    if (!DocIdSchema.safeParse(id).success) {
      throw new InvalidDocIdError("Invalid doc id \u2014 use lowercase letters, digits, and single hyphens");
    }
    const path = join3(this.docsDir, `${id}.md`);
    if (!existsSync2(path) || !statSync2(path).isFile()) {
      throw new DocNotFoundError({ id, available: this.list() });
    }
    const realPath = realpathSync2(path);
    if (!realPath.startsWith(`${realpathSync2(this.docsDir)}${sep3}`)) {
      throw new DocNotFoundError({ id, available: this.list() });
    }
    return { id, path: realPath, contents: readFileSync3(realPath, "utf8") };
  }
  static fromInstall(props) {
    const { moduleUrl, env } = InstallDocsPropsSchema.parse({ ...props, env: { ...props.env } });
    const override = env["FLIGHT_RULES_HOME"]?.trim();
    const home = override || join3(dirname2(fileURLToPath2(moduleUrl)), "..");
    const docsDir = resolve2(home, "docs");
    if (!existsSync2(docsDir) || !statSync2(docsDir).isDirectory()) {
      const source = override ? `FLIGHT_RULES_HOME is set to ${override} but` : "Bundled docs directory";
      throw new DocsUnavailableError(`${source} ${docsDir} does not exist or is not a directory \u2014 point FLIGHT_RULES_HOME at the flight-rules install root`);
    }
    return new _FileDocResolver({ docsDir });
  }
};

// src/operations/doc-operation.ts
var DocOperationInputSchema = z11.object({ id: DocIdSchema });
var DocOperationOutputSchema = z11.object({ id: DocIdSchema, path: z11.string().min(1), contents: z11.string() });
var DocOperationPropsSchema = z11.object({
  getResolver: z11.custom((value) => typeof value === "function")
});
var DocOperation = class {
  id = "doc";
  description = "Read a bundled flight-rules document by its document ID.";
  inputSchema = DocOperationInputSchema;
  outputSchema = DocOperationOutputSchema;
  effects = ["read"];
  cli = { path: ["doc"], aliases: [] };
  getResolver;
  constructor(props) {
    this.getResolver = DocOperationPropsSchema.parse(props).getResolver;
  }
  handler({ id }) {
    return this.getResolver().resolve(id);
  }
};

// src/operations/local-discovery-operations.ts
import { readdirSync as readdirSync4 } from "node:fs";
import { resolve as resolve5 } from "node:path";
import { z as z16 } from "zod";

// src/shared/config.ts
import { existsSync as existsSync3, readFileSync as readFileSync4, statSync as statSync3 } from "node:fs";
import { dirname as dirname3, isAbsolute as isAbsolute3, join as join4, resolve as resolve3 } from "node:path";
import { z as z14 } from "zod";

// src/git/clone-locator/repository-slug.schema.ts
import { z as z12 } from "zod";
var RepositorySlugSchema = z12.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, "expected owner/repo").describe("Repository as owner/repo, e.g. acme/widget");

// src/tasks/jira-task-tracker/jira-host.ts
import { z as z13 } from "zod";
var JiraHostSchema = z13.string().transform((host) => host.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, ""));

// src/shared/config.ts
var ConfigSchema = z14.object({
  tracker: z14.enum(["github", "jira"]),
  repo: z14.string().optional().describe("GitHub owner/repo; required when tracker is github"),
  jiraHost: JiraHostSchema.optional().describe(
    "Atlassian Cloud host, e.g. acme.atlassian.net"
  ),
  jiraEmail: z14.string().optional().describe("Atlassian account email for Basic auth"),
  jiraProject: z14.string().optional().describe("Jira project key holding epics and tickets"),
  jpdProject: z14.string().optional().describe("Jira Product Discovery project key holding initiatives"),
  confluenceSpaceKey: z14.string().optional().describe("Confluence space key holding technical design docs"),
  inProgressStatus: z14.string().optional().describe(
    "Tracker status meaning work has started; discovered and stored on first run"
  ),
  inReviewStatus: z14.string().optional().describe(
    "Tracker status meaning a PR is open; discovered and stored on first run"
  ),
  verificationStatus: z14.string().optional().describe(
    "Optional tracker status for merged work awaiting verification; when set, a merge moves the ticket here instead of to done"
  ),
  doneStatus: z14.string().optional().describe(
    "Optional tracker status for finished work; when unset, a merge picks the first offered status named done, closed, resolved or complete"
  ),
  maxTicketsInFlight: z14.coerce.number().int().positive().optional().describe(
    "Most tickets in flight per mission, counting tickets being built and tickets with an open PR; defaults to 3"
  ),
  worktreeRoot: z14.string().min(1).optional().describe(
    "Directory, relative to the main checkout, that holds one git worktree per ticket; defaults to .claude/worktrees"
  ),
  repositoryRoots: z14.array(z14.string()).optional().describe(
    "Directories scanned for local clones of repositories; a leading tilde and relative paths resolve against the home directory; defaults to Developer"
  ),
  repositories: z14.record(RepositorySlugSchema, z14.string()).optional().describe(
    "Explicit owner/repo to local clone path entries that win over scanning repositoryRoots; set with owner/repo=path pairs in a JSON-backed scope"
  ),
  defaultLabels: z14.array(z14.string()).default([]),
  rfcStorage: z14.enum(["local", "global"]).default("local"),
  rfcStoragePath: z14.string().optional(),
  qaRecipe: z14.string().optional().describe(
    "Deprecated: path to a legacy QA recipe, read only when no QA.md or AGENTS.md QA section exists; relative paths resolve against the directory holding this config file; defaults to flight-rules.qa.md beside it"
  )
}).superRefine((cfg, ctx) => {
  if (cfg.tracker === "github" && cfg.repo === void 0) {
    ctx.addIssue({
      code: "custom",
      path: ["repo"],
      message: "repo is required when tracker is github"
    });
  }
  if (cfg.tracker === "jira") {
    ["jiraHost", "jiraEmail", "jiraProject"].forEach((field) => {
      if (cfg[field] === void 0) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `${field} is required when tracker is jira`
        });
      }
    });
  }
});
function getRfcDir(config, cwd) {
  if (config.rfcStorage === "global") {
    if (config.rfcStoragePath === void 0) {
      throw new Error("rfcStoragePath is required when rfcStorage is global");
    }
    return config.rfcStoragePath;
  }
  return join4(cwd, "rfcs");
}
var NodePathProbe = class {
  isFile(path) {
    return existsSync3(path) && statSync3(path, { throwIfNoEntry: false })?.isFile() === true;
  }
  isDirectory(path) {
    return existsSync3(path) && statSync3(path, { throwIfNoEntry: false })?.isDirectory() === true;
  }
};
var nodePathProbe = new NodePathProbe();
function getQaRecipePath(config, configPath) {
  const recipe = config.qaRecipe ?? "flight-rules.qa.md";
  if (isAbsolute3(recipe)) return recipe;
  return resolve3(dirname3(configPath), recipe);
}

// src/tasks/qa-instructions/qa-instructions.ts
import { existsSync as existsSync4, readFileSync as readFileSync5, statSync as statSync4 } from "node:fs";
import { dirname as dirname4, join as join5, resolve as resolve4 } from "node:path";
var atxHeading = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
var fenceRun = /^ {0,3}(`{3,}|~{3,})/;
var legacyHint = 'Legacy QA recipe in use. Move its content into a QA.md at the repo root (or a "QA" section of AGENTS.md); see docs/qa-instructions.md.';
var nodeFileSystem = {
  isFile: (path) => existsSync4(path) && statSync4(path).isFile(),
  exists: (path) => existsSync4(path),
  readFile: (path) => readFileSync5(path, "utf8")
};
var QaInstructionsFinder = class {
  fs;
  constructor(props = {}) {
    this.fs = props.fs ?? nodeFileSystem;
  }
  discover(input) {
    const sources = this.levels(input.from).map((dir) => this.sourceAt(dir)).filter((source) => source !== void 0);
    if (sources.length > 0) return { found: true, sources };
    const legacy = this.legacySource(input.legacyRecipePath);
    if (legacy !== void 0) return { found: true, sources: [legacy] };
    return { found: false, sources: [] };
  }
  /**
   * Extracts the body of the first heading whose text is exactly "QA" (any
   * case, any level), up to the next heading of the same or a higher level.
   * Headings inside fenced code blocks are ignored. Returns undefined when the
   * section is absent or empty.
   */
  extractQaSection(markdown) {
    const lines = markdown.split("\n");
    let openFence = null;
    let sectionLevel = null;
    const body = [];
    for (const line of lines) {
      const fence = fenceRun.exec(line)?.[1];
      if (fence !== void 0) {
        if (openFence === null) openFence = fence;
        else if (fence[0] === openFence[0] && fence.length >= openFence.length) openFence = null;
        if (sectionLevel !== null) body.push(line);
        continue;
      }
      const heading = openFence === null ? atxHeading.exec(line) : null;
      if (heading !== null) {
        const level = heading[1]?.length ?? 0;
        if (sectionLevel !== null && level <= sectionLevel) break;
        if (sectionLevel === null && (heading[2] ?? "").trim().toLowerCase() === "qa") {
          sectionLevel = level;
          continue;
        }
      }
      if (sectionLevel !== null) body.push(line);
    }
    const content = body.join("\n").trim();
    return content.length > 0 ? content : void 0;
  }
  /** The start directory and each parent up to the repository root; only the start when no root is found. */
  levels(from) {
    const absolute = resolve4(from);
    const start = this.fs.isFile(absolute) ? dirname4(absolute) : absolute;
    const levels = [];
    let current = start;
    for (; ; ) {
      levels.push(current);
      if (this.fs.exists(join5(current, ".git"))) return levels;
      const parent = dirname4(current);
      if (parent === current) return [start];
      current = parent;
    }
  }
  sourceAt(dir) {
    const agentsMd = join5(dir, "AGENTS.md");
    if (this.fs.isFile(agentsMd)) {
      const section3 = this.extractQaSection(this.fs.readFile(agentsMd));
      if (section3 !== void 0)
        return { path: agentsMd, kind: "agents-md-section", dir, content: section3 };
    }
    return this.fileSource(join5(dir, "QA.md"), "qa-md", dir) ?? this.fileSource(join5(dir, ".agents", "QA.md"), "agents-dir-qa-md", dir);
  }
  fileSource(path, kind, dir) {
    if (!this.fs.isFile(path)) return void 0;
    const content = this.fs.readFile(path).trim();
    return content.length > 0 ? { path, kind, dir, content } : void 0;
  }
  legacySource(path) {
    if (path === void 0) return void 0;
    const source = this.fileSource(path, "legacy-recipe", dirname4(path));
    return source === void 0 ? void 0 : { ...source, legacy: true, hint: legacyHint };
  }
};

// src/tasks/readiness/readiness.schema.ts
import { z as z15 } from "zod";
var WorkflowSchema = z15.enum([
  "execute-work",
  "execute-wave",
  "orchestrate",
  "break-down-work",
  "reproduce-bug",
  "verify-ticket",
  "remediate-review"
]);
var CodeWorkflowSchema = WorkflowSchema.extract([
  "execute-work",
  "execute-wave",
  "orchestrate"
]);
var WorkflowEvidenceSchema = z15.strictObject({
  context: CallerContextSchema,
  callerCapabilities: z15.record(z15.string(), CapabilityEvidenceSchema),
  workers: z15.array(
    z15.strictObject({ registration: AgentRegistrationSchema, runtime: RuntimeSnapshotSchema })
  ).refine(
    (workers) => new Set(workers.map((worker) => worker.registration.name)).size === workers.length,
    "duplicate worker evidence"
  )
});
var ReadinessOptionsSchema = z15.strictObject({
  workflow: WorkflowSchema.optional(),
  /** Supplying evidence opts into host checks in addition to environment probes. */
  evidence: WorkflowEvidenceSchema.optional()
}).refine(
  (value) => value.evidence === void 0 || value.workflow !== void 0,
  "workflow is required with capability evidence"
);

// src/operations/local-discovery-operations.ts
var QaSourceSchema = z16.object({
  path: z16.string(),
  kind: z16.enum(["agents-md-section", "qa-md", "agents-dir-qa-md", "legacy-recipe"]),
  dir: z16.string(),
  content: z16.string(),
  legacy: z16.literal(true).optional(),
  hint: z16.string().optional()
});
var QaInstructionsSchema = z16.object({ found: z16.boolean(), sources: z16.array(QaSourceSchema) });
var ReadinessCheckSchema = z16.object({
  name: z16.string(),
  ok: z16.boolean(),
  detail: z16.string(),
  required: z16.boolean().optional(),
  code: z16.string().optional(),
  remedy: z16.string().optional()
});
var ReadinessReportSchema = z16.object({
  tracker: z16.string().nullable(),
  repo: z16.string().nullable().optional(),
  checks: z16.array(ReadinessCheckSchema),
  ok: z16.boolean(),
  workflow: WorkflowSchema.optional(),
  scope: z16.enum(["environment", "workflow"])
});
var ConfigInspectionSchema = z16.object({
  host: z16.string(),
  valid: z16.boolean(),
  error: z16.string().optional(),
  values: z16.record(z16.string(), z16.unknown()),
  sources: z16.record(
    z16.string(),
    z16.object({ scope: z16.enum(["user", "project", "local", "file"]), path: z16.string() })
  ),
  layers: z16.array(
    z16.object({
      scope: z16.enum(["user", "project", "local", "file"]),
      path: z16.string(),
      present: z16.boolean()
    })
  )
});
var CharterInputSchema = z16.object({
  paths: z16.array(z16.string()).optional(),
  diff: z16.string().optional(),
  repository: z16.boolean().default(false),
  pathOutput: z16.boolean().default(false)
}).strict().refine(
  (input) => Number(input.paths !== void 0 && input.paths.length > 0) + Number(input.diff !== void 0) + Number(input.repository) <= 1,
  "Choose one charter selection source"
);
var QaInstructionsInputSchema = z16.object({ from: z16.string().optional() }).strict();
var RfcDirectoryOutputSchema = z16.object({ path: z16.string() });
var RfcNextIdOutputSchema = z16.object({
  id: z16.string().regex(/^RFC-\d+$/),
  directory: z16.string()
});
var QaRecipeOutputSchema = z16.object({ path: z16.string() });
var EvidenceDirectoryOutputSchema = z16.object({
  path: z16.string(),
  gitignored: z16.boolean().nullable()
});
var rfcIdPattern = /^RFC-(\d+)\.md$/;
var LocalDiscoveryPropsSchema = z16.object({
  cwd: z16.string().min(1),
  getConfig: z16.custom((value) => typeof value === "function"),
  getConfigStore: z16.custom((value) => typeof value === "function"),
  getCharters: z16.custom((value) => typeof value === "function"),
  getRepositoryPaths: z16.custom((value) => typeof value === "function"),
  getEvidence: z16.custom((value) => typeof value === "function"),
  getReadiness: z16.custom((value) => typeof value === "function"),
  getProbe: z16.custom((value) => typeof value === "function"),
  getTracker: z16.custom((value) => typeof value === "function"),
  getConfigPath: z16.custom((value) => typeof value === "function"),
  getQaFinder: z16.custom((value) => typeof value === "function").optional()
});
var DefaultLocalDiscoveryOperations = class {
  props;
  constructor(props) {
    this.props = LocalDiscoveryPropsSchema.parse(props);
  }
  operations() {
    return [
      this.descriptor(
        "charter",
        "Print the core and applicable language charters.",
        ["read", "process"],
        ["charter"],
        CharterInputSchema,
        z16.object({
          charters: z16.array(
            z16.object({ path: z16.string(), contents: z16.string(), language: z16.string().nullable() })
          ),
          unmatched: z16.boolean()
        }),
        (input) => this.charter(input)
      ),
      this.descriptor(
        "rfc-dir",
        "Resolve the RFC directory for this checkout.",
        ["read", "process"],
        ["rfc", "dir"],
        z16.object({}),
        RfcDirectoryOutputSchema,
        () => ({ path: getRfcDir(this.props.getConfig(), this.props.cwd) })
      ),
      this.descriptor(
        "rfc-next-id",
        "Find the next RFC number in the configured RFC directory.",
        ["read", "process"],
        ["rfc", "next-id"],
        z16.object({}),
        RfcNextIdOutputSchema,
        () => this.nextRfcId()
      ),
      this.descriptor(
        "qa-instructions",
        "Find QA instructions that apply to a directory.",
        ["read", "process"],
        ["qa", "instructions"],
        QaInstructionsInputSchema,
        QaInstructionsSchema,
        (input) => this.qaInstructions(input)
      ),
      this.descriptor(
        "qa-evidence-dir",
        "Resolve the persistent evidence directory for a ticket.",
        ["read", "process"],
        ["qa", "evidence-dir"],
        z16.object({ ticket: z16.string().min(1) }),
        EvidenceDirectoryOutputSchema,
        (input) => this.props.getEvidence().dirFor(input.ticket)
      ),
      this.descriptor(
        "qa-recipe",
        "Resolve the nearest QA instruction path (deprecated CLI route).",
        ["read", "process"],
        ["qa", "recipe"],
        z16.object({}),
        QaRecipeOutputSchema,
        () => this.qaRecipe()
      ),
      this.descriptor(
        "config-path",
        "Resolve the config file path for this checkout.",
        ["read", "process"],
        ["config", "path"],
        z16.object({}),
        z16.object({ path: z16.string() }),
        () => ({ path: this.props.getConfigStore().filePath() })
      ),
      this.descriptor(
        "config-show",
        "Inspect merged configuration and its sources.",
        ["read", "process"],
        ["config", "show"],
        z16.object({}),
        ConfigInspectionSchema,
        () => this.props.getConfigStore().inspect()
      ),
      this.descriptor(
        "check",
        "Check local configuration, tools, and optional workflow readiness.",
        ["read", "process", "network"],
        ["check"],
        ReadinessOptionsSchema,
        ReadinessReportSchema,
        (input) => this.check(input)
      )
    ];
  }
  configStore() {
    return this.props.getConfigStore();
  }
  descriptor(id, description, effects, path, inputSchema, outputSchema, handler) {
    return {
      id,
      description,
      effects,
      cli: { path, aliases: [] },
      inputSchema,
      outputSchema,
      handler
    };
  }
  async charter(input) {
    let paths = input.paths ?? [];
    if (input.diff !== void 0)
      paths = await this.props.getRepositoryPaths().changedSince(input.diff);
    else if (input.repository || input.paths === void 0)
      paths = await this.props.getRepositoryPaths().inventory();
    const selected = this.props.getCharters().select(paths);
    return {
      charters: selected.map(({ path, contents, language }) => ({ path, contents, language })),
      unmatched: selected.every((charter) => charter.language === null)
    };
  }
  nextRfcId() {
    const directory = getRfcDir(this.props.getConfig(), this.props.cwd);
    let files;
    try {
      files = readdirSync4(directory);
    } catch {
      return { id: "RFC-001", directory };
    }
    const ids = files.map((file) => file.match(rfcIdPattern)).filter((match) => match !== null).map((match) => Number(match[1] ?? 0));
    return {
      id: `RFC-${String(ids.length === 0 ? 1 : Math.max(...ids) + 1).padStart(3, "0")}`,
      directory
    };
  }
  qaInstructions(input) {
    const config = this.safeConfig();
    if (config?.qaRecipe !== void 0 && config.qaRecipe.trim() === "")
      throw new BlankQaRecipeError(
        "qaRecipe is set to a blank value \u2014 remove the key and move the recipe into a QA.md (see docs/qa-instructions.md)"
      );
    return (this.props.getQaFinder?.() ?? new QaInstructionsFinder()).discover({
      from: input.from === void 0 ? this.props.cwd : resolve5(this.props.cwd, input.from),
      ...config === void 0 ? {} : { legacyRecipePath: getQaRecipePath(config, this.props.getConfigPath()) }
    });
  }
  qaRecipe() {
    const result = this.qaInstructions({});
    const nearest = result.sources[0];
    if (nearest === void 0)
      throw new QaInstructionsNotFoundError(
        "No QA instructions found \u2014 add a QA.md at the repo root or a QA section in AGENTS.md (see docs/qa-instructions.md)"
      );
    return { path: nearest.path };
  }
  check(input) {
    return this.props.getReadiness().inspect({
      config: this.props.getConfig,
      tracker: this.props.getTracker,
      configPath: this.props.getConfigPath,
      probe: this.props.getProbe(),
      finder: this.props.getQaFinder?.() ?? new QaInstructionsFinder(),
      options: input
    });
  }
  safeConfig() {
    try {
      return this.props.getConfig();
    } catch {
      return void 0;
    }
  }
};
var QaInstructionsNotFoundError = class extends Error {
  name = "QaInstructionsNotFoundError";
};
var BlankQaRecipeError = class extends Error {
  name = "BlankQaRecipeError";
};

// src/operations/local-discovery-cli.ts
import { text } from "node:stream/consumers";
import { Option as Option2 } from "commander";
import { z as z27 } from "zod";

// src/shared/config-store.ts
import { existsSync as existsSync8, mkdirSync as mkdirSync4, readFileSync as readFileSync9, writeFileSync as writeFileSync4 } from "node:fs";
import { dirname as dirname8 } from "node:path";

// src/shared/host-settings/claude-settings-source.ts
import { existsSync as existsSync5, mkdirSync, readFileSync as readFileSync6, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname as dirname5, join as join6 } from "node:path";
import { z as z17 } from "zod";
var SettingsSchema = z17.looseObject({
  pluginConfigs: z17.record(z17.string(), z17.looseObject({ options: z17.record(z17.string(), z17.unknown()).optional() })).optional()
});

// src/shared/host-settings/neutral-settings-source.ts
import { existsSync as existsSync6, mkdirSync as mkdirSync2, readFileSync as readFileSync7, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { dirname as dirname6, join as join7 } from "node:path";
import { z as z18 } from "zod";
var PropsSchema = z18.object({
  cwd: z18.string().min(1),
  home: z18.string().min(1).default(homedir2),
  untrackedCwd: z18.string().min(1).optional()
});
var SettingsSchema2 = z18.record(z18.string(), z18.unknown());

// src/plugins/native-installation/native-installation.ts
import { createHash } from "node:crypto";
import { existsSync as existsSync7, lstatSync, mkdirSync as mkdirSync3, readFileSync as readFileSync8, realpathSync as realpathSync3, writeFileSync as writeFileSync3 } from "node:fs";
import { homedir as homedir3 } from "node:os";
import { dirname as dirname7, join as join8, resolve as resolve6 } from "node:path";
import { fileURLToPath as fileURLToPath3 } from "node:url";
import { z as z19 } from "zod";
var NativeHostSchema = z19.enum(["claude", "codex"]);
var AgentInstallScopeSchema = z19.enum(["project", "user"]);
var InstallationManifestSchema = z19.strictObject({
  host: NativeHostSchema,
  agents: z19.array(z19.strictObject({
    name: z19.string().regex(/^[a-z][a-z0-9-]*$/),
    sha256: z19.string().regex(/^[a-f0-9]{64}$/),
    registration: AgentRegistrationSchema
  })).min(1)
}).refine((value) => new Set(value.agents.map((agent) => agent.name)).size === value.agents.length, "Duplicate agent names").refine((value) => value.agents.every((agent) => agent.name === agent.registration.name), "Registration name mismatch");
var PropsSchema2 = z19.object({
  root: z19.string().min(1),
  cwd: z19.string().min(1),
  home: z19.string().min(1).default(homedir3),
  env: z19.record(z19.string(), z19.string().optional()).default({})
});

// src/shared/config-store.ts
var configScopes = ["user", "project", "local", "file"];

// src/tasks/commands/check/command.ts
import { Command, Option } from "commander";

// src/tasks/readiness/repository-readiness.ts
import { z as z26 } from "zod";

// src/shared/env.ts
import { z as z20 } from "zod";
var EnvSchema = z20.object({
  githubToken: z20.string().optional(),
  jiraToken: z20.string().optional(),
  jiraEmail: z20.string().optional(),
  jiraHost: JiraHostSchema.optional()
});

// src/tasks/readiness/probe-diagnostics.ts
import { z as z21 } from "zod";
var ProbeDiagnosticsPropsSchema = z21.object({ env: z21.record(z21.string(), z21.string().optional()) });
var ErrorFactsSchema = z21.object({
  code: z21.union([z21.string(), z21.number()]).nullable().optional(),
  status: z21.number().optional(),
  statusCode: z21.number().optional(),
  killed: z21.boolean().optional(),
  name: z21.string().optional(),
  message: z21.string().optional(),
  stderr: z21.string().optional(),
  cause: z21.unknown().optional()
});

// src/tasks/readiness/workflow-preflight.ts
import { execFile as execFile2 } from "node:child_process";
import { access, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { resolve as resolve8 } from "node:path";
import { promisify as promisify2 } from "node:util";
import { z as z25 } from "zod";

// src/orchestration/orchestration-policy.ts
import { isDeepStrictEqual as isDeepStrictEqual3 } from "node:util";
import { z as z23 } from "zod";

// src/agents/agent-emitter/agent-emitter.schema.ts
import { z as z22 } from "zod";
var ModelBindingsSchema = z22.strictObject({
  standard: z22.string().trim().min(1),
  escalated: z22.string().trim().min(1),
  expert: z22.string().trim().min(1)
});
var AgentDefinitionSchema = z22.strictObject({
  frontmatter: AgentRegistrationSchema,
  body: z22.string().refine((body) => body.trim() !== "", "agent prompt must not be empty")
});

// src/orchestration/orchestration-policy.ts
var RegistryOrchestrationPolicyPropsSchema = z23.strictObject({
  agents: z23.array(AgentDefinitionSchema).min(1).refine(
    (agents) => new Set(agents.map((agent) => agent.frontmatter.name)).size === agents.length,
    "duplicate agent name"
  )
});

// src/tasks/readiness/pnpm-store-filesystem-check.ts
import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { dirname as dirname10, join as join9, resolve as resolve7 } from "node:path";
import { promisify } from "node:util";
import { z as z24 } from "zod";

// src/git/worktree-locator/worktree-locator.ts
import { execFileSync } from "node:child_process";
import { basename as basename3, dirname as dirname9 } from "node:path";
var WorktreeLocator = class {
  execFileSync;
  constructor(props = {}) {
    this.execFileSync = props.execFileSyncFn ?? ((file, args, cwd) => execFileSync(file, [...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 3e3 }));
  }
  /** The main checkout's root when `cwd` is inside a linked worktree; otherwise undefined. */
  mainCheckoutFor(cwd) {
    let output;
    try {
      output = this.execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"], cwd);
    } catch {
      return void 0;
    }
    const [gitDir, commonDir] = output.trim().split("\n");
    if (gitDir === void 0 || commonDir === void 0 || gitDir === commonDir) return void 0;
    if (basename3(commonDir) !== ".git") return void 0;
    return dirname9(commonDir);
  }
};

// src/tasks/readiness/pnpm-store-filesystem-check.ts
var defaultWorktreeRoot = ".claude/worktrees";
var PnpmStoreFilesystemCheckPropsSchema = z24.object({
  cwd: z24.string(),
  env: z24.record(z24.string(), z24.string().optional()),
  timeoutMs: z24.int().positive().max(6e4).default(1e4),
  worktreeRoot: z24.string().min(1).default(defaultWorktreeRoot)
});

// src/tasks/readiness/workflow-preflight.ts
var WorkflowPreflightPropsSchema = z25.object({
  cwd: z25.string(),
  env: z25.record(z25.string(), z25.string().optional()),
  timeoutMs: z25.int().positive().max(6e4).default(1e4),
  worktreeRoot: z25.string().min(1).optional()
});

// src/tasks/readiness/repository-readiness.ts
var RepositoryReadinessPropsSchema = z26.object({
  cwd: z26.string().optional(),
  env: z26.record(z26.string(), z26.string().optional()).optional(),
  timeoutMs: z26.int().positive().max(6e4).default(1e4)
});

// src/tasks/commands/check/command.ts
var ReadinessFailedError = class extends Error {
  name = "ReadinessFailedError";
};

// src/operations/local-discovery-cli.ts
var CharterResultSchema = z27.object({
  charters: z27.array(
    z27.object({ path: z27.string(), contents: z27.string(), language: z27.string().nullable() })
  ),
  unmatched: z27.boolean()
});
var ConfigPathResultSchema = z27.object({ path: z27.string() });
var RfcIdResultSchema = z27.object({ id: z27.string() });
var ConfigInspectionResultSchema = z27.object({
  host: z27.string(),
  valid: z27.boolean(),
  values: z27.record(z27.string(), z27.unknown()),
  sources: z27.record(z27.string(), z27.unknown()),
  layers: z27.array(z27.unknown()),
  error: z27.string().optional()
});
var ReadinessResultSchema = z27.object({
  tracker: z27.string().nullable(),
  repo: z27.string().nullable().optional(),
  checks: z27.array(z27.unknown()),
  ok: z27.boolean(),
  workflow: WorkflowSchema.optional(),
  scope: z27.enum(["environment", "workflow"])
});
var LocalDiscoveryCliPropsSchema = z27.object({
  registry: z27.custom(
    (value) => typeof value === "object" && value !== null && "invoke" in value
  ),
  readStdin: z27.custom((value) => typeof value === "function").optional()
});
var CommanderLocalDiscoveryCli = class {
  registry;
  readStdin;
  constructor(props) {
    const parsed = LocalDiscoveryCliPropsSchema.parse(props);
    this.registry = parsed.registry;
    this.readStdin = parsed.readStdin ?? (() => text(process.stdin));
  }
  addTo(program) {
    this.addCharter(program);
    this.addRfc(program);
    this.addQa(program);
    this.addConfig(program);
    this.addCheck(program);
  }
  addCharter(program) {
    program.command("charter").description("print the core coding charter and language charters for selected files").argument("[paths...]").option("--stdin").option("--diff <base>").option("--repo").option("--path").exitOverride().action(
      async (paths, opts) => {
        const selectedSources = [
          paths.length > 0,
          opts.stdin === true,
          opts.diff !== void 0,
          opts.repo === true
        ];
        if (selectedSources.filter(Boolean).length > 1)
          throw new CharterSelectionError("Choose one of: paths, --stdin, --diff <base>, --repo");
        const selectedPaths = opts.stdin ? (await this.readStdin()).split("\n") : paths;
        const input = {
          ...opts.stdin || paths.length > 0 ? { paths: selectedPaths } : {},
          ...opts.diff === void 0 ? {} : { diff: opts.diff },
          repository: opts.repo ?? false,
          pathOutput: opts.path ?? false
        };
        const result = await this.invoke("charter", input, CharterResultSchema);
        if (result.unmatched)
          process.stderr.write(
            "No language charter matched these files; printing the core charter only.\n"
          );
        const output = opts.path ? result.charters.map((charter) => `${charter.path}
`).join("") : result.charters.map(
          (charter) => charter.contents.endsWith("\n") ? charter.contents : `${charter.contents}
`
        ).join("\n");
        process.stdout.write(output);
      }
    );
  }
  addRfc(program) {
    const rfc = program.command("rfc");
    rfc.command("dir").exitOverride().action(async () => {
      process.stdout.write(
        `${(await this.invoke("rfc-dir", {}, ConfigPathResultSchema)).path}
`
      );
    });
    rfc.command("next-id").exitOverride().action(async () => {
      process.stdout.write(`${(await this.invoke("rfc-next-id", {}, RfcIdResultSchema)).id}
`);
    });
  }
  addQa(program) {
    const qa = program.command("qa");
    qa.command("instructions").description("print the QA instructions that apply to a directory, nearest first, as JSON").option("--from <dir>").exitOverride().action(async (opts) => {
      process.stdout.write(
        `${JSON.stringify(await this.invoke("qa-instructions", opts.from === void 0 ? {} : { from: opts.from }, z27.object({ found: z27.boolean(), sources: z27.array(z27.unknown()) })))}
`
      );
    });
    qa.command("evidence-dir").description(
      "print where QA evidence for a ticket is written, and whether git ignores it, as JSON"
    ).argument("<ticket>").exitOverride().action(async (ticket) => {
      process.stdout.write(
        `${JSON.stringify(await this.invoke("qa-evidence-dir", { ticket }, z27.object({ path: z27.string(), gitignored: z27.boolean().nullable() })))}
`
      );
    });
    qa.command("recipe").description(
      "deprecated: print the path of the nearest QA instructions; use `qa instructions`"
    ).exitOverride().action(async () => {
      const result = await this.invoke("qa-recipe", {}, ConfigPathResultSchema);
      process.stderr.write(
        "`flight-rules qa recipe` is deprecated; use `flight-rules qa instructions`\n"
      );
      process.stdout.write(`${result.path}
`);
    });
  }
  addConfig(program) {
    const config = program.command("config");
    config.command("path").description("print the resolved config file path, whether or not it exists").exitOverride().action(async () => {
      process.stdout.write(
        `${(await this.invoke("config-path", {}, ConfigPathResultSchema)).path}
`
      );
    });
    config.command("show").description(
      "print the merged config, which file each value came from, and whether it is valid"
    ).exitOverride().action(async () => {
      process.stdout.write(
        `${JSON.stringify(await this.invoke("config-show", {}, ConfigInspectionResultSchema))}
`
      );
    });
    const scopeHelp = "where to write: user, project, local, or file; config show reports the selected host and exact paths (override with FLIGHT_RULES_HOST=claude|codex)";
    config.command("set").description("write one config value; array keys take several values").argument("<key>").argument("<values...>").addOption(new Option2("--scope <scope>", scopeHelp).choices(configScopes)).exitOverride().action(async (key, values, options) => {
      const result = await this.invoke(
        "config-set",
        { key, values, ...options.scope === void 0 ? {} : { scope: options.scope } },
        z27.object({
          key: z27.string(),
          scope: z27.enum(configScopes),
          path: z27.string(),
          warning: z27.string().optional()
        })
      );
      process.stdout.write(`${JSON.stringify(result)}
`);
    });
    config.command("unset").description("remove one config value from a scope").argument("<key>").addOption(new Option2("--scope <scope>", scopeHelp).choices(configScopes)).exitOverride().action(async (key, options) => {
      const result = await this.invoke(
        "config-unset",
        { key, ...options.scope === void 0 ? {} : { scope: options.scope } },
        z27.object({ key: z27.string(), scope: z27.enum(configScopes), path: z27.string() })
      );
      process.stdout.write(`${JSON.stringify(result)}
`);
    });
  }
  addCheck(program) {
    program.command("check").addOption(
      new Option2(
        "--workflow <name>",
        "check readiness for this workflow before its first mutation"
      ).choices(WorkflowSchema.options)
    ).exitOverride().action(async (options) => {
      const input = ReadinessOptionsSchema.parse({ workflow: options.workflow });
      const report = await this.invoke("check", input, ReadinessResultSchema);
      process.stdout.write(`${JSON.stringify(report)}
`);
      if (!report.ok)
        throw new ReadinessFailedError("flight-rules check failed \u2014 see report above");
    });
  }
  async invoke(id, input, outputSchema) {
    const result = await this.registry.invoke(id, input);
    if (result.status !== "success")
      throw new OperationCliError({
        operationId: id,
        errorName: result.status === "error" ? result.error.name : result.error.name,
        message: result.error.message
      });
    return outputSchema.parse(result.data);
  }
};
var CharterSelectionError = class extends Error {
  name = "CharterSelectionError";
};

// src/operations/cli-coverage.ts
import { z as z28 } from "zod";
var RouteDispositionSchema = z28.discriminatedUnion("status", [
  z28.object({
    status: z28.literal("supported"),
    route: CliRouteSchema,
    operationId: OperationIdSchema
  }),
  z28.object({
    status: z28.literal("pending-migration"),
    route: CliRouteSchema,
    operationId: OperationIdSchema
  }),
  z28.object({ status: z28.literal("excluded"), route: CliRouteSchema, reason: z28.string().min(1) })
]);
var CliRouteCoveragePropsSchema = z28.object({ entries: z28.array(RouteDispositionSchema) });
var CliRouteCoverageError = class extends Error {
  name = "CliRouteCoverageError";
};
var ManifestCliRouteCoverage = class _ManifestCliRouteCoverage {
  entries;
  constructor(props) {
    this.entries = CliRouteCoveragePropsSchema.parse(props).entries;
  }
  check(program, catalog) {
    const discovered = _ManifestCliRouteCoverage.discover(program);
    const byPath = /* @__PURE__ */ new Map();
    for (const entry of this.entries) {
      const key = _ManifestCliRouteCoverage.routeKey(entry.route.path);
      if (byPath.has(key)) throw new CliRouteCoverageError(`Duplicate route disposition: ${key}`);
      byPath.set(key, entry);
    }
    const discoveredKeys = discovered.map((route) => _ManifestCliRouteCoverage.routeKey(route.path));
    const actual = new Set(discoveredKeys);
    if (actual.size !== discoveredKeys.length) {
      const duplicate = discoveredKeys.find((key, index) => discoveredKeys.indexOf(key) !== index);
      throw new CliRouteCoverageError(`Duplicate actionable CLI route: ${duplicate ?? "unknown"}`);
    }
    const missing = discovered.filter((route) => !byPath.has(_ManifestCliRouteCoverage.routeKey(route.path))).map((route) => _ManifestCliRouteCoverage.routeKey(route.path));
    const stale = this.entries.filter((entry) => !actual.has(_ManifestCliRouteCoverage.routeKey(entry.route.path))).map((entry) => _ManifestCliRouteCoverage.routeKey(entry.route.path));
    if (missing.length > 0 || stale.length > 0) {
      throw new CliRouteCoverageError(
        `CLI route coverage drift; missing: ${missing.join(", ") || "none"}; unknown: ${stale.join(", ") || "none"}`
      );
    }
    for (const route of discovered) {
      const entry = byPath.get(_ManifestCliRouteCoverage.routeKey(route.path));
      if (entry === void 0)
        throw new CliRouteCoverageError(
          `Missing disposition: ${_ManifestCliRouteCoverage.routeKey(route.path)}`
        );
      if (!_ManifestCliRouteCoverage.sameAliases(route.aliases, entry.route.aliases)) {
        throw new CliRouteCoverageError(
          `Alias coverage drift: ${_ManifestCliRouteCoverage.routeKey(route.path)}`
        );
      }
    }
    this.checkCatalog(catalog.list(), byPath);
    return discovered;
  }
  assertComplete(program, catalog) {
    this.check(program, catalog);
    const pending = this.entries.filter((entry) => entry.status === "pending-migration").map((entry) => _ManifestCliRouteCoverage.routeKey(entry.route.path));
    if (pending.length > 0)
      throw new CliRouteCoverageError(
        `Core operations remain pending migration: ${pending.join(", ")}`
      );
  }
  list() {
    return this.entries.map((entry) => structuredClone(entry));
  }
  checkCatalog(operations, dispositions) {
    const operationIds = /* @__PURE__ */ new Set();
    const operationRoutes = /* @__PURE__ */ new Set();
    for (const operation of operations) {
      if (operationIds.has(operation.id))
        throw new CliRouteCoverageError(`Duplicate executable operation id: ${operation.id}`);
      operationIds.add(operation.id);
      const key = _ManifestCliRouteCoverage.routeKey(operation.cli.path);
      if (operationRoutes.has(key))
        throw new CliRouteCoverageError(`Duplicate executable operation route: ${key}`);
      operationRoutes.add(key);
      const disposition = dispositions.get(key);
      if (disposition?.status !== "supported") {
        throw new CliRouteCoverageError(
          `Executable operation ${operation.id} has no supported CLI route: ${key}`
        );
      }
      if (disposition.operationId !== operation.id || !_ManifestCliRouteCoverage.sameAliases(operation.cli.aliases, disposition.route.aliases)) {
        throw new CliRouteCoverageError(`Executable operation mapping mismatch: ${key}`);
      }
    }
    for (const disposition of dispositions.values()) {
      if (disposition.status !== "supported") continue;
      const matchingOperations = operations.filter(
        (operation2) => operation2.id === disposition.operationId
      );
      if (matchingOperations.length !== 1) {
        throw new CliRouteCoverageError(
          `Supported CLI route ${_ManifestCliRouteCoverage.routeKey(disposition.route.path)} must map to exactly one executable operation`
        );
      }
      const operation = matchingOperations[0];
      if (operation === void 0 || _ManifestCliRouteCoverage.routeKey(operation.cli.path) !== _ManifestCliRouteCoverage.routeKey(disposition.route.path)) {
        throw new CliRouteCoverageError(
          `Supported CLI route mapping mismatch: ${_ManifestCliRouteCoverage.routeKey(disposition.route.path)}`
        );
      }
    }
  }
  static routeKey(path) {
    return path.join(" ");
  }
  static sameAliases(left, right) {
    return left.slice().sort().join("\0") === right.slice().sort().join("\0");
  }
  static discover(program) {
    const routes = [];
    const visit = (command, parentPath) => {
      const currentPath = command.name() === program.name() && parentPath.length === 0 ? parentPath : [...parentPath, command.name()];
      const actionHandler = Object.getOwnPropertyDescriptor(command, "_actionHandler")?.value;
      if (typeof actionHandler === "function") {
        const aliases = typeof command.aliases === "function" ? command.aliases() : [];
        routes.push({ path: currentPath, aliases: [...aliases] });
      }
      for (const child of command.commands) visit(child, currentPath);
    };
    visit(program, []);
    return routes;
  }
};
var excludedRoutes = [
  {
    path: ["mcp"],
    aliases: [],
    reason: "Starts a local stdio transport whose operations are registered from the shared catalog."
  },
  {
    path: ["git", "raw"],
    aliases: [],
    reason: "Runs host git with inherited stdio; deliberately not an operation so it is never served over MCP."
  },
  {
    path: ["git", "force-grant"],
    aliases: [],
    reason: "Records the human's force grant in the repository's git dir; deliberately not an operation so an agent can never create one over MCP."
  },
  {
    path: ["worktree", "add"],
    aliases: [],
    reason: "Creates a git worktree, runs the repository's package manager and records the worktree in the git dir; a local action on the caller's checkout that an MCP or SDK client has no checkout to run in."
  },
  {
    path: ["worktree", "list"],
    aliases: [],
    reason: "Reads the worktree registry in the repository's git dir; it describes the caller's local checkout, so it is not served over MCP."
  },
  {
    path: ["worktree", "remove"],
    aliases: [],
    reason: "Deletes a worktree directory from the caller's checkout; a destructive local action deliberately kept off MCP."
  },
  {
    path: ["worktree", "sweep"],
    aliases: [],
    reason: "Commits unfinished work to a local park branch and deletes worktree directories from the caller's checkout; a destructive local action deliberately kept off MCP."
  },
  {
    path: ["worktree", "prune"],
    aliases: [],
    reason: "Drops registry entries and deletes abandoned worktree directories from the caller's checkout; a destructive local action deliberately kept off MCP."
  },
  {
    path: ["hook", "pre-bash"],
    aliases: ["guard-commit"],
    reason: "Consumes Claude hook payloads and governs host shell commands."
  },
  {
    path: ["hook", "subagent-status"],
    aliases: [],
    reason: "Consumes Claude Code and Codex sub-agent lifecycle payloads and writes local status files."
  },
  {
    path: ["hook", "mission-marker"],
    aliases: [],
    reason: "Consumes Claude Code and Codex PostToolUse payloads and writes local mission marker files."
  },
  {
    path: ["hook", "mission-stop"],
    aliases: [],
    reason: "Consumes Claude Code and Codex Stop payloads and answers the host with a block decision; it is the host's lifecycle hook, not a capability an MCP client calls."
  },
  {
    path: ["ask"],
    aliases: [],
    reason: "Uses the calling shell's host session and the local session mailbox; an MCP or SDK call has no host session."
  },
  {
    path: ["show"],
    aliases: [],
    reason: "Publishes a file through the calling shell's host session and local session mailbox; an MCP or SDK call has no host session."
  },
  {
    path: ["comments"],
    aliases: [],
    reason: "Reads the calling shell's host session and the local session mailbox; an MCP or SDK call has no host session."
  },
  {
    path: ["mission", "start"],
    aliases: [],
    reason: "Records the go-ahead in the local state folder for the calling shell's checkout and announces the mission to the session's mission-marker hook, which only sees shell commands; an MCP call would never arm a marker."
  },
  {
    path: ["mission", "settle"],
    aliases: [],
    reason: "Writes the settled list of the run that mission start stored for the calling shell's checkout; like mission start, it is the session's own bookkeeping, not a tracker operation."
  },
  {
    path: ["mission", "stop"],
    aliases: [],
    reason: "Announces the end of a mission to the session's mission-marker hook, which only sees shell commands; an MCP call would never clear a marker."
  },
  {
    path: ["mission", "lease", "acquire"],
    aliases: [],
    reason: "Takes the scope lease for the calling shell's host session without writing a run or a mission marker, so a skill can hold a scope within one turn; an MCP call has no host session."
  },
  {
    path: ["mission", "lease", "release"],
    aliases: [],
    reason: "Releases the scope lease the calling shell's host session holds; an MCP call has no host session."
  },
  {
    path: ["agents", "status"],
    aliases: [],
    reason: "Inspects native Codex registration files on the local host."
  },
  {
    path: ["agents", "install"],
    aliases: [],
    reason: "Installs native Codex agent registrations into host-owned directories."
  }
];
var cliRouteCoverage = new ManifestCliRouteCoverage({
  entries: [
    { status: "supported", route: { path: ["doc"], aliases: [] }, operationId: "doc" },
    ...[
      ["tdd create", "tdd-create"],
      ["tdd comment", "tdd-comment"],
      ["epic create", "epic-create"],
      ["epic edit", "epic-edit"],
      ["epic link-initiative", "epic-link-initiative"],
      ["initiative create", "initiative-create"],
      ["initiative edit", "initiative-edit"],
      ["ticket create", "ticket-create"],
      ["ticket edit", "ticket-edit"],
      ["ticket get", "ticket-get"],
      ["ticket transitions", "ticket-transitions"],
      ["ticket block", "ticket-block"],
      ["ticket unblock", "ticket-unblock"],
      ["ticket status", "ticket-status"],
      ["ticket advance", "ticket-advance"],
      ["ticket comment", "ticket-comment"],
      ["ticket label", "ticket-label"],
      ["users get", "users-get"],
      ["tdd edit", "tdd-edit"],
      ["tdd get", "tdd-get"],
      ["epic get", "epic-get"],
      ["epic plan", "epic-plan"],
      ["epic review-plan", "epic-review-plan"],
      ["initiative get", "initiative-get"],
      ["initiative plan", "initiative-plan"],
      ["initiative review-plan", "initiative-review-plan"],
      ["mission status", "mission-status"],
      ["charter", "charter"],
      ["rfc dir", "rfc-dir"],
      ["rfc next-id", "rfc-next-id"],
      ["qa instructions", "qa-instructions"],
      ["qa evidence-dir", "qa-evidence-dir"],
      ["qa recipe", "qa-recipe"],
      ["config path", "config-path"],
      ["config show", "config-show"],
      ["config set", "config-set"],
      ["config unset", "config-unset"],
      ["git commit", "git-commit"],
      ["git checkout", "git-checkout"],
      ["git push", "git-push"],
      ["git merge", "git-merge"],
      ["repository locate", "repository-locate"],
      ["commit-message", "commit-message"],
      ["branch-name", "branch-name"],
      ["check", "check"],
      ["review schema", "review-schema"],
      ["review validate", "review-validate"],
      ["review render", "review-render"],
      ["review state", "review-state"],
      ["review context", "review-context"],
      ["review plan", "review-plan"],
      ["pr create", "pr-create"],
      ["pr comment", "pr-comment"],
      ["pr edit", "pr-edit"],
      ["pr list", "pr-list"],
      ["pr threads", "pr-threads"],
      ["pr thread-reply", "pr-thread-reply"],
      ["pr request-review", "pr-request-review"],
      ["pr rerun-review", "pr-rerun-review"],
      ["pr merge-status", "pr-merge-status"],
      ["pr merge", "pr-merge"]
    ].map(([path, operationId]) => ({
      status: "supported",
      route: { path: (path ?? "").split(" "), aliases: [] },
      operationId: operationId ?? ""
    })),
    ...excludedRoutes.map((route) => ({
      status: "excluded",
      route,
      reason: route.reason
    }))
  ]
});

// src/operations/tracker-entity-operations.ts
import { existsSync as existsSync10, realpathSync as realpathSync6, statSync as statSync7 } from "node:fs";
import { isAbsolute as isAbsolute7, relative as relative4, resolve as resolve11 } from "node:path";
import { z as z58 } from "zod";

// src/tasks/evidence/evidence.ts
import { realpathSync as realpathSync4 } from "node:fs";
import { basename as basename4 } from "node:path/posix";
import { z as z29 } from "zod";
var mediaReference = /(!?)\[([^\]]*)\]\(\s*<?([^\s()<>]+)>?(?:\s+"[^"]*")?\s*\)/g;
var absoluteTarget = /^[a-zA-Z][a-zA-Z0-9+.-]*:|^\/\/|^#/;
var localPrefix = /^(?:\.\/)+/;
var fenceRun2 = /^ {0,3}(`{3,}|~{3,})(.*)$/;
var AttachmentSpecSchema = z29.string().min(1).transform((spec) => {
  const hash = spec.lastIndexOf("#");
  const path = hash > 0 ? spec.slice(0, hash) : spec;
  const caption = hash > 0 ? spec.slice(hash + 1).trim() : "";
  return { path, caption: caption.length > 0 ? caption : basename4(path) };
});
var DuplicateEvidenceNameError = class extends Error {
  name = "DuplicateEvidenceNameError";
  constructor(props) {
    super(`Two attachments share the filename "${props.filename}": ${props.paths.join(", ")}`);
  }
};
var EvidenceUploadFailure = class extends Error {
  name = "EvidenceUploadFailure";
  attachments;
  constructor(props) {
    super(
      props.attachments.length === 0 && props.cause instanceof Error ? props.cause.message : "One or more attachments could not be uploaded",
      { cause: props.cause }
    );
    this.attachments = props.attachments;
  }
};
var TechnicalDesignAttachmentUploader = class {
  tracker;
  constructor(props) {
    this.tracker = props.tracker;
  }
  addAttachment(entityId2, filePath) {
    return this.tracker.addTechnicalDesignAttachment(entityId2, filePath);
  }
};
var TrackerEvidenceService = class {
  tracker;
  constructor(props) {
    this.tracker = props.tracker;
  }
  async attach(input) {
    const specs = this.parseSpecs(input.specs);
    const attachments = [];
    for (const spec of specs) {
      try {
        const uploaded = await this.tracker.addAttachment(input.ticketId, spec.path);
        attachments.push({
          ...uploaded,
          path: spec.path,
          caption: spec.caption,
          referenced: false
        });
      } catch (cause) {
        throw new EvidenceUploadFailure({ cause, attachments });
      }
    }
    const byName = /* @__PURE__ */ new Map();
    for (const attachment of attachments) byName.set(basename4(attachment.path), attachment);
    const rewritten = this.rewriteReferences(input.body, byName);
    return { body: this.appendUnreferenced(rewritten, attachments), attachments };
  }
  prepareBody(input) {
    const specs = this.parseSpecs(input.specs);
    const attachments = specs.map((spec) => ({
      id: "pending",
      filename: basename4(spec.path),
      mimeType: "application/octet-stream",
      path: spec.path,
      caption: spec.caption,
      referenced: false
    }));
    const byName = /* @__PURE__ */ new Map();
    for (const attachment of attachments) byName.set(basename4(attachment.path), attachment);
    const rewritten = this.rewriteReferences(input.body, byName);
    return this.appendUnreferenced(rewritten, attachments);
  }
  parseSpecs(specs) {
    const parsed = specs.map((spec) => AttachmentSpecSchema.parse(spec));
    this.rejectDuplicateNames(parsed);
    return parsed;
  }
  rejectDuplicateNames(specs) {
    const paths = /* @__PURE__ */ new Map();
    for (const spec of specs) {
      const name = basename4(spec.path);
      paths.set(name, [...paths.get(name) ?? [], spec.path]);
    }
    for (const [filename, group] of paths) {
      if (group.length > 1) throw new DuplicateEvidenceNameError({ filename, paths: group });
    }
  }
  rewriteReferences(body, byName) {
    let fence;
    return body.split("\n").map((line) => {
      if (fence === void 0) {
        const opened = this.openingFence(line);
        if (opened !== void 0) {
          fence = opened;
          return line;
        }
        return this.rewriteLine(line, byName);
      }
      if (this.closesFence(line, fence)) fence = void 0;
      return line;
    }).join("\n");
  }
  /**
   * A line opens a fence when it is a run of >=3 backticks or tildes; a backtick
   * fence's info string may not itself contain a backtick, which keeps inline
   * code from being read as a fence.
   */
  openingFence(line) {
    const match = fenceRun2.exec(line);
    if (match === null) return void 0;
    const run2 = match[1];
    const rest = match[2];
    if (run2 === void 0 || rest === void 0) return void 0;
    if (run2.charAt(0) === "`" && rest.includes("`")) return void 0;
    return { char: run2.charAt(0), length: run2.length };
  }
  /**
   * A line closes an open fence only when it is a run of the SAME character, at
   * least as long as the opening run, with nothing but whitespace after it.
   */
  closesFence(line, fence) {
    const match = fenceRun2.exec(line);
    if (match === null) return false;
    const run2 = match[1];
    const rest = match[2];
    if (run2 === void 0 || rest === void 0) return false;
    return run2.charAt(0) === fence.char && run2.length >= fence.length && rest.trim().length === 0;
  }
  rewriteLine(line, byName) {
    let result = "";
    let last = 0;
    mediaReference.lastIndex = 0;
    for (let match = mediaReference.exec(line); match !== null; match = mediaReference.exec(line)) {
      const whole = match[0];
      const bang = match[1];
      const label = match[2];
      const target = match[3];
      result += line.slice(last, match.index);
      const attachment = bang !== void 0 && label !== void 0 && target !== void 0 ? this.resolve(target, byName) : void 0;
      if (attachment === void 0 || bang === void 0 || label === void 0) {
        result += whole;
      } else {
        attachment.referenced = true;
        result += `${bang}[${label}](attachment:${attachment.filename})`;
      }
      last = match.index + whole.length;
    }
    return result + line.slice(last);
  }
  resolve(target, byName) {
    if (absoluteTarget.test(target)) return void 0;
    if (target.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(target)) {
      try {
        const realTarget = realpathSync4(target);
        return [...byName.values()].find((attachment) => {
          try {
            return realpathSync4(attachment.path) === realTarget;
          } catch {
            return false;
          }
        });
      } catch {
        return void 0;
      }
    }
    return byName.get(basename4(target.replace(localPrefix, "")));
  }
  appendUnreferenced(body, attachments) {
    let result = body;
    for (const attachment of attachments) {
      if (!attachment.referenced)
        result += `

![${attachment.caption}](attachment:${attachment.filename})`;
    }
    return result;
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/body-format-definition-props.js
import { z as z30 } from "zod";
var bodyFormatDefinitionPropsSchema = z30.object({
  name: z30.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/).describe("A kebab-case body format name, such as `layered-body`."),
  version: z30.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/).describe("The current `<major>.<minor>` version of this body format.")
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/body-format-definition.js
var BodyFormatDefinition = class {
  name;
  version;
  schema;
  constructor(props) {
    const { version } = bodyFormatDefinitionPropsSchema.parse(props);
    this.name = props.name;
    this.version = version;
    this.schema = props.schema;
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/bug-report.js
import { z as z32 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/body-block.js
import { z as z31 } from "zod";
function bodyBlockSchema(kinds) {
  return z31.object({
    kind: z31.enum(kinds).describe("Which section of the body this block is."),
    heading: z31.string().min(1).optional().describe("The heading text, or the details summary for a details block. Absent on a preamble."),
    markdown: z31.string().min(1).describe("The block exactly as written, with its heading line, details wrapper, blank lines and line endings.")
  });
}
var checklistItem = z31.object({
  text: z31.string().describe("The checklist item text, trimmed."),
  done: z31.boolean().describe("Whether the box is checked.")
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/bug-report.js
var bugReportBlockKinds = [
  "preamble",
  "symptom",
  "environment",
  "stepsToReproduce",
  "expectedVsActual",
  "rootCause",
  "fixedWhen",
  "evidence",
  "reproductionNotes",
  "metadata",
  "extra"
];
var section = z32.string().min(1).describe("The section content without its heading, trimmed.");
var bugReport = new BodyFormatDefinition({
  name: "bug-report",
  version: "1.0",
  schema: z32.object({
    format: z32.literal("bug-report"),
    blocks: z32.array(bodyBlockSchema(bugReportBlockKinds)).min(1).describe("Every byte of the body in order. Concatenating the `markdown` of each block reproduces the source exactly. The views are derived from these blocks, which win when they disagree."),
    sections: z32.object({
      symptom: section,
      environment: section.optional(),
      stepsToReproduce: section,
      expectedVsActual: section,
      rootCause: section.optional(),
      fixedWhen: section,
      evidence: section.optional(),
      reproductionNotes: section.optional()
    }).describe("The named sections, derived from `blocks`. Symptom, Steps To Reproduce, Expected vs Actual and Fixed When must be present for a body to be valid."),
    fixedWhenItems: z32.array(checklistItem).describe("The `- [ ]` and `- [x]` items of Fixed When."),
    metadata: z32.record(z32.string(), z32.unknown()).optional().describe("The YAML of the LLM Context block, parsed.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/layered-body.js
import { z as z33 } from "zod";
var layeredBodyLevels = ["initiative", "epic", "ticket"];
var layeredBodyBlockKinds = [
  "preamble",
  "problemStatement",
  "solution",
  "acceptanceCriteria",
  "technicalWriteup",
  "guidedWalkthrough",
  "metadata",
  "extra"
];
var section2 = z33.string().min(1).describe("The section content without its heading, trimmed.");
var subsection = z33.object({
  heading: z33.string().min(1).describe("The level-3 heading text."),
  markdown: z33.string().describe("Everything under that heading, trimmed.")
});
var layeredBody = new BodyFormatDefinition({
  name: "layered-body",
  version: "1.0",
  schema: z33.object({
    format: z33.literal("layered-body"),
    level: z33.enum(layeredBodyLevels).optional().describe("Absent when unknown: a body read back from a tracker does not say its level."),
    blocks: z33.array(bodyBlockSchema(layeredBodyBlockKinds)).min(1).describe("Every byte of the body in order. Concatenating the `markdown` of each block reproduces the source exactly. The views are derived from these blocks, which win when they disagree."),
    sections: z33.object({
      problemStatement: section2,
      solution: section2,
      acceptanceCriteria: section2,
      technicalWriteup: section2.optional(),
      guidedWalkthrough: section2.optional()
    }).describe("The named sections, derived from `blocks`. The three required sections must be present for a body to be valid."),
    acceptanceCriteriaItems: z33.array(checklistItem).describe("The `- [ ]` and `- [x]` items of the Acceptance Criteria."),
    technicalWriteup: z33.object({
      context: z33.string().optional().describe("The text after `**Context:**`, when the line is present."),
      subsections: z33.array(subsection).describe("The level-3 headings, such as Ticket Sketch, Decisions, Deferred, Out of scope and Gaps and traps.")
    }).optional().describe("The High-level technical writeup, when the body has one."),
    metadata: z33.record(z33.string(), z33.unknown()).optional().describe("The YAML of the LLM Context block, parsed.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/pull-request-body.js
import { z as z34 } from "zod";
var pullRequestBodyBlockKinds = [
  "preamble",
  "whatWasChanged",
  "whyWasItChanged",
  "otsMaterials",
  "ticketLink",
  "extra"
];
var maxChangeLineLength = 256;
var maxChangeLines = 5;
var pullRequestBody = new BodyFormatDefinition({
  name: "pull-request-body",
  version: "1.0",
  schema: z34.object({
    format: z34.literal("pull-request-body"),
    blocks: z34.array(bodyBlockSchema(pullRequestBodyBlockKinds)).min(1).describe("Every byte of the body in order. Concatenating the `markdown` of each block reproduces the source exactly, so a body edited on GitHub still round-trips. The fields are derived from these blocks, which win when they disagree."),
    whatWasChanged: z34.array(z34.string().min(1).max(maxChangeLineLength)).min(1).max(maxChangeLines).describe("One bullet per change, without the leading `- `."),
    whyWasItChanged: z34.string().min(1).describe("The reason, trimmed."),
    otsMaterials: z34.string().min(1).optional().describe("The text inside the OTS Materials details block, trimmed."),
    ticket: z34.object({
      id: z34.string().min(1).optional(),
      url: z34.url().optional()
    }).optional().describe("The Ticket Link section. Absent when the body has none.")
  })
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown-blocks.js
import { z as z35 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown/line-scan.js
var LineScan = class {
  at(text2, index) {
    return text2.charAt(index);
  }
  /** How many spaces start the text, up to `max`. */
  spaces(text2, max) {
    let count = 0;
    while (count < max && this.at(text2, count) === " ")
      count += 1;
    return count;
  }
  run(text2, from, char) {
    let length = 0;
    while (this.at(text2, from + length) === char)
      length += 1;
    return length;
  }
  delimiter(text2) {
    const indent = this.spaces(text2, 3);
    const char = this.at(text2, indent);
    if (char !== "`" && char !== "~")
      return void 0;
    const length = this.run(text2, indent, char);
    return length < 3 ? void 0 : { indent, char, length, end: indent + length };
  }
  /** The index of the first character from `from` that is not a space or a tab. */
  skipBlank(text2, from) {
    let index = from;
    while (this.isBlankChar(this.at(text2, index)))
      index += 1;
    return index;
  }
  /** Whether everything from `from` is a space or a tab. */
  onlyBlank(text2, from) {
    return this.skipBlank(text2, from) >= text2.length;
  }
  /** Whether `char` does not occur from `from` on. */
  lacks(text2, from, char) {
    for (let index = from; index < text2.length; index += 1) {
      if (this.at(text2, index) === char)
        return false;
    }
    return true;
  }
  /** Whether the text from `from` to the end holds no line terminator, matching what a regular expression's `.*` would accept; this treats U+2028 and U+2029 as terminators too. */
  isPlainLine(text2, from) {
    for (let index = from; index < text2.length; index += 1) {
      const char = this.at(text2, index);
      if (char === "\r" || char === "\n")
        return false;
      if (char === "\u2028" || char === "\u2029")
        return false;
    }
    return true;
  }
  /** The index of the first character that is not whitespace. */
  skipWhitespace(text2) {
    let index = 0;
    while (index < text2.length && /\s/.test(this.at(text2, index)))
      index += 1;
    return index;
  }
  literalAt(text2, index, literal, foldCase = false) {
    for (let offset = 0; offset < literal.length; offset += 1) {
      const char = this.at(text2, index + offset);
      const seen = foldCase ? char.toLowerCase() : char;
      if (seen !== literal.charAt(offset))
        return false;
    }
    return true;
  }
  /** The index of the first occurrence of `literal` at or after `from`, or -1. */
  indexOf(text2, literal, from = 0, foldCase = false) {
    for (let index = from; index + literal.length <= text2.length; index += 1) {
      if (this.literalAt(text2, index, literal, foldCase))
        return index;
    }
    return -1;
  }
  /** Whether a `<details` opening tag starts at `index`: any letter case, then the end of the text, `>` or whitespace. `<details/>` and `<details-x>` are not opening tags. */
  opensDetails(text2, index) {
    if (!this.literalAt(text2, index, "<details", true))
      return false;
    const after = this.at(text2, index + "<details".length);
    return after === "" || after === ">" || /\s/.test(after);
  }
  /** Whether a `</details>` closing tag starts at `index`, in any letter case. */
  closesDetails(text2, index) {
    return this.literalAt(text2, index, "</details>", true);
  }
  /** The index of the last `</details>` closing tag, in any letter case, or -1. */
  lastClosingDetails(text2) {
    for (let index = text2.length - 1; index >= 0; index -= 1) {
      if (this.closesDetails(text2, index))
        return index;
    }
    return -1;
  }
  /** For each backtick run in the line from `from` that opens a code span, the index just past the run that closes it, keyed by the opening run's start. A backslash escapes a backtick outside a code span, so after an odd number of backslashes the run's first backtick is literal and the rest of the run opens; inside a span a backslash escapes nothing, so a closer is the next run of exactly the opener's length. An opener with no such closer is literal. Each run is visited once, so the work is linear. */
  codeSpans(content, from) {
    const runs = [];
    const byLength = /* @__PURE__ */ new Map();
    let index = from;
    while (index < content.length) {
      if (this.at(content, index) !== "`") {
        index += 1;
        continue;
      }
      const length = this.run(content, index, "`");
      const escaped = this.backslashesBefore(content, index, from) % 2 === 1;
      const positions = byLength.get(length) ?? [];
      positions.push(runs.length);
      byLength.set(length, positions);
      runs.push({
        start: index,
        length,
        opens: escaped ? length - 1 : length
      });
      index += length;
    }
    const spans = /* @__PURE__ */ new Map();
    const cursors = /* @__PURE__ */ new Map();
    let position = 0;
    while (position < runs.length) {
      const { start, opens } = runs[position] ?? { start: 0, opens: 0 };
      const closer = this.closerAfter(byLength, cursors, position, opens);
      if (closer === -1) {
        position += 1;
        continue;
      }
      const { start: closeStart, length } = runs[closer] ?? {
        start: 0,
        length: 0
      };
      spans.set(start, closeStart + length);
      position = closer + 1;
    }
    return spans;
  }
  /** The position of the next run after `position` whose raw length is `length`, or -1. The cursor for each length only moves forward, because `position` only does. */
  closerAfter(byLength, cursors, position, length) {
    const positions = byLength.get(length);
    if (length < 1 || positions === void 0)
      return -1;
    let cursor = cursors.get(length) ?? 0;
    while (cursor < positions.length && (positions[cursor] ?? 0) <= position) {
      cursor += 1;
    }
    cursors.set(length, cursor);
    return positions[cursor] ?? -1;
  }
  /** How many backslashes sit directly before `index`, not looking before `from`. */
  backslashesBefore(content, index, from) {
    let count = 0;
    while (index - count > from && this.at(content, index - count - 1) === "\\") {
      count += 1;
    }
    return count;
  }
  isBlankChar(char) {
    return char === " " || char === "	";
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown/markdown-fence.js
var MarkdownFence = class {
  marker;
  scan = new LineScan();
  /** Whether the lines fed so far leave a fence unclosed. */
  get open() {
    return this.marker !== void 0;
  }
  /** Feeds the next line, without its ending. Returns whether the line is part of a fence, counting the opening and closing fence lines. */
  consume(content) {
    const run2 = this.scan.delimiter(content);
    if (this.marker === void 0) {
      if (run2 === void 0)
        return false;
      const opens = run2.char === "`" ? this.scan.lacks(content, run2.end, "`") : this.scan.isPlainLine(content, run2.end);
      if (!opens)
        return false;
      this.marker = content.slice(run2.indent, run2.end);
      return true;
    }
    if (run2 !== void 0 && run2.char === this.marker.charAt(0) && run2.length >= this.marker.length && this.scan.onlyBlank(content, run2.end)) {
      this.marker = void 0;
    }
    return true;
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown/markdown-lines.js
var MarkdownLines = class _MarkdownLines {
  /** Splits on `\n` and keeps each line's own ending, so joining the result gives the input back. */
  static split(markdown) {
    return markdown.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  }
  static content(line) {
    return line.replace(/\r?\n$/, "");
  }
  static endingOf(line) {
    return line.slice(_MarkdownLines.content(line).length);
  }
  static isBlank(line) {
    return _MarkdownLines.content(line).trim() === "";
  }
  /** `\r\n` when the text uses it anywhere, otherwise `\n`. */
  static dominantEnding(markdown) {
    return markdown.includes("\r\n") ? "\r\n" : "\n";
  }
  /** The whitespace that closes the text: the last line's ending plus any blank lines after it. */
  static trailingWhitespace(markdown) {
    return markdown.slice(markdown.trimEnd().length);
  }
  static withEnding(markdown, ending) {
    return markdown.replace(/\r?\n/g, ending);
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown-blocks.js
var fenceAwareMarkdownBlocksPropsSchema = z35.object({
  headingLevel: z35.number().int().min(1).max(6).describe("The heading level that starts a segment."),
  detailsSummaries: z35.array(z35.instanceof(RegExp)).default([]).describe("A `<details>` block whose summary matches one of these is its own segment. Any other `<details>` block stays inside the segment it appears in.")
});
var FenceAwareMarkdownBlocks = class {
  headingLevel;
  detailsSummaries;
  scanner;
  constructor(props) {
    const parsed = fenceAwareMarkdownBlocksPropsSchema.parse(props);
    this.headingLevel = parsed.headingLevel;
    this.detailsSummaries = parsed.detailsSummaries;
    this.scanner = new LineScan();
  }
  scan(markdown) {
    const lines = MarkdownLines.split(markdown);
    const segments = [];
    const fence = new MarkdownFence();
    const detailsEnds = this.detailsEnds(lines);
    let open;
    let index = 0;
    while (index < lines.length) {
      const line = lines[index] ?? "";
      const content = MarkdownLines.content(line);
      const inFence = fence.consume(content);
      const heading = inFence ? void 0 : this.trimmed(this.headingText(content));
      if (heading !== void 0) {
        this.close(segments, open);
        open = { kind: "heading", heading, lines: [line] };
        index += 1;
        continue;
      }
      const end = inFence ? void 0 : detailsEnds.get(index);
      if (end === void 0) {
        open ??= this.openUnheaded(segments);
        open.lines.push(line);
        index += 1;
        continue;
      }
      const details = lines.slice(index, end + 1).join("");
      const summary = this.matchedSummary(details);
      if (summary === void 0) {
        open ??= this.openUnheaded(segments);
        open.lines.push(...lines.slice(index, end + 1));
        index = end + 1;
        continue;
      }
      let next = end + 1;
      while (next < lines.length && this.isBlank(lines[next] ?? "")) {
        next += 1;
      }
      this.close(segments, open);
      open = void 0;
      segments.push({
        kind: "details",
        heading: summary,
        markdown: lines.slice(index, next).join("")
      });
      index = next;
    }
    this.close(segments, open);
    return segments;
  }
  openUnheaded(segments) {
    return { kind: segments.length === 0 ? "preamble" : "tail", lines: [] };
  }
  close(segments, open) {
    if (open === void 0)
      return;
    const segment = {
      kind: open.kind,
      markdown: open.lines.join("")
    };
    if (open.heading !== void 0)
      segment.heading = open.heading;
    segments.push(segment);
  }
  /** The heading text without trailing whitespace or an optional ATX closing sequence. */
  trimmed(text2) {
    if (text2 === void 0)
      return void 0;
    const end = this.withoutBlanks(text2, text2.length);
    let hashes = end;
    while (hashes > 0 && this.scanner.at(text2, hashes - 1) === "#") {
      hashes -= 1;
    }
    const closes = hashes < end && (hashes === 0 || this.isBlankChar(this.scanner.at(text2, hashes - 1)));
    return text2.slice(0, closes ? this.withoutBlanks(text2, hashes) : end);
  }
  withoutBlanks(text2, from) {
    let end = from;
    while (end > 0 && this.isBlankChar(this.scanner.at(text2, end - 1))) {
      end -= 1;
    }
    return end;
  }
  /** The heading text of an ATX heading at exactly this level, with its trailing whitespace still on. */
  headingText(content) {
    const indent = this.scanner.spaces(content, 3);
    if (this.scanner.run(content, indent, "#") !== this.headingLevel) {
      return void 0;
    }
    const afterHashes = indent + this.headingLevel;
    const text2 = this.scanner.skipBlank(content, afterHashes);
    const first = this.scanner.at(content, text2);
    if (text2 === afterHashes || first === "" || /\s/.test(first)) {
      return void 0;
    }
    return this.scanner.isPlainLine(content, text2 + 1) ? content.slice(text2) : void 0;
  }
  isBlank(line) {
    return MarkdownLines.isBlank(line);
  }
  isBlankChar(char) {
    return char === " " || char === "	";
  }
  /** Pairs each line that starts a `<details` block with the line that closes it, in one forward pass. Lines inside fenced code do not count. A block that never closes has no entry. */
  detailsEnds(lines) {
    const ends = /* @__PURE__ */ new Map();
    const pending = [];
    const fence = new MarkdownFence();
    let depth = 0;
    lines.forEach((line, index) => {
      const text2 = MarkdownLines.content(line);
      if (fence.consume(text2))
        return;
      const baseline = depth;
      const first = this.scanner.skipWhitespace(text2);
      if (this.scanner.opensDetails(text2, first)) {
        pending.push({ line: index, baseline });
      }
      const tags = this.detailsTags(text2);
      depth += tags.opens;
      depth = Math.max(0, depth - tags.closes);
      while (pending.length > 0 && depth <= (pending.at(-1)?.baseline ?? 0)) {
        const resolved = pending.pop();
        if (resolved !== void 0)
          ends.set(resolved.line, index);
      }
    });
    return ends;
  }
  /** How many `<details` openers and `</details>` closers the line holds outside inline code spans. A backtick run with no matching run on the line is plain text, so tags after it still count. */
  detailsTags(text2) {
    const spans = this.scanner.codeSpans(text2, 0);
    const tags = { opens: 0, closes: 0 };
    let index = 0;
    while (index < text2.length) {
      if (this.scanner.at(text2, index) === "`") {
        index = spans.get(index) ?? index + this.scanner.run(text2, index, "`");
      } else if (this.scanner.opensDetails(text2, index)) {
        tags.opens += 1;
        index += 1;
      } else if (this.scanner.closesDetails(text2, index)) {
        tags.closes += 1;
        index += 1;
      } else {
        index += 1;
      }
    }
    return tags;
  }
  matchedSummary(details) {
    const opener = "<summary>";
    const start = this.scanner.indexOf(details, opener, 0, true);
    const end = start < 0 ? -1 : this.scanner.indexOf(details, "</summary>", start + opener.length, true);
    if (end < 0)
      return void 0;
    const summary = details.slice(start + opener.length, end).trim();
    return this.detailsSummaries.some((pattern) => pattern.test(summary)) ? summary : void 0;
  }
};

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown/markdown-checklist.js
var checklistItemPattern = /^( {0,3}-\s+\[)([ xX])(\]\s+)(.*)$/;
var FenceAwareMarkdownChecklist = class {
  criteria(markdown) {
    const fence = new MarkdownFence();
    const items = [];
    MarkdownLines.split(markdown).forEach((line, lineIndex) => {
      const content = MarkdownLines.content(line);
      if (fence.consume(content))
        return;
      const match = checklistItemPattern.exec(content);
      if (match === null)
        return;
      items.push({
        lineIndex,
        text: (match[4] ?? "").trim(),
        done: match[2] !== " "
      });
    });
    return items;
  }
};
var markdownChecklist = new FenceAwareMarkdownChecklist();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown/markdown-details.js
var summaryClose = "</summary>";
var SummaryMarkdownDetails = class {
  scan = new LineScan();
  detailsText(markdown) {
    const { start, end } = this.detailsRange(markdown);
    return markdown.slice(start, end).trim();
  }
  /** The offsets of the text inside a `<details>` block: after its `</summary>` (or its opening tag when it has no summary) up to the last `</details>`, or the end of the text when none closes it. */
  detailsRange(markdown) {
    const afterSummary = markdown.search(/<\/summary>/i);
    const start = afterSummary === -1 ? markdown.indexOf(">") + 1 : afterSummary + "</summary>".length;
    const end = this.scan.lastClosingDetails(markdown);
    return { start, end: end < start ? markdown.length : end };
  }
  /** The text of the leading `<details>` wrapper, matched to its own closing tag. */
  matchedDetailsText(markdown) {
    const { start, end } = this.matchedDetailsRange(markdown);
    return markdown.slice(start, end).trim();
  }
  /** Like `detailsRange`, but the wrapper is the first `<details>` in the text and ends at its own `</details>`, counting nested `<details>` blocks, so text after it is outside the range. Tags inside inline code spans (within one line) and inside fenced code are not tags. When the tags never balance, the wrapper ends at the last `</details>` after its opening tag, or at the end of the text when there is none. It runs in one pass over the text, whose cost is linear in its length. */
  matchedDetailsRange(markdown) {
    const opening = this.nextOpening(markdown);
    const openEnd = markdown.indexOf(">", opening === -1 ? 0 : opening);
    const bodyStart = openEnd === -1 ? markdown.length : openEnd + 1;
    const fence = new MarkdownFence();
    let depth = 1;
    let end = -1;
    let offset = 0;
    let summary = -1;
    let firstNested = -1;
    for (const line of MarkdownLines.split(markdown)) {
      const lineStart = offset;
      offset += line.length;
      if (offset <= bodyStart)
        continue;
      const content = MarkdownLines.content(line);
      const from = Math.max(0, bodyStart - lineStart);
      if (from === 0 && fence.consume(content))
        continue;
      const spans = this.scan.codeSpans(content, from);
      let index = from;
      while (index < content.length && end === -1) {
        const char = this.scan.at(content, index);
        if (char === "`") {
          index = spans.get(index) ?? index + this.scan.run(content, index, "`");
          continue;
        }
        if (char === "<") {
          const at = lineStart + index;
          if (this.scan.closesDetails(content, index)) {
            depth -= 1;
            if (depth === 0)
              end = at;
          } else if (this.scan.opensDetails(content, index)) {
            if (firstNested === -1)
              firstNested = at;
            depth += 1;
          } else if (summary === -1 && this.tagAt(content, index, summaryClose)) {
            summary = at;
          }
        }
        index += 1;
      }
      if (end !== -1)
        break;
    }
    if (end === -1) {
      const last = this.scan.lastClosingDetails(markdown);
      end = last < bodyStart ? markdown.length : last;
    }
    const summaryUsable = summary !== -1 && summary < end && (firstNested === -1 || summary < firstNested);
    const start = summaryUsable ? summary + summaryClose.length : bodyStart;
    return { start, end: Math.max(start, end) };
  }
  tagAt(markdown, index, tag) {
    return markdown.slice(index, index + tag.length).toLowerCase() === tag;
  }
  nextOpening(markdown) {
    let cursor = 0;
    while (cursor < markdown.length) {
      const next = markdown.indexOf("<", cursor);
      if (next === -1)
        return -1;
      if (this.scan.opensDetails(markdown, next))
        return next;
      cursor = next + 1;
    }
    return -1;
  }
};
var markdownDetails = new SummaryMarkdownDetails();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown/markdown-sections.js
var HeadingMarkdownSections = class {
  /** The text under the heading line of a section. */
  subsectionText(markdown) {
    return MarkdownLines.split(markdown).slice(1).join("").trim();
  }
};
var markdownSections = new HeadingMarkdownSections();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown/markdown-metadata.js
import { parse as parseYaml3 } from "yaml";
import { z as z36 } from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown/yaml-fence-scanner.js
var LineYamlFenceScanner = class {
  scan = new LineScan();
  find(markdown) {
    const fence = new MarkdownFence();
    let offset = 0;
    let candidate;
    for (const line of MarkdownLines.split(markdown)) {
      const content = MarkdownLines.content(line);
      const wasOpen = fence.open;
      fence.consume(content);
      if (!wasOpen && fence.open) {
        const run2 = this.yamlOpening(content);
        candidate = run2 === void 0 ? void 0 : {
          start: offset + line.length,
          indent: content.slice(0, run2.indent),
          opening: { at: offset + run2.indent, length: run2.length }
        };
      } else if (wasOpen && !fence.open && candidate !== void 0) {
        const closer = this.scan.delimiter(content);
        return {
          start: candidate.start,
          end: offset,
          indent: candidate.indent,
          empty: offset === candidate.start,
          opening: candidate.opening,
          closing: {
            at: offset + (closer?.indent ?? 0),
            length: closer?.length ?? 0
          }
        };
      }
      offset += line.length;
    }
    return void 0;
  }
  /** The opening delimiter run when the line is a fence whose info string starts with `yaml` or `yml`. */
  yamlOpening(content) {
    const run2 = this.scan.delimiter(content);
    if (run2 === void 0)
      return void 0;
    const word = this.scan.skipBlank(content, run2.end);
    if (!this.scan.literalAt(content, word, "y"))
      return void 0;
    const afterY = word + 1;
    const afterA = this.scan.at(content, afterY) === "a" ? afterY + 1 : afterY;
    if (!this.scan.literalAt(content, afterA, "ml"))
      return void 0;
    const after = afterA + 2;
    if (after >= content.length)
      return run2;
    const separator = this.scan.at(content, after);
    return (separator === " " || separator === "	") && this.scan.isPlainLine(content, after + 1) ? run2 : void 0;
  }
};
var yamlFenceScanner = new LineYamlFenceScanner();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/markdown/markdown-metadata.js
var metadataMappingSchema = z36.record(z36.string(), z36.unknown());
var YamlFenceMarkdownMetadata = class {
  metadata(markdown) {
    const fence = yamlFenceScanner.find(markdown);
    if (fence === void 0) {
      return { malformed: true, reason: "There is no fenced yaml block." };
    }
    const yaml = markdown.slice(fence.start, fence.end);
    let value;
    try {
      value = parseYaml3(yaml);
    } catch (error) {
      return {
        malformed: true,
        reason: error instanceof Error ? error.message : "The YAML is invalid."
      };
    }
    if (value === null || value === void 0) {
      return { malformed: false, value: {} };
    }
    const mapping = metadataMappingSchema.safeParse(value);
    if (!mapping.success) {
      return { malformed: true, reason: "The YAML is not a mapping." };
    }
    return { malformed: false, value: mapping.data };
  }
};
var markdownMetadata = new YamlFenceMarkdownMetadata();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/layered-body/layered-body-views.js
var contextLinePattern = /^\*\*Context:\*\*[ \t]*(.*)$/;
var MarkdownLayeredBodyViews = class {
  subsectionBlocks = new FenceAwareMarkdownBlocks({
    headingLevel: 3
  });
  sectionText(kind, markdown) {
    if (kind === "guidedWalkthrough" || kind === "metadata") {
      return markdownDetails.detailsText(markdown);
    }
    return markdownSections.subsectionText(markdown);
  }
  criteria(markdown) {
    return markdownChecklist.criteria(markdown);
  }
  contextLineIndex(headMarkdown) {
    const fence = new MarkdownFence();
    const lines = MarkdownLines.split(headMarkdown);
    for (const [lineIndex, line] of lines.entries()) {
      const content = MarkdownLines.content(line);
      if (fence.consume(content))
        continue;
      if (contextLinePattern.test(content))
        return lineIndex;
    }
    return void 0;
  }
  writeup(markdown) {
    const segments = this.subsectionBlocks.scan(markdown);
    const head = segments.find((segment) => segment.kind !== "heading");
    const contextIndex = this.contextLineIndex(head?.markdown ?? "");
    const contextLine = contextIndex === void 0 ? void 0 : MarkdownLines.split(head?.markdown ?? "")[contextIndex];
    const context = (contextLinePattern.exec(MarkdownLines.content(contextLine ?? ""))?.[1] ?? "").trim();
    const reading = {
      subsections: segments.filter((segment) => segment.kind === "heading").map((segment) => ({
        heading: segment.heading ?? "",
        markdown: markdownSections.subsectionText(segment.markdown)
      }))
    };
    if (context !== "")
      reading.context = context;
    return reading;
  }
  metadata(markdown) {
    return markdownMetadata.metadata(markdown);
  }
};
var layeredBodyViews = new MarkdownLayeredBodyViews();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/layered-body/layered-body-parser.js
var headingKinds = /* @__PURE__ */ new Map([
  ["problem statement", "problemStatement"],
  ["solution", "solution"],
  ["acceptance criteria", "acceptanceCriteria"],
  ["high-level technical writeup", "technicalWriteup"]
]);
var singletonKinds = [
  "problemStatement",
  "solution",
  "acceptanceCriteria",
  "technicalWriteup",
  "guidedWalkthrough",
  "metadata"
];
var ScannerLayeredBodyParser = class {
  views = layeredBodyViews;
  blocks = new FenceAwareMarkdownBlocks({
    headingLevel: 2,
    detailsSummaries: [/guided walkthrough/i, /llm context/i]
  });
  parse(markdown) {
    const seen = /* @__PURE__ */ new Set();
    const blocks = this.blocks.scan(markdown).map((segment) => {
      const kind = this.kindOf(segment, seen);
      seen.add(kind);
      const block = { kind, markdown: segment.markdown };
      if (segment.heading !== void 0)
        block.heading = segment.heading;
      return block;
    });
    return this.withViews(blocks);
  }
  kindOf(segment, seen) {
    const kind = this.candidateKind(segment);
    if (singletonKinds.includes(kind) && seen.has(kind))
      return "extra";
    return kind;
  }
  candidateKind(segment) {
    if (segment.kind === "preamble")
      return "preamble";
    if (segment.kind === "tail")
      return "extra";
    const heading = (segment.heading ?? "").toLowerCase();
    if (segment.kind === "details") {
      return /llm context/.test(heading) ? "metadata" : "guidedWalkthrough";
    }
    return headingKinds.get(heading) ?? "extra";
  }
  withViews(blocks) {
    const sections = {};
    const sectionKeys2 = [
      "problemStatement",
      "solution",
      "acceptanceCriteria",
      "technicalWriteup",
      "guidedWalkthrough"
    ];
    for (const key of sectionKeys2) {
      const block = blocks.find((candidate) => candidate.kind === key);
      const text2 = block === void 0 ? "" : this.views.sectionText(key, block.markdown);
      if (text2 !== "")
        sections[key] = text2;
    }
    const criteria = blocks.find((block) => block.kind === "acceptanceCriteria");
    const writeup = blocks.find((block) => block.kind === "technicalWriteup");
    const metadataBlock = blocks.find((block) => block.kind === "metadata");
    const metadata = metadataBlock === void 0 ? void 0 : this.views.metadata(metadataBlock.markdown);
    const value = metadata?.malformed === false ? metadata.value : void 0;
    const level = layeredBodyLevels.find((candidate) => candidate === value?.size);
    const draft = {
      format: "layered-body",
      blocks,
      sections,
      acceptanceCriteriaItems: (criteria === void 0 ? [] : this.views.criteria(criteria.markdown)).map(({ text: text2, done }) => ({ text: text2, done }))
    };
    if (level !== void 0)
      draft.level = level;
    if (writeup !== void 0) {
      draft.technicalWriteup = this.views.writeup(writeup.markdown);
    }
    if (value !== void 0)
      draft.metadata = value;
    return draft;
  }
};
var layeredBodyParser = new ScannerLayeredBodyParser();
var parseLayeredBody = layeredBodyParser.parse.bind(layeredBodyParser);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/block-editors/list-edit-planner.js
var blockStart = /^ {0,3}(?:#{1,6}(?:\s|$)|[-*+](?:\s|$)|\d+[.)](?:\s|$)|(?:`{3,}|~{3,})|<)/;
var IndentationListEditPlanner = class {
  /** For each existing item, the index of the edited item it becomes, or `undefined` when it is dropped. When the list is shorter, items match by text first, so an unchanged item keeps its line and continuation, and only reworded items match by position. */
  plan(existing, wanted) {
    const positional = existing.map((_item, position) => position < wanted.length ? position : void 0);
    if (wanted.length >= existing.length)
      return positional;
    const anchors = [];
    let from = 0;
    wanted.forEach((text2, target) => {
      const found = existing.findIndex((current, position) => position >= from && current === text2);
      if (found === -1)
        return;
      anchors.push([found, target]);
      from = found + 1;
    });
    const plan = existing.map(() => void 0);
    const bounds = [
      ...anchors,
      [existing.length, wanted.length]
    ];
    let previous = [-1, -1];
    for (const [found, target] of bounds) {
      const gapExisting = found - previous[0] - 1;
      const gapWanted = target - previous[1] - 1;
      if (gapWanted > gapExisting)
        return positional;
      for (let offset = 0; offset < gapWanted; offset += 1) {
        plan[previous[0] + 1 + offset] = previous[1] + 1 + offset;
      }
      if (found < existing.length)
        plan[found] = target;
      previous = [found, target];
    }
    return plan;
  }
  /** The index of the last line that belongs to the item at `start`: the lines indented deeper than the item's own marker, the lazy lines and everything inside a fence opened there, with the blank lines between them but none after the last. */
  continuationEnd(lines, start) {
    const fence = new MarkdownFence();
    const marker = this.indentOf(MarkdownLines.content(lines[start] ?? ""));
    let end = start;
    for (let index = start + 1; index < lines.length; index += 1) {
      const content = MarkdownLines.content(lines[index] ?? "");
      if (!fence.open) {
        if (content.trim() === "")
          continue;
        const indented = this.indentOf(content) > marker;
        if (!indented && (blockStart.test(content) || index > end + 1))
          break;
      }
      fence.consume(content);
      end = index;
    }
    return end;
  }
  indentOf(content) {
    let width = 0;
    for (const character of content) {
      if (character === " ")
        width += 1;
      else if (character === "	")
        width += 4 - width % 4;
      else
        break;
    }
    return width;
  }
};
var listEditPlanner = new IndentationListEditPlanner();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/block-editors/acceptance-criteria-block-editor.js
var ChecklistAcceptanceCriteriaBlockEditor = class {
  edit(markdown, items) {
    const lines = MarkdownLines.split(markdown);
    const ending = MarkdownLines.dominantEnding(markdown);
    const existing = markdownChecklist.criteria(markdown);
    const output = [...lines];
    const plan = listEditPlanner.plan(existing.map(({ text: text2 }) => text2), items.map(({ text: text2 }) => text2));
    existing.forEach((current, position) => {
      const target = plan[position];
      const wanted = target === void 0 ? void 0 : items[target];
      const line = lines[current.lineIndex] ?? "";
      if (wanted === void 0) {
        const next = existing[position + 1]?.lineIndex ?? lines.length;
        const last2 = Math.min(listEditPlanner.continuationEnd(lines, current.lineIndex), next - 1);
        for (let index = current.lineIndex; index <= last2; index += 1) {
          output[index] = void 0;
        }
      } else if (wanted.text !== current.text || wanted.done !== current.done) {
        output[current.lineIndex] = MarkdownLines.content(line).replace(checklistItemPattern, (_match, open, box, close, text2) => {
          const mark = wanted.done === current.done ? box : wanted.done ? "x" : " ";
          const reworded = wanted.text === current.text ? text2 : wanted.text;
          return `${open}${mark}${close}${reworded}${MarkdownLines.endingOf(line)}`;
        });
      }
    });
    const added = items.slice(existing.length);
    if (added.length === 0)
      return output.filter((line) => line !== void 0).join("");
    const last = existing.at(-1);
    const anchor = last === void 0 ? 0 : listEditPlanner.continuationEnd(lines, last.lineIndex);
    const anchorLine = output[anchor] ?? lines[anchor] ?? "";
    const lead = last === void 0 ? ending : "";
    const terminated = MarkdownLines.endingOf(anchorLine) === "" ? ending : "";
    const following = lines[anchor + 1];
    const trail = following !== void 0 && !MarkdownLines.isBlank(following) ? ending : "";
    output[anchor] = `${anchorLine}${terminated}${lead}${added.map(({ text: text2, done }) => `- [${done ? "x" : " "}] ${text2}${ending}`).join("")}${trail}`;
    return output.filter((line) => line !== void 0).join("");
  }
};
var acceptanceCriteriaBlockEditor = new ChecklistAcceptanceCriteriaBlockEditor();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/block-editors/metadata-block-editor.js
import { stringify as stringifyYaml } from "yaml";
var YamlFenceMetadataBlockEditor = class {
  scan = new LineScan();
  edit(markdown, metadata) {
    const current = markdownMetadata.metadata(markdown);
    if (!current.malformed && this.sorted(current.value) === this.sorted(metadata)) {
      return markdown;
    }
    const ending = MarkdownLines.dominantEnding(markdown);
    const yaml = MarkdownLines.withEnding(stringifyYaml(metadata), ending);
    const fence = yamlFenceScanner.find(markdown);
    if (fence !== void 0) {
      const indented = yaml.split(ending).map((line) => line === "" ? line : `${fence.indent}${line}`).join(ending);
      const character = markdown.charAt(fence.opening.at);
      const run2 = this.fenceRun(indented.split(ending), character, fence.opening.length);
      const opening = run2 === void 0 ? void 0 : character.repeat(run2);
      if (opening === void 0) {
        return `${markdown.slice(0, fence.start)}${indented}${markdown.slice(fence.end)}`;
      }
      return [
        markdown.slice(0, fence.opening.at),
        opening,
        markdown.slice(fence.opening.at + fence.opening.length, fence.start),
        indented,
        markdown.slice(fence.end, fence.closing.at),
        opening,
        markdown.slice(fence.closing.at + fence.closing.length)
      ].join("");
    }
    return this.withNewFence(markdown, yaml, ending);
  }
  /** Adds a yaml fence before the closing `</details>`, or at the end when there is none, and keeps every existing byte. */
  withNewFence(markdown, yaml, ending) {
    const closing = this.scan.lastClosingDetails(markdown);
    const at = closing === -1 ? markdown.length : closing;
    const before = markdown.slice(0, at);
    const unterminated = before !== "" && !before.endsWith("\n");
    const lastLine = MarkdownLines.split(before).at(-1);
    const needsBlank = lastLine !== void 0 && lastLine.trim() !== "";
    const lead = `${unterminated ? ending : ""}${needsBlank ? ending : ""}`;
    const run2 = this.fenceRun(yaml.split(ending), "`", 3) ?? 3;
    const delimiter = "`".repeat(run2);
    const fence = `${delimiter}yaml${ending}${yaml}${delimiter}${ending}`;
    return `${before}${lead}${fence}${markdown.slice(at)}`;
  }
  /** The delimiter length that keeps `lines` from closing a fence of `character` and at least `length`, or `undefined` when no line would close it and the delimiters can stay. */
  fenceRun(lines, character, length) {
    let longest = 0;
    for (const line of lines) {
      const run2 = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1];
      if (run2?.startsWith(character) && run2.length >= length) {
        longest = Math.max(longest, run2.length);
      }
    }
    return longest === 0 ? void 0 : longest + 1;
  }
  sorted(value) {
    return stringifyYaml(value, { sortMapEntries: true });
  }
};
var metadataBlockEditor = new YamlFenceMetadataBlockEditor();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/block-editors/technical-writeup-block-editor.js
var SubsectionTechnicalWriteupBlockEditor = class {
  blocks = new FenceAwareMarkdownBlocks({
    headingLevel: 3
  });
  edit(markdown, writeup) {
    const ending = MarkdownLines.dominantEnding(markdown);
    const segments = this.blocks.scan(markdown);
    const head = segments.find((segment) => segment.kind !== "heading");
    const existing = segments.filter((segment) => segment.kind === "heading");
    const pieces = [
      this.editedHead(head?.markdown ?? "", writeup.context, ending)
    ];
    writeup.subsections.forEach((wanted, position) => {
      const current = existing[position];
      const previous = pieces.join("");
      if (current === void 0) {
        pieces.push(this.padding(previous, ending), this.rendered(wanted, ending, `${ending}${ending}`));
      } else if (this.matches(current, wanted)) {
        pieces.push(current.markdown);
      } else {
        pieces.push(this.rendered(wanted, ending, MarkdownLines.trailingWhitespace(current.markdown), current));
      }
    });
    return pieces.join("");
  }
  matches(current, wanted) {
    return current.heading === wanted.heading && markdownSections.subsectionText(current.markdown) === wanted.markdown;
  }
  rendered(wanted, ending, trailing, current) {
    const headingLine = current !== void 0 && current.heading === wanted.heading ? MarkdownLines.content(MarkdownLines.split(current.markdown)[0] ?? "") : `### ${wanted.heading}`;
    const body = MarkdownLines.withEnding(wanted.markdown, ending);
    return `${headingLine}${ending}${body === "" ? "" : `${ending}${body}`}${trailing === "" ? ending : trailing}`;
  }
  padding(previous, ending) {
    if (previous === "" || /(\r?\n)[ \t]*(\r?\n)$/.test(previous))
      return "";
    return previous.endsWith("\n") ? ending : `${ending}${ending}`;
  }
  editedHead(head, context, ending) {
    const current = layeredBodyViews.writeup(head).context;
    const wanted = context === "" ? void 0 : context;
    if (current === wanted)
      return head;
    const lines = MarkdownLines.split(head);
    const index = layeredBodyViews.contextLineIndex(head);
    if (index !== void 0 && wanted === void 0) {
      return lines.filter((_line, position) => position !== index).join("");
    }
    if (index !== void 0) {
      lines[index] = `**Context:** ${wanted}${MarkdownLines.endingOf(lines[index] ?? "")}`;
      return lines.join("");
    }
    const first = lines[0] ?? "";
    const afterHeading = MarkdownLines.endingOf(first) === "" ? `${first}${ending}` : first;
    const hasBlank = MarkdownLines.isBlank(lines[1] ?? "x");
    const insertAt = hasBlank ? 2 : 1;
    return [
      afterHeading,
      ...lines.slice(1, insertAt),
      ...hasBlank ? [] : [ending],
      `**Context:** ${wanted}${ending}`,
      ending,
      ...lines.slice(insertAt)
    ].join("");
  }
};
var technicalWriteupBlockEditor = new SubsectionTechnicalWriteupBlockEditor();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/layered-body/layered-body-renderer.js
var ViewSyncingLayeredBodyRenderer = class {
  render(body) {
    return body.blocks.map((block, index) => this.renderBlock(body, block, index)).join("");
  }
  renderBlock(body, block, index) {
    const isFirstOfKind = body.blocks.findIndex((candidate) => candidate.kind === block.kind) === index;
    if (!isFirstOfKind)
      return block.markdown;
    if (block.kind === "acceptanceCriteria") {
      return acceptanceCriteriaBlockEditor.edit(block.markdown, body.acceptanceCriteriaItems);
    }
    if (block.kind === "technicalWriteup" && body.technicalWriteup !== void 0) {
      return technicalWriteupBlockEditor.edit(block.markdown, body.technicalWriteup);
    }
    if (block.kind === "metadata" && body.metadata !== void 0) {
      return metadataBlockEditor.edit(block.markdown, body.metadata);
    }
    return block.markdown;
  }
};
var layeredBodyRenderer = new ViewSyncingLayeredBodyRenderer();
var renderLayeredBody = layeredBodyRenderer.render.bind(layeredBodyRenderer);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/layered-body/layered-body-validator.js
import {} from "zod";
var derivedViews = /* @__PURE__ */ new Set([
  "sections",
  "acceptanceCriteriaItems",
  "technicalWriteup",
  "metadata"
]);
var renderedFields = /* @__PURE__ */ new Set([
  "blocks",
  "acceptanceCriteriaItems",
  "technicalWriteup",
  "metadata"
]);
var requiredSections = [
  ["problemStatement", "Problem Statement"],
  ["solution", "Solution"],
  ["acceptanceCriteria", "Acceptance Criteria"]
];
var ZodLayeredBodyValidator = class {
  validate(body) {
    const unsafe = this.renderUnsafeIssues(body);
    if (unsafe.length > 0) {
      return {
        ok: false,
        problems: unsafe.map((issue) => this.problemOf(issue))
      };
    }
    let rendered;
    try {
      rendered = parseLayeredBody(renderLayeredBody(body));
    } catch (error) {
      return {
        ok: false,
        problems: [
          {
            section: "blocks",
            message: `The body could not be rendered. ${error instanceof Error ? error.message : String(error)}`
          }
        ]
      };
    }
    const problems = [
      ...this.requiredSectionProblems(rendered),
      ...this.metadataProblems(rendered)
    ];
    const reported = new Set(problems.map(({ section: section3 }) => section3));
    const issues = [...this.inputIssues(body), ...this.viewIssues(rendered)];
    for (const issue of issues) {
      const problem = this.problemOf(issue);
      if (!reported.has(problem.section))
        problems.push(problem);
    }
    return { ok: problems.length === 0, problems };
  }
  problemOf(issue) {
    const isSection = issue.path[0] === "sections";
    const section3 = String(issue.path[isSection ? 1 : 0] ?? "body");
    const detail = issue.path.slice(isSection ? 2 : 1).join(".");
    return {
      section: section3,
      message: detail === "" ? issue.message : `${detail}: ${issue.message}`
    };
  }
  /** Schema issues in the fields the renderer reads, other than a list that is merely empty. A body with such an issue cannot be rendered, so it is reported as it stands. */
  renderUnsafeIssues(body) {
    const parsed = layeredBody.schema.safeParse(body);
    return parsed.success ? [] : parsed.error.issues.filter(({ code, path }) => path.length === 0 || renderedFields.has(String(path[0])) && !(code === "too_small" && path.length === 1));
  }
  /** Issues in the input as the caller wrote it, leaving out the views the renderer rewrites. */
  inputIssues(body) {
    const parsed = layeredBody.schema.safeParse(body);
    return parsed.success ? [] : parsed.error.issues.filter(({ path }) => !derivedViews.has(String(path[0])));
  }
  /** Issues in the views of the rendered-and-reparsed body, which is what the caller's edits become. */
  viewIssues(rendered) {
    const parsed = layeredBody.schema.safeParse(rendered);
    return parsed.success ? [] : parsed.error.issues.filter(({ path }) => derivedViews.has(String(path[0])));
  }
  requiredSectionProblems(body) {
    return requiredSections.flatMap(([section3, title]) => {
      const block = body.blocks.find((candidate) => candidate.kind === section3);
      if (block === void 0) {
        return [
          { section: section3, message: `The required section "${title}" is missing.` }
        ];
      }
      if (section3 === "acceptanceCriteria" && layeredBodyViews.criteria(block.markdown).length === 0) {
        return [
          {
            section: section3,
            message: "The Acceptance Criteria has no checklist items. Write each condition as a `- [ ]` item."
          }
        ];
      }
      if (layeredBodyViews.sectionText(section3, block.markdown) === "") {
        return [
          { section: section3, message: `The required section "${title}" is empty.` }
        ];
      }
      return [];
    });
  }
  metadataProblems(body) {
    const block = body.blocks.find((candidate) => candidate.kind === "metadata");
    if (block === void 0)
      return [];
    const reading = layeredBodyViews.metadata(block.markdown);
    return reading.malformed ? [
      {
        section: "metadata",
        message: `The LLM Context YAML is malformed. ${reading.reason}`
      }
    ] : [];
  }
};
var layeredBodyValidator = new ZodLayeredBodyValidator();
var validateLayeredBody = layeredBodyValidator.validate.bind(layeredBodyValidator);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/bug-report/bug-report-parser.js
var headingKinds2 = /* @__PURE__ */ new Map([
  ["symptom", "symptom"],
  ["environment", "environment"],
  ["steps to reproduce", "stepsToReproduce"],
  ["expected vs actual", "expectedVsActual"],
  ["root cause", "rootCause"],
  ["fixed when", "fixedWhen"],
  ["evidence", "evidence"]
]);
var singletonKinds2 = [
  "symptom",
  "environment",
  "stepsToReproduce",
  "expectedVsActual",
  "rootCause",
  "fixedWhen",
  "evidence",
  "reproductionNotes",
  "metadata"
];
var sectionKeys = [
  "symptom",
  "environment",
  "stepsToReproduce",
  "expectedVsActual",
  "rootCause",
  "fixedWhen",
  "evidence",
  "reproductionNotes"
];
var ScannerBugReportParser = class {
  blocks = new FenceAwareMarkdownBlocks({
    headingLevel: 2,
    detailsSummaries: [/reproduction notes/i, /llm context/i]
  });
  parse(markdown) {
    const seen = /* @__PURE__ */ new Set();
    const blocks = this.blocks.scan(markdown).map((segment) => {
      const kind = this.kindOf(segment, seen);
      seen.add(kind);
      const block = { kind, markdown: segment.markdown };
      if (segment.heading !== void 0)
        block.heading = segment.heading;
      return block;
    });
    return this.withViews(blocks);
  }
  kindOf(segment, seen) {
    const kind = this.candidateKind(segment);
    if (singletonKinds2.includes(kind) && seen.has(kind))
      return "extra";
    return kind;
  }
  candidateKind(segment) {
    if (segment.kind === "preamble")
      return "preamble";
    if (segment.kind === "tail")
      return "extra";
    const heading = (segment.heading ?? "").toLowerCase();
    if (segment.kind === "details") {
      return /llm context/.test(heading) ? "metadata" : "reproductionNotes";
    }
    return headingKinds2.get(heading) ?? "extra";
  }
  withViews(blocks) {
    const sections = {};
    for (const key of sectionKeys) {
      const block = blocks.find((candidate) => candidate.kind === key);
      const text2 = block === void 0 ? "" : this.sectionText(key, block.markdown);
      if (text2 !== "")
        sections[key] = text2;
    }
    const fixedWhen = blocks.find((block) => block.kind === "fixedWhen");
    const metadataBlock = blocks.find((block) => block.kind === "metadata");
    const metadata = metadataBlock === void 0 ? void 0 : markdownMetadata.metadata(metadataBlock.markdown);
    const draft = {
      format: "bug-report",
      blocks,
      sections,
      fixedWhenItems: (fixedWhen === void 0 ? [] : markdownChecklist.criteria(fixedWhen.markdown)).map(({ text: text2, done }) => ({ text: text2, done }))
    };
    if (metadata?.malformed === false)
      draft.metadata = metadata.value;
    return draft;
  }
  sectionText(key, markdown) {
    return key === "reproductionNotes" ? markdownDetails.detailsText(markdown) : markdownSections.subsectionText(markdown);
  }
};
var bugReportParser = new ScannerBugReportParser();
var parseBugReport = bugReportParser.parse.bind(bugReportParser);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/bug-report/bug-report-renderer.js
var ViewSyncingBugReportRenderer = class {
  render(body) {
    return body.blocks.map((block, index) => this.renderBlock(body, block, index)).join("");
  }
  renderBlock(body, block, index) {
    const isFirstOfKind = body.blocks.findIndex((candidate) => candidate.kind === block.kind) === index;
    if (!isFirstOfKind)
      return block.markdown;
    if (block.kind === "fixedWhen") {
      return acceptanceCriteriaBlockEditor.edit(block.markdown, body.fixedWhenItems);
    }
    if (block.kind === "metadata" && body.metadata !== void 0) {
      return metadataBlockEditor.edit(block.markdown, body.metadata);
    }
    return block.markdown;
  }
};
var bugReportRenderer = new ViewSyncingBugReportRenderer();
var renderBugReport = bugReportRenderer.render.bind(bugReportRenderer);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/bug-report/bug-report-validator.js
import {} from "zod";
var derivedViews2 = /* @__PURE__ */ new Set(["sections", "fixedWhenItems", "metadata"]);
var renderedFields2 = /* @__PURE__ */ new Set(["blocks", "fixedWhenItems", "metadata"]);
var requiredSections2 = [
  ["symptom", "Symptom"],
  ["stepsToReproduce", "Steps To Reproduce"],
  ["expectedVsActual", "Expected vs Actual"],
  ["fixedWhen", "Fixed When"]
];
var ZodBugReportValidator = class {
  validate(body) {
    const parsed = bugReport.schema.safeParse(body);
    const bodyIssues = parsed.success ? [] : parsed.error.issues;
    const unsafe = this.renderUnsafeIssues(bodyIssues);
    if (unsafe.length > 0) {
      return {
        ok: false,
        problems: unsafe.map((issue) => this.problemOf(issue))
      };
    }
    let rendered;
    try {
      rendered = parseBugReport(renderBugReport(body));
    } catch (error) {
      return {
        ok: false,
        problems: [
          {
            section: "blocks",
            message: `The body could not be rendered. ${error instanceof Error ? error.message : String(error)}`
          }
        ]
      };
    }
    const problems = [
      ...this.requiredSectionProblems(rendered),
      ...this.metadataProblems(rendered)
    ];
    const reported = new Set(problems.map(({ section: section3 }) => section3));
    const issues = [
      ...this.inputIssues(bodyIssues),
      ...this.viewIssues(rendered)
    ];
    for (const issue of issues) {
      const problem = this.problemOf(issue);
      if (!reported.has(problem.section))
        problems.push(problem);
    }
    return { ok: problems.length === 0, problems };
  }
  problemOf(issue) {
    const isSection = issue.path[0] === "sections";
    const section3 = String(issue.path[isSection ? 1 : 0] ?? "body");
    const detail = issue.path.slice(isSection ? 2 : 1).join(".");
    return {
      section: section3,
      message: detail === "" ? issue.message : `${detail}: ${issue.message}`
    };
  }
  /** Schema issues in the fields the renderer reads, other than a list that is merely empty. A body with such an issue cannot be rendered, so it is reported as it stands. */
  renderUnsafeIssues(bodyIssues) {
    return bodyIssues.filter(({ code, path }) => path.length === 0 || renderedFields2.has(String(path[0])) && !(code === "too_small" && path.length === 1));
  }
  /** Issues in the input as the caller wrote it, leaving out the views the renderer rewrites. */
  inputIssues(bodyIssues) {
    return bodyIssues.filter(({ path }) => !derivedViews2.has(String(path[0])));
  }
  /** Issues in the views of the rendered-and-reparsed body, which is what the caller's edits become. */
  viewIssues(rendered) {
    const parsed = bugReport.schema.safeParse(rendered);
    return parsed.success ? [] : parsed.error.issues.filter(({ path }) => derivedViews2.has(String(path[0])));
  }
  requiredSectionProblems(body) {
    return requiredSections2.flatMap(([section3, title]) => {
      const block = body.blocks.find((candidate) => candidate.kind === section3);
      if (block === void 0) {
        return [
          { section: section3, message: `The required section "${title}" is missing.` }
        ];
      }
      if (section3 === "fixedWhen" && markdownChecklist.criteria(block.markdown).length === 0) {
        return [
          {
            section: section3,
            message: "The Fixed When has no checklist items. Write each condition as a `- [ ]` item."
          }
        ];
      }
      if (markdownSections.subsectionText(block.markdown) === "") {
        return [
          { section: section3, message: `The required section "${title}" is empty.` }
        ];
      }
      return [];
    });
  }
  metadataProblems(body) {
    const block = body.blocks.find((candidate) => candidate.kind === "metadata");
    if (block === void 0)
      return [];
    const reading = markdownMetadata.metadata(block.markdown);
    return reading.malformed ? [
      {
        section: "metadata",
        message: `The LLM Context YAML is malformed. ${reading.reason}`
      }
    ] : [];
  }
};
var bugReportValidator = new ZodBugReportValidator();
var validateBugReport = bugReportValidator.validate.bind(bugReportValidator);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/pull-request-body/pull-request-body-section-codec.js
var urlPattern = /^https?:\/\/\S+$/i;
var LineRulePullRequestBodySectionCodec = class {
  scanner = new LineScan();
  /** The top-level bullets under What Was Changed, without their marker. */
  changes(markdown) {
    return this.changeItems(markdown).map(({ text: text2 }) => text2);
  }
  /** The bullets that are not nested under another bullet, outside code fences. A bullet indented two or more spaces past the last top-level bullet's marker is nested under it. */
  changeItems(markdown) {
    const fence = new MarkdownFence();
    const lines = MarkdownLines.split(markdown);
    const found = [];
    let topIndent;
    lines.forEach((line, lineIndex) => {
      const content = MarkdownLines.content(line);
      if (lineIndex === 0 || fence.consume(content))
        return;
      const bullet = this.bullet(content);
      if (bullet === void 0)
        return;
      if (topIndent !== void 0 && bullet.indent >= topIndent + 2)
        return;
      topIndent = bullet.indent;
      found.push({ lineIndex, prefix: bullet.prefix, text: bullet.text });
    });
    return found.map((item, position) => {
      const next = found[position + 1]?.lineIndex ?? lines.length;
      const endIndex = Math.min(listEditPlanner.continuationEnd(lines, item.lineIndex), next - 1);
      const continuation = lines.slice(item.lineIndex + 1, endIndex + 1).map((line) => MarkdownLines.content(line));
      return {
        ...item,
        endIndex,
        source: [item.text, ...continuation].join("\n")
      };
    });
  }
  why(markdown) {
    return markdownSections.subsectionText(markdown);
  }
  /** The text inside the details wrapper when the section opens with one, otherwise the section text. */
  otsMaterials(markdown) {
    const body = MarkdownLines.split(markdown).slice(1).join("");
    return body.trimStart().toLowerCase().startsWith("<details") ? markdownDetails.matchedDetailsText(body) : body.trim();
  }
  /** The first line of the section, read as `[id](url)`, a bare url or a bare id. */
  ticket(markdown) {
    const index = this.ticketLineIndex(markdown);
    if (index === void 0)
      return void 0;
    const line = MarkdownLines.content(MarkdownLines.split(markdown)[index] ?? "").trim();
    const text2 = this.bullet(line)?.text ?? line;
    const link = this.link(text2);
    if (link !== void 0)
      return link;
    if (urlPattern.test(text2))
      return { url: text2 };
    return text2 === "" ? void 0 : { id: text2 };
  }
  /** The index of the first line after the heading that is not blank. */
  ticketLineIndex(markdown) {
    const index = MarkdownLines.split(markdown).findIndex((line, position) => position > 0 && !MarkdownLines.isBlank(line));
    return index === -1 ? void 0 : index;
  }
  changesSection(changes) {
    return `## What Was Changed

${changes.map((change) => `- ${change}`).join("\n")}`;
  }
  whySection(why) {
    return `## Why Was It Changed

${why}`;
  }
  otsMaterialsSection(otsMaterials) {
    return `## OTS Materials

<details><summary>Click to expand</summary>

${otsMaterials}

</details>`;
  }
  /** A markdown link when a URL is present, the bare id when only an id is, the bare URL when only a URL is, and nothing when neither is. */
  ticketSection(ticket) {
    const text2 = this.ticketText(ticket);
    return text2 === void 0 ? void 0 : `## Ticket Link

- ${text2}`;
  }
  ticketText(ticket) {
    const { id, url } = ticket;
    if (id !== void 0 && url !== void 0)
      return `[${id}](${url})`;
    return id ?? url;
  }
  /** `[id](url)` where the url has no whitespace and balanced parentheses and the link ends the text. One pass over the text. */
  link(text2) {
    if (this.scanner.at(text2, 0) !== "[")
      return void 0;
    const close = text2.indexOf("]");
    if (close === -1 || this.scanner.at(text2, close + 1) !== "(") {
      return void 0;
    }
    let depth = 1;
    for (let index = close + 2; index < text2.length; index += 1) {
      const char = this.scanner.at(text2, index);
      if (/\s/.test(char))
        return void 0;
      if (char === "(")
        depth += 1;
      if (char === ")") {
        depth -= 1;
        if (depth === 0) {
          return index === text2.length - 1 ? { id: text2.slice(1, close), url: text2.slice(close + 2, index) } : void 0;
        }
      }
    }
    return void 0;
  }
  /** A `-`, `*` or `+` bullet indented by up to three spaces: its indent, the text before its words and its words. Undefined when the line is not one. */
  bullet(content) {
    const indent = this.scanner.spaces(content, 3);
    if (!"-*+".includes(this.scanner.at(content, indent) || "\0")) {
      return void 0;
    }
    const rest = content.slice(indent + 1);
    if (rest !== "" && !/^\s/.test(rest))
      return void 0;
    const text2 = rest.trim();
    const gap = text2 === "" ? " " : rest.slice(0, rest.indexOf(text2));
    return { indent, prefix: `${content.slice(0, indent + 1)}${gap}`, text: text2 };
  }
};
var pullRequestBodySectionCodec = new LineRulePullRequestBodySectionCodec();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/pull-request-body/pull-request-body-parser.js
var headingKinds3 = /* @__PURE__ */ new Map([
  ["what was changed", "whatWasChanged"],
  ["why was it changed", "whyWasItChanged"],
  ["ots materials", "otsMaterials"],
  ["ticket link", "ticketLink"]
]);
var singletonKinds3 = [
  "whatWasChanged",
  "whyWasItChanged",
  "otsMaterials",
  "ticketLink"
];
var ScannerPullRequestBodyParser = class {
  sections = pullRequestBodySectionCodec;
  blocks = new FenceAwareMarkdownBlocks({
    headingLevel: 2
  });
  parse(markdown) {
    const seen = /* @__PURE__ */ new Set();
    const blocks = this.blocks.scan(markdown).map((segment) => {
      const kind = this.kindOf(segment, seen);
      seen.add(kind);
      const block = { kind, markdown: segment.markdown };
      if (segment.heading !== void 0)
        block.heading = segment.heading;
      return block;
    });
    return this.withFields(blocks);
  }
  kindOf(segment, seen) {
    const kind = this.candidateKind(segment);
    if (singletonKinds3.includes(kind) && seen.has(kind))
      return "extra";
    return kind;
  }
  candidateKind(segment) {
    if (segment.kind === "preamble")
      return "preamble";
    if (segment.kind !== "heading")
      return "extra";
    return headingKinds3.get((segment.heading ?? "").toLowerCase()) ?? "extra";
  }
  withFields(blocks) {
    const find = (kind) => blocks.find((candidate) => candidate.kind === kind);
    const what = find("whatWasChanged");
    const why = find("whyWasItChanged");
    const ots = find("otsMaterials");
    const ticket = find("ticketLink");
    const draft = {
      format: "pull-request-body",
      blocks,
      whatWasChanged: what === void 0 ? [] : this.sections.changes(what.markdown)
    };
    const whyText = why === void 0 ? "" : this.sections.why(why.markdown);
    const otsText = ots === void 0 ? "" : this.sections.otsMaterials(ots.markdown);
    const ticketReading = ticket === void 0 ? void 0 : this.sections.ticket(ticket.markdown);
    if (whyText !== "")
      draft.whyWasItChanged = whyText;
    if (otsText !== "")
      draft.otsMaterials = otsText;
    if (ticketReading !== void 0)
      draft.ticket = ticketReading;
    return draft;
  }
};
var pullRequestBodyParser = new ScannerPullRequestBodyParser();
var parsePullRequestBody = pullRequestBodyParser.parse.bind(pullRequestBodyParser);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/pull-request-body/pull-request-body-block-editor.js
var LinePullRequestBodyBlockEditor = class {
  codec = pullRequestBodySectionCodec;
  editChanges(markdown, changes) {
    const lines = MarkdownLines.split(markdown);
    const ending = MarkdownLines.dominantEnding(markdown);
    const existing = this.codec.changeItems(markdown);
    const wanted = changes.map((change) => change.trim());
    const sources = /* @__PURE__ */ new Map();
    for (const { source, text: text2 } of [...existing].reverse()) {
      sources.set(source, text2);
    }
    const plan = listEditPlanner.plan(existing.map(({ text: text2 }) => text2), wanted.map((text2) => sources.get(text2) ?? text2));
    const output = [...lines];
    existing.forEach((item, position) => {
      const target = plan[position];
      const text2 = target === void 0 ? void 0 : wanted[target];
      const line = lines[item.lineIndex] ?? "";
      if (text2 === void 0) {
        for (let index = item.lineIndex; index <= item.endIndex; index += 1) {
          output[index] = void 0;
        }
      } else if (text2 !== item.text && text2 !== item.source) {
        const multiline = text2.includes("\n");
        const closing = MarkdownLines.endingOf(multiline ? lines[item.endIndex] ?? line : line);
        output[item.lineIndex] = `${item.prefix}${MarkdownLines.withEnding(text2, ending)}${closing}`;
        if (multiline) {
          for (let index = item.lineIndex + 1; index <= item.endIndex; index += 1) {
            output[index] = void 0;
          }
        }
      }
    });
    const added = wanted.slice(existing.length);
    if (added.length === 0)
      return this.joined(output);
    const last = existing.at(-1);
    let anchor = last === void 0 ? 0 : last.endIndex;
    while (anchor > 0 && output[anchor] === void 0)
      anchor -= 1;
    const anchorLine = output[anchor] ?? "";
    const terminated = MarkdownLines.endingOf(anchorLine) === "" ? ending : "";
    const lead = last === void 0 ? ending : "";
    const prefix = last?.prefix ?? "- ";
    const following = lines[(last?.endIndex ?? anchor) + 1];
    const trail = following !== void 0 && !MarkdownLines.isBlank(following) ? ending : "";
    output[anchor] = `${anchorLine}${terminated}${lead}${added.map((text2) => `${prefix}${text2}${ending}`).join("")}${trail}`;
    return this.joined(output);
  }
  editWhy(markdown, why) {
    return this.replaceSection(markdown, why);
  }
  editOtsMaterials(markdown, otsMaterials) {
    const headingLength = (MarkdownLines.split(markdown)[0] ?? "").length;
    const body = markdown.slice(headingLength);
    if (!body.trimStart().toLowerCase().startsWith("<details")) {
      return this.replaceSection(markdown, otsMaterials);
    }
    const ending = MarkdownLines.dominantEnding(markdown);
    const { start, end } = markdownDetails.matchedDetailsRange(body);
    const inner = body.slice(start, end);
    const text2 = MarkdownLines.withEnding(otsMaterials.trim(), ending);
    const replacement = inner.trim() === "" ? `${ending}${ending}${text2}${ending}${ending}` : `${inner.slice(0, inner.length - inner.trimStart().length)}${text2}${inner.slice(inner.trimEnd().length)}`;
    return `${markdown.slice(0, headingLength)}${body.slice(0, start)}${replacement}${body.slice(end)}`;
  }
  editTicket(markdown, ticket) {
    const text2 = this.codec.ticketText(ticket);
    if (text2 === void 0)
      return markdown;
    const index = this.codec.ticketLineIndex(markdown);
    if (index === void 0)
      return this.replaceSection(markdown, `- ${text2}`);
    const lines = MarkdownLines.split(markdown);
    const line = lines[index] ?? "";
    const content = MarkdownLines.content(line);
    const bullet = /^( {0,3}[-*+])(?=\s|$)(\s*)/.exec(content);
    const prefix = bullet === null ? /^\s*/.exec(content)?.[0] ?? "" : `${bullet[1] ?? ""}${bullet[2] === "" ? " " : bullet[2] ?? ""}`;
    lines[index] = `${prefix}${text2}${MarkdownLines.endingOf(line)}`;
    return lines.join("");
  }
  /** The block with everything after its heading line replaced by the text. */
  replaceSection(markdown, text2) {
    const ending = MarkdownLines.dominantEnding(markdown);
    const heading = MarkdownLines.content(MarkdownLines.split(markdown)[0] ?? "");
    const content = MarkdownLines.withEnding(text2.trim(), ending);
    return `${heading}${ending}${ending}${content}${MarkdownLines.trailingWhitespace(markdown)}`;
  }
  joined(lines) {
    return lines.filter((line) => line !== void 0).join("");
  }
};
var pullRequestBodyBlockEditor = new LinePullRequestBodyBlockEditor();

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/pull-request-body/pull-request-body-renderer.js
var FieldSyncingPullRequestBodyRenderer = class {
  codec = pullRequestBodySectionCodec;
  editor = pullRequestBodyBlockEditor;
  render(body) {
    return body.blocks.map((block, index) => this.renderBlock(body, block, index)).join("");
  }
  renderBlock(body, block, index) {
    const isFirstOfKind = body.blocks.findIndex((candidate) => candidate.kind === block.kind) === index;
    return isFirstOfKind ? this.edited(body, block) : block.markdown;
  }
  /** The block's markdown with the field written back when it differs from what the block says. */
  edited(body, block) {
    const { markdown } = block;
    if (block.kind === "whatWasChanged") {
      return this.sameList(body.whatWasChanged, this.codec.changeItems(markdown)) ? markdown : this.editor.editChanges(markdown, body.whatWasChanged);
    }
    const { whyWasItChanged, otsMaterials, ticket } = body;
    if (block.kind === "whyWasItChanged" && whyWasItChanged !== void 0 && whyWasItChanged.trim() !== this.codec.why(markdown)) {
      return this.editor.editWhy(markdown, whyWasItChanged);
    }
    if (block.kind === "otsMaterials" && otsMaterials !== void 0 && otsMaterials.trim() !== this.codec.otsMaterials(markdown)) {
      return this.editor.editOtsMaterials(markdown, otsMaterials);
    }
    if (block.kind === "ticketLink" && ticket !== void 0) {
      const current = this.codec.ticket(markdown);
      return ticket.id?.trim() === current?.id && ticket.url === current?.url ? markdown : this.editor.editTicket(markdown, ticket);
    }
    return markdown;
  }
  /** A field is unedited when it is its item's words or its item's full source text, so a multi-line field built into a bullet and its continuation lines is not rewritten. */
  sameList(left, right) {
    return left.length === right.length && left.every((field, index) => {
      const text2 = field.trim();
      return text2 === right[index]?.text || text2 === right[index]?.source;
    });
  }
};
var pullRequestBodyRenderer = new FieldSyncingPullRequestBodyRenderer();
var renderPullRequestBody = pullRequestBodyRenderer.render.bind(pullRequestBodyRenderer);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/pull-request-body/pull-request-body-validator.js
import {} from "zod";
var fields = /* @__PURE__ */ new Set([
  "whatWasChanged",
  "whyWasItChanged",
  "otsMaterials",
  "ticket"
]);
var sizeCodes = /* @__PURE__ */ new Set(["too_small", "too_big", "invalid_format"]);
var ZodPullRequestBodyValidator = class {
  sections = pullRequestBodySectionCodec;
  validate(body) {
    const parsed = pullRequestBody.schema.safeParse(body);
    const inputIssues = parsed.success ? [] : parsed.error.issues;
    const unsafe = this.renderUnsafeIssues(inputIssues, body);
    if (unsafe.length > 0) {
      return {
        ok: false,
        problems: unsafe.map((issue) => this.problemOf(issue))
      };
    }
    let rendered;
    try {
      rendered = parsePullRequestBody(renderPullRequestBody(body));
    } catch (error) {
      return {
        ok: false,
        problems: [
          {
            section: "blocks",
            message: `The body could not be rendered. ${error instanceof Error ? error.message : String(error)}`
          }
        ]
      };
    }
    const problems = this.sectionProblems(rendered);
    const reported = new Set(problems.map(({ section: section3 }) => section3));
    for (const issue of this.issues(inputIssues, rendered)) {
      const problem = this.problemOf(issue);
      if (!reported.has(problem.section))
        problems.push(problem);
    }
    return { ok: problems.length === 0, problems };
  }
  problemOf(issue) {
    const section3 = String(issue.path[0] ?? "body");
    const detail = issue.path.slice(1).join(".");
    return {
      section: section3,
      message: detail === "" ? issue.message : `${detail}: ${issue.message}`
    };
  }
  /** Schema issues that stop the body from rendering at all: a wrong type, a missing format or blocks. A missing reason is exempt, since it renders and is reported as a missing section; a reason of the wrong type is not. */
  renderUnsafeIssues(inputIssues, body) {
    return inputIssues.filter(({ code, path }) => path.length === 0 || (String(path[0]) === "blocks" || fields.has(String(path[0]))) && !sizeCodes.has(code) && !(path.length === 1 && String(path[0]) === "whyWasItChanged" && body.whyWasItChanged === void 0));
  }
  /** Issues in the blocks as the caller wrote them, and in the fields of the rendered-and-reparsed body, which are what the caller's edits become. */
  issues(inputIssues, rendered) {
    const output = pullRequestBody.schema.safeParse(rendered);
    const outputIssues = output.success ? [] : output.error.issues;
    return [
      ...inputIssues.filter(({ path }) => !fields.has(String(path[0]))),
      ...outputIssues.filter(({ path }) => fields.has(String(path[0])))
    ];
  }
  sectionProblems(body) {
    const block = (kind) => body.blocks.find((candidate) => candidate.kind === kind);
    const problems = [];
    const what = block("whatWasChanged");
    const why = block("whyWasItChanged");
    const ots = block("otsMaterials");
    const ticket = block("ticketLink");
    if (what === void 0) {
      problems.push({
        section: "whatWasChanged",
        message: 'The required section "What Was Changed" is missing.'
      });
    } else {
      problems.push(...this.changeProblems(this.sections.changes(what.markdown)));
    }
    if (why === void 0) {
      problems.push({
        section: "whyWasItChanged",
        message: 'The required section "Why Was It Changed" is missing.'
      });
    } else if (this.sections.why(why.markdown) === "") {
      problems.push({
        section: "whyWasItChanged",
        message: 'The required section "Why Was It Changed" is empty.'
      });
    }
    if (ots !== void 0 && this.sections.otsMaterials(ots.markdown) === "") {
      problems.push({
        section: "otsMaterials",
        message: "The OTS Materials section is empty. Fill it in or leave the section out."
      });
    }
    if (ticket !== void 0 && this.sections.ticket(ticket.markdown) === void 0) {
      problems.push({
        section: "ticket",
        message: "The Ticket Link section has no ticket. Add a `- [ID](url)` bullet or leave the section out."
      });
    }
    return problems;
  }
  changeProblems(changes) {
    const problems = [];
    const section3 = "whatWasChanged";
    if (changes.length === 0) {
      problems.push({
        section: section3,
        message: "The What Was Changed section has no bullets. Write each change as a `- ` bullet."
      });
    }
    if (changes.length > maxChangeLines) {
      problems.push({
        section: section3,
        message: `The What Was Changed section has ${changes.length} bullets; at most ${maxChangeLines} are allowed.`
      });
    }
    changes.forEach((change, index) => {
      if (change === "") {
        problems.push({
          section: section3,
          message: `Bullet ${index + 1} of What Was Changed is empty.`
        });
      } else if (change.length > maxChangeLineLength) {
        problems.push({
          section: section3,
          message: `Bullet ${index + 1} of What Was Changed has ${change.length} characters; at most ${maxChangeLineLength} are allowed.`
        });
      }
    });
    return problems;
  }
};
var pullRequestBodyValidator = new ZodPullRequestBodyValidator();
var validatePullRequestBody = pullRequestBodyValidator.validate.bind(pullRequestBodyValidator);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/pull-request-body/pull-request-body-builder.js
import {} from "zod";

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/pull-request-body/pull-request-body-fields.js
import { z as z37 } from "zod";
var pullRequestBodyFieldsSchema = pullRequestBody.schema.pick({ whatWasChanged: true, whyWasItChanged: true, otsMaterials: true }).extend({
  ticketId: z37.string().min(1).optional(),
  ticketUrl: z37.url().optional()
});

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/pull-request-body/pull-request-body-builder.js
var SectionPullRequestBodyBuilder = class {
  sections = pullRequestBodySectionCodec;
  build(fields2) {
    const parsed = pullRequestBodyFieldsSchema.parse(fields2);
    const ticket = this.ticketSection(parsed);
    const rendered = [
      {
        kind: "whatWasChanged",
        heading: "What Was Changed",
        text: this.sections.changesSection(parsed.whatWasChanged)
      },
      {
        kind: "whyWasItChanged",
        heading: "Why Was It Changed",
        text: this.sections.whySection(parsed.whyWasItChanged)
      }
    ];
    if (parsed.otsMaterials !== void 0) {
      rendered.push({
        kind: "otsMaterials",
        heading: "OTS Materials",
        text: this.sections.otsMaterialsSection(parsed.otsMaterials)
      });
    }
    if (ticket !== void 0) {
      rendered.push({
        kind: "ticketLink",
        heading: "Ticket Link",
        text: ticket
      });
    }
    const body = {
      format: "pull-request-body",
      blocks: rendered.map(({ kind, heading, text: text2 }, index) => {
        const closing = index === rendered.length - 1 ? "" : "\n\n";
        return { kind, heading, markdown: `${text2}${closing}` };
      }),
      whatWasChanged: parsed.whatWasChanged,
      whyWasItChanged: parsed.whyWasItChanged
    };
    if (parsed.otsMaterials !== void 0) {
      body.otsMaterials = parsed.otsMaterials;
    }
    if (ticket !== void 0)
      body.ticket = this.ticketOf(parsed);
    return body;
  }
  ticketSection(fields2) {
    return this.sections.ticketSection(this.ticketOf(fields2));
  }
  ticketOf(fields2) {
    const ticket = {};
    if (fields2.ticketId !== void 0)
      ticket.id = fields2.ticketId;
    if (fields2.ticketUrl !== void 0)
      ticket.url = fields2.ticketUrl;
    return ticket;
  }
};
var pullRequestBodyBuilder = new SectionPullRequestBodyBuilder();
var buildPullRequestBody = pullRequestBodyBuilder.build.bind(pullRequestBodyBuilder);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/any-body/parsed-body.js
import { z as z38 } from "zod";
var bodyFormatNameSchema = z38.enum([
  "layered-body",
  "bug-report",
  "pull-request-body"
]);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/any-body/body-parser.js
var HeadingSniffingBodyParser = class {
  blocks = new FenceAwareMarkdownBlocks({
    headingLevel: 2
  });
  parse(markdown, hint) {
    switch (this.formatOf(markdown, hint)) {
      case "bug-report":
        return parseBugReport(markdown);
      case "pull-request-body":
        return parsePullRequestBody(markdown);
      case "layered-body":
        return parseLayeredBody(markdown);
    }
  }
  /** The hint when it names a format, else the format the first level-2 heading outside code fences and `<details>` blocks leads with: `## Symptom` for a bug report, `## What Was Changed` for a pull request body. */
  formatOf(markdown, hint) {
    const hinted = bodyFormatNameSchema.safeParse(hint);
    if (hinted.success)
      return hinted.data;
    const first = this.blocks.scan(markdown).find((segment) => segment.kind === "heading");
    const heading = (first?.heading ?? "").toLowerCase();
    if (heading === "symptom")
      return "bug-report";
    if (heading === "what was changed")
      return "pull-request-body";
    return "layered-body";
  }
};
var bodyParser = new HeadingSniffingBodyParser();
var parseBody = bodyParser.parse.bind(bodyParser);

// node_modules/@good-ground-collective/agentic-communication-standards/dist/bodies/any-body/body-renderer.js
var FormatDispatchingBodyRenderer = class {
  render(body) {
    switch (body.format) {
      case "bug-report":
        return renderBugReport(body);
      case "pull-request-body":
        return renderPullRequestBody(body);
      case "layered-body":
        return renderLayeredBody(body);
    }
  }
};
var bodyRenderer = new FormatDispatchingBodyRenderer();
var renderBody = bodyRenderer.render.bind(bodyRenderer);

// src/tasks/body-sections/body-sections.ts
var stringSectionKeys = [
  "problemStatement",
  "solution",
  "acceptanceCriteria",
  "technicalWriteup",
  "guidedWalkthrough",
  "symptom",
  "environment",
  "stepsToReproduce",
  "expectedVsActual",
  "rootCause",
  "fixedWhen",
  "evidence",
  "reproductionNotes"
];
var BlobSectionSource = class {
  /** Both details blocks are read in either format, as this reader always has: a Bug-typed ticket written as a layered body keeps its Guided Walkthrough. */
  read(input) {
    const body = input.body.replaceAll("\r\n", "\n");
    const format = input.format ?? this.sniff(body);
    const layered = parseLayeredBody(body);
    const bug = parseBugReport(body);
    return format === "bug-report" ? this.withSections(
      { format, acceptanceCriteriaItems: [], fixedWhenItems: bug.fixedWhenItems },
      { ...bug.sections, guidedWalkthrough: layered.sections.guidedWalkthrough }
    ) : this.withSections(
      { format, acceptanceCriteriaItems: layered.acceptanceCriteriaItems, fixedWhenItems: [] },
      { ...layered.sections, reproductionNotes: bug.sections.reproductionNotes }
    );
  }
  /** A bug report leads with `## Symptom`; every other body, including one with no heading at all, is a layered body. */
  sniff(body) {
    return bodyParser.formatOf(body) === "bug-report" ? "bug-report" : "layered-body";
  }
  /** Copies the non-empty prose sections the parser found onto the result; a section the format does not carry stays absent. */
  withSections(sections, found) {
    for (const key of stringSectionKeys) {
      const value = found[key];
      if (value !== void 0 && value.length > 0) sections[key] = value;
    }
    return sections;
  }
};
var blobSectionSource = new BlobSectionSource();
var sectionFields = {
  "problem-statement": "problemStatement",
  solution: "solution",
  "acceptance-criteria": "acceptanceCriteria",
  "technical-writeup": "technicalWriteup",
  "guided-walkthrough": "guidedWalkthrough",
  symptom: "symptom",
  environment: "environment",
  "steps-to-reproduce": "stepsToReproduce",
  "expected-vs-actual": "expectedVsActual",
  "root-cause": "rootCause",
  "fixed-when": "fixedWhen",
  evidence: "evidence",
  "reproduction-notes": "reproductionNotes"
};
var BodySectionSelector = class {
  select(id, sections, slug) {
    const field = sectionFields[slug];
    if (field === void 0) {
      throw new Error(`unknown section "${slug}" \u2014 expected one of: ${Object.keys(sectionFields).join(", ")}`);
    }
    return {
      id,
      section: slug,
      format: sections.format,
      markdown: sections[field] ?? null,
      ...field === "acceptanceCriteria" ? { items: sections.acceptanceCriteriaItems } : {},
      ...field === "fixedWhen" ? { items: sections.fixedWhenItems } : {}
    };
  }
};
var sectionSelector = new BodySectionSelector();

// src/tasks/body-sections/body-format-detector.ts
var placeholderIssueTypes = ["unknown", "issue"];
var PrecedenceBodyFormatDetector = class {
  detect(input) {
    const { body, metadata, issueType } = input;
    if (metadata.kind === "bug") return "bug-report";
    if (metadata.kind === "story") return "layered-body";
    const explicitType = this.explicitIssueType(issueType);
    if (explicitType === "bug") return "bug-report";
    if (explicitType !== void 0) return "layered-body";
    return blobSectionSource.read({ body }).format;
  }
  /** The lower-cased issue type, or `undefined` when absent or a tracker placeholder. */
  explicitIssueType(issueType) {
    if (issueType === void 0) return void 0;
    const lowered = issueType.toLowerCase();
    return placeholderIssueTypes.includes(lowered) ? void 0 : lowered;
  }
};
var bodyFormatDetector = new PrecedenceBodyFormatDetector();

// src/tasks/body-validation/body-validation.ts
var StandardsBodyValidationGuard = class {
  validate(body, format) {
    const normalized = body.replaceAll("\r\n", "\n");
    const { ok, problems } = format === "bug-report" ? validateBugReport(parseBugReport(normalized)) : validateLayeredBody(parseLayeredBody(normalized));
    return { format, ok, problems: problems.map(({ section: section3, message }) => ({ section: section3, message })) };
  }
  assertValid(body, opts) {
    if (opts.skipBodyValidation === true) return;
    const result = this.validate(body, opts.format);
    if (result.ok) return;
    const listed = result.problems.map((problem) => `  ${problem.section}: ${problem.message}`).join("\n");
    throw new Error(
      `body does not follow the ${result.format} format:
${listed}
Fix each section listed above, then retry. Run \`flight-rules doc ${result.format}-format\` for the format.`
    );
  }
};
var bodyValidationGuard = new StandardsBodyValidationGuard();

// src/operations/tracker-entity-errors.ts
var TicketKindConflictError = class extends Error {
  name = "TicketKindConflictError";
};

// src/tasks/body-metadata/body-metadata.ts
import { parse as parseYaml4, stringify as stringifyYaml2 } from "yaml";

// src/tasks/task-tracker/task-tracker.ts
import { z as z39 } from "zod";
var TrackerUserSchema = z39.object({
  accountId: z39.string(),
  displayName: z39.string()
});
var EntityMetadataSchema = z39.object({
  tddId: z39.number().optional(),
  epicId: z39.number().optional(),
  notes: z39.string().optional(),
  /** Explicit body-format override read first by BodyFormatDetector (docs/bug-report-format.md). */
  kind: z39.enum(["bug", "story"]).optional(),
  /** Why a blocked-by edge leaves this ticket's epic, keyed by blocker id (docs/epic-boundaries.md). */
  crossEpicReasons: z39.record(z39.string(), z39.string()).optional()
}).passthrough();
var CommentSchema = z39.object({
  id: z39.string(),
  body: z39.string(),
  author: z39.string(),
  createdAt: z39.string(),
  updatedAt: z39.string()
});
var AttachmentSchema = z39.object({
  id: z39.string(),
  filename: z39.string(),
  mimeType: z39.string(),
  size: z39.number().optional(),
  mediaUuid: z39.string().optional()
});
var TechnicalDesignSchema = z39.object({
  id: z39.string(),
  epicId: z39.string(),
  url: z39.string().optional(),
  body: z39.string(),
  comments: z39.array(CommentSchema),
  attachments: z39.array(AttachmentSchema).default([]),
  metadata: EntityMetadataSchema.default({}),
  updatedAt: z39.string()
});
var TicketSchema = z39.object({
  id: z39.string(),
  size: z39.literal("ticket"),
  status: z39.string(),
  labels: z39.array(z39.string()),
  title: z39.string(),
  body: z39.string(),
  comments: z39.array(CommentSchema),
  assignee: z39.string().nullable(),
  attachments: z39.array(AttachmentSchema).default([]),
  reporter: z39.string().nullable().default(null),
  issueType: z39.string().default("unknown"),
  blockedBy: z39.array(z39.string()).default([]),
  blocking: z39.array(z39.string()).default([]),
  metadata: EntityMetadataSchema.default({}),
  updatedAt: z39.string()
});
var EpicSchema = z39.object({
  id: z39.string(),
  size: z39.literal("epic"),
  status: z39.string(),
  labels: z39.array(z39.string()),
  title: z39.string(),
  body: z39.string(),
  childIssues: z39.array(TicketSchema),
  comments: z39.array(CommentSchema),
  tdd: TechnicalDesignSchema.optional(),
  metadata: EntityMetadataSchema.default({}),
  updatedAt: z39.string()
});
var CreateEpicInputSchema = z39.object({
  title: z39.string(),
  body: z39.string(),
  labels: z39.array(z39.string()).default([]),
  metadata: EntityMetadataSchema.partial().optional()
});
var CreateTicketInputSchema = z39.object({
  title: z39.string(),
  body: z39.string(),
  /** Absent for a standalone ticket: a ticket-sized RFC has no epic to parent to. */
  epicId: z39.string().optional(),
  labels: z39.array(z39.string()).default([]),
  assignee: z39.string().optional(),
  metadata: EntityMetadataSchema.partial().optional(),
  kind: z39.enum(["bug", "story"]).optional().describe(
    "Ticket kind: `bug` creates a Bug-typed ticket validated as a bug report; `story` a layered-body ticket."
  ),
  kindInferred: z39.boolean().optional().describe(
    "Set by the operation layer when `kind` was inferred (heading, LLM Context block or metadata) rather than requested; a tracker without a Bug type then creates a Story instead of failing."
  )
});
var CreateTechnicalDesignInputSchema = z39.object({
  title: z39.string(),
  body: z39.string(),
  epicId: z39.string(),
  metadata: EntityMetadataSchema.partial().optional()
});
var UpdateEpicInputSchema = z39.object({
  body: z39.string(),
  title: z39.string().optional(),
  labels: z39.array(z39.string()).optional()
});
var UpdateTicketInputSchema = z39.object({
  body: z39.string(),
  title: z39.string().optional(),
  labels: z39.array(z39.string()).optional()
});
var UpdateTechnicalDesignInputSchema = z39.object({
  title: z39.string().refine((title) => title.trim().length > 0, "title must not be empty").optional(),
  body: z39.string().optional()
});
var UpdateInitiativeInputSchema = z39.object({
  body: z39.string(),
  title: z39.string().optional()
});
var InitiativeSchema = z39.object({
  id: z39.string(),
  size: z39.literal("initiative"),
  title: z39.string(),
  body: z39.string(),
  epics: z39.array(z39.object({ id: z39.string(), title: z39.string() })).default([])
});
var CreateInitiativeInputSchema = z39.object({
  title: z39.string(),
  body: z39.string()
});
var partialWriteErrorSchema = z39.object({
  name: z39.literal("TaskTrackerPartialWriteError"),
  id: z39.string().min(1),
  message: z39.string()
});
var TaskTrackerPartialWriteError = class extends Error {
  name = "TaskTrackerPartialWriteError";
  id;
  constructor(props) {
    super(props.cause instanceof Error ? props.cause.message : String(props.cause), {
      cause: props.cause
    });
    this.id = props.id;
  }
  /** Recognizes adapter failures across independently bundled package entry points. */
  static isPartialWrite(error) {
    return error instanceof Error && partialWriteErrorSchema.safeParse(error).success;
  }
};

// src/tasks/body-metadata/body-metadata.ts
var sentinelComment = "<!-- flight-rules:metadata -->";
var detailsBlockRe = /<details>\n<summary>LLM Context<\/summary>\n<!-- flight-rules:metadata -->\n\n```yaml\n([\s\S]*?)\n```\n\n<\/details>/;
var BodyMetadataService = class {
  parse(body) {
    const match = detailsBlockRe.exec(body);
    if (match === null || match[1] === void 0) return {};
    const content = match[1].trim();
    if (content === "") return {};
    const raw = parseYaml4(content);
    if (raw === null || raw === void 0) return {};
    if (typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("malformed flight-rules metadata block");
    }
    Reflect.deleteProperty(raw, "size");
    return EntityMetadataSchema.parse(raw);
  }
  splice(body, patch) {
    const existing = this.parse(body);
    const hasBlock = detailsBlockRe.test(body);
    const merged = { ...existing };
    for (const [k, v] of Object.entries(patch)) {
      if (v !== void 0) merged[k] = v;
    }
    if (Object.keys(merged).length === 0 && !hasBlock) return body;
    const yaml = stringifyYaml2(merged).trimEnd();
    const block = [
      "<details>",
      "<summary>LLM Context</summary>",
      sentinelComment,
      "",
      "```yaml",
      yaml,
      "```",
      "",
      "</details>"
    ].join("\n");
    if (hasBlock) return body.replace(detailsBlockRe, block);
    return `${body}

${block}`;
  }
};

// src/tasks/portable-context/portable-context.ts
var tokenStart = String.raw`(?:^|(?<=[\s(\[<{"'\x60=,:;|]))`;
var localReferencePatterns = [
  /file:\/\/\S*/g,
  new RegExp(`${tokenStart}/(?:Users|home)/[^\\s/)\\]>"'\\x60]+\\S*`, "g"),
  new RegExp(`${tokenStart}~/\\S*`, "g"),
  /\b[A-Za-z]:\\Users\\\S*/g
];
var trailingPunctuation = /[`.,;:!?)\]>"']+$/;
var maxReported = 5;
var RegexPortableContextGuard = class {
  find(body) {
    return body.split("\n").flatMap(
      (text2, index) => localReferencePatterns.flatMap(
        (pattern) => [...text2.matchAll(pattern)].map((m) => ({ line: index + 1, match: m[0].replace(trailingPunctuation, "") }))
      )
    );
  }
  assertPortable(body, opts = {}) {
    if (opts.allowLocalPaths === true) return;
    const found = this.find(body);
    if (found.length === 0) return;
    const listed = found.slice(0, maxReported).map((ref) => `  line ${ref.line}: ${ref.match}`).join("\n");
    const more = found.length > maxReported ? `
  \u2026and ${found.length - maxReported} more` : "";
    throw new Error(
      `body references files on this machine, which nobody else can open:
${listed}${more}
A tracker body must stand on its own for an engineer on a fresh clone. Inline the content, link a published artifact (\`flight-rules tdd create\`, a tracker issue, or a file on the default branch by URL), or use a repo-relative path for code that exists on the default branch. Pass --allow-local-paths only when the path is the subject of the work, not a pointer to context.`
    );
  }
};
var portableContextGuard = new RegexPortableContextGuard();

// src/operations/tracker-read-operations.ts
import { z as z54 } from "zod";

// src/tasks/ticket-status/ticket-status-classifier.ts
import { z as z40 } from "zod";
var propsSchema = z40.object({
  inProgressStatus: z40.string().optional(),
  inReviewStatus: z40.string().optional(),
  verificationStatus: z40.string().optional(),
  doneStatus: z40.string().optional()
}).default({});
var doneStatuses = /* @__PURE__ */ new Set(["closed", "done", "resolved", "complete", "completed"]);
var todoStatuses = /* @__PURE__ */ new Set(["open", "to-do", "todo", "backlog", "new", "ready", "ready-for-development", "selected-for-development", "planned", "triage"]);
var TicketStatusClassifier = class {
  inProgress;
  inReview;
  verification;
  done;
  constructor(props = {}) {
    const parsed = propsSchema.parse(props);
    this.inProgress = parsed.inProgressStatus === void 0 ? void 0 : this.normalize(parsed.inProgressStatus);
    this.inReview = parsed.inReviewStatus === void 0 ? void 0 : this.normalize(parsed.inReviewStatus);
    this.verification = parsed.verificationStatus === void 0 ? void 0 : this.normalize(parsed.verificationStatus);
    this.done = parsed.doneStatus === void 0 ? void 0 : this.normalize(parsed.doneStatus);
  }
  normalize(status) {
    return status.trim().toLowerCase().replace(/[\s-]+/g, "-");
  }
  stage(status) {
    const normalized = this.normalize(status);
    if (doneStatuses.has(normalized) || normalized === this.done) return "done";
    if (normalized === "verification" || normalized === this.verification) return "verification";
    if (normalized === "in-review" || normalized === this.inReview) return "in-review";
    if (normalized === "in-progress" || normalized === this.inProgress) return "in-progress";
    return "todo";
  }
  /** Whether the status is one this classifier knows, rather than an unfamiliar one it files under todo. */
  isRecognized(status) {
    return this.stage(status) !== "todo" || todoStatuses.has(this.normalize(status));
  }
  classify(status) {
    const stage = this.stage(status);
    return stage === "verification" ? "done" : stage;
  }
  isDone(status) {
    return this.classify(status) === "done";
  }
  isOpen(status) {
    return !this.isDone(status);
  }
};

// src/tasks/epic-boundary/epic-boundary.ts
var TrackerRefFormatter = class {
  format(id) {
    return /^\d+$/.test(id) ? `#${id}` : id;
  }
};
var refs = new TrackerRefFormatter();
var CrossEpicDependencyError = class extends Error {
  name = "CrossEpicDependencyError";
  constructor(props) {
    const ticket = refs.format(props.ticketId);
    const blocker = refs.format(props.blockerId);
    const ticketEpic = refs.format(props.ticketEpic);
    const blockerEpic = refs.format(props.blockerEpic);
    super(
      `refusing to block ${ticket} (epic ${ticketEpic}) on ${blocker} (epic ${blockerEpic}): blocked-by edges stay inside one epic. Move ${ticket} into epic ${blockerEpic}, merge the two tickets, or finish epic ${blockerEpic} before epic ${ticketEpic} starts. If the edge is absolutely necessary, pass --cross-epic-reason "<why>" and it is recorded on ${ticket}.`
    );
  }
};
var EpicBoundaryGuard = class {
  constructor(tracker) {
    this.tracker = tracker;
  }
  tracker;
  async block(request) {
    const reason = this.normalizeReason(request.reason);
    const [ticket, blocker] = await Promise.all([
      this.lookupParent(request.ticketId),
      this.lookupParent(request.blockerId)
    ]);
    const warnings = [ticket.warning, blocker.warning].filter((w) => w !== null);
    const sameEpic = ticket.epic !== null && ticket.epic === blocker.epic;
    const crossEpic = ticket.epic !== null && blocker.epic !== null && ticket.epic !== blocker.epic;
    if (crossEpic && reason === void 0) {
      throw new CrossEpicDependencyError({
        ticketId: request.ticketId,
        ticketEpic: ticket.epic ?? "",
        blockerId: request.blockerId,
        blockerEpic: blocker.epic ?? ""
      });
    }
    await this.tracker.blockTicket(request.ticketId, request.blockerId);
    const reasonRecorded = reason !== void 0 && !sameEpic;
    if (reasonRecorded) await this.recordReason(request, ticket.epic, blocker.epic, reason);
    return {
      ticketEpic: ticket.epic,
      blockerEpic: blocker.epic,
      crossEpic,
      reasonRecorded,
      warnings
    };
  }
  normalizeReason(reason) {
    if (reason === void 0) return void 0;
    const oneLine = reason.replace(/\s+/g, " ").trim();
    if (oneLine === "")
      throw new Error("--cross-epic-reason needs a one-line justification, not an empty string");
    return oneLine;
  }
  async lookupParent(ticketId) {
    try {
      const epic = await this.tracker.getTicketEpicId(ticketId) ?? null;
      if (epic !== null) return { epic, warning: null };
      return {
        epic: null,
        warning: `${refs.format(ticketId)} has no parent epic; the epic-boundary check was skipped`
      };
    } catch (error) {
      return {
        epic: null,
        warning: `could not resolve the parent epic of ${refs.format(ticketId)} (${error instanceof Error ? error.message : String(error)}); the epic-boundary check was skipped`
      };
    }
  }
  /**
   * The reason lands twice: a comment for people reading the ticket, and the
   * ticket's metadata so the plan verbs can show it without reading comments
   * (Jira's ticket read carries none). An identical reason already on record
   * is left alone, so re-running the same link does not repeat the comment.
   */
  async recordReason(request, ticketEpic, blockerEpic, reason) {
    const { ticketId, blockerId } = request;
    const existing = (await this.tracker.getTicket(ticketId)).metadata.crossEpicReasons ?? {};
    if (existing[blockerId] === reason) return;
    const blocker = refs.format(blockerId);
    const blockerPart = blockerEpic === null ? blocker : `${blocker} (epic ${refs.format(blockerEpic)})`;
    const ticketPart = ticketEpic === null ? "" : `, while this ticket is in epic ${refs.format(ticketEpic)}`;
    await this.tracker.addComment(
      ticketId,
      `Cross-epic dependency: blocked by ${blockerPart}${ticketPart}. Reason: ${reason}`
    );
    await this.tracker.updateTicketMetadata(ticketId, {
      crossEpicReasons: { ...existing, [blockerId]: reason }
    });
  }
};
var CrossEpicEdgeFinder = class {
  constructor(tracker) {
    this.tracker = tracker;
  }
  tracker;
  statuses = new TicketStatusClassifier();
  async find(epics) {
    const epicOf = /* @__PURE__ */ new Map();
    for (const epic of epics) for (const ticket of epic.childIssues) epicOf.set(ticket.id, epic.id);
    const external = [
      ...new Set(
        epics.flatMap(
          (epic) => epic.childIssues.flatMap((ticket) => ticket.blockedBy.filter((id) => !epicOf.has(id)))
        )
      )
    ];
    const resolved = await Promise.all(
      external.map(
        async (id) => [id, await this.tracker.getTicketEpicId(id).catch(() => null)]
      )
    );
    for (const [id, epic] of resolved)
      if (epic !== null && epic !== void 0) epicOf.set(id, epic);
    return epics.flatMap(
      (epic) => epic.childIssues.filter((ticket) => this.statuses.isOpen(ticket.status)).flatMap(
        (ticket) => ticket.blockedBy.filter((blockerId) => epicOf.get(blockerId) !== epic.id).map((blockerId) => ({
          ticket: ticket.id,
          ticketEpic: epic.id,
          blockedBy: blockerId,
          blockerEpic: epicOf.get(blockerId) ?? null,
          justification: ticket.metadata.crossEpicReasons?.[blockerId] ?? null
        }))
      )
    );
  }
  /** One human-readable warning line per edge, for stderr. */
  warnings(edges) {
    return edges.map((edge) => {
      const blockerEpic = edge.blockerEpic === null ? "epic unknown" : `epic ${refs.format(edge.blockerEpic)}`;
      const why = edge.justification === null ? "no justification recorded" : `justification: ${edge.justification}`;
      return `warning: cross-epic dependency: ${refs.format(edge.ticket)} (epic ${refs.format(edge.ticketEpic)}) is blocked by ${refs.format(edge.blockedBy)} (${blockerEpic}); ${why}`;
    });
  }
};

// src/tasks/dependency-planner/dependency-planner.ts
var DependencyPlannerService = class {
  statuses;
  /** Takes the configured status names, so a custom verification status unblocks dependents. */
  constructor(props = {}) {
    this.statuses = new TicketStatusClassifier(props);
  }
  plan(tickets) {
    const byId = new Map(tickets.map((t) => [t.id, t]));
    const isOpen = (t) => this.statuses.isOpen(t.status);
    const openTickets = tickets.filter(isOpen);
    const waveOf = /* @__PURE__ */ new Map();
    const failed = /* @__PURE__ */ new Set();
    const visiting = /* @__PURE__ */ new Set();
    const computeWave = (id) => {
      if (failed.has(id)) return null;
      if (waveOf.has(id)) return waveOf.get(id) ?? null;
      const ticket = byId.get(id);
      if (ticket === void 0 || !isOpen(ticket)) return -1;
      if (visiting.has(id)) return null;
      visiting.add(id);
      const blockerWaves = ticket.blockedBy.map(computeWave);
      visiting.delete(id);
      if (blockerWaves.some((w) => w === null)) {
        failed.add(id);
        return null;
      }
      const wave = Math.max(-1, ...blockerWaves.filter((w) => w !== null)) + 1;
      waveOf.set(id, wave);
      return wave;
    };
    openTickets.forEach((t) => computeWave(t.id));
    const scheduled = openTickets.filter((t) => waveOf.has(t.id));
    const cycles = openTickets.filter((t) => !waveOf.has(t.id)).map((t) => t.id);
    const maxWave = scheduled.reduce((max, t) => Math.max(max, waveOf.get(t.id) ?? 0), -1);
    const waves = Array.from(
      { length: maxWave + 1 },
      (_, i) => scheduled.filter((t) => waveOf.get(t.id) === i)
    );
    return { waves, cycles };
  }
};

// src/tasks/review-plan/review-plan.ts
var maxSimplePrCount = 4;
var ReviewRouteClassifier = class {
  classify(blocked, defaultBranch) {
    const reasons = [];
    const pullRequests = blocked.flatMap((entry) => entry.pr === null ? [] : [entry.pr]);
    const waveCount = new Set(blocked.map((entry) => entry.wave)).size;
    if (waveCount > 1) {
      reasons.push(`spans more than one wave (${waveCount} waves)`);
    }
    const stacked = pullRequests.filter((pr) => pr.baseRefName !== defaultBranch);
    if (stacked.length > 0) {
      const bases = [...new Set(stacked.map((pr) => pr.baseRefName))].join(", ");
      reasons.push(`stacked base: a PR targets ${bases} instead of ${defaultBranch}`);
    }
    if (pullRequests.length > maxSimplePrCount) {
      reasons.push(`more than ${maxSimplePrCount} PRs (${pullRequests.length} PRs)`);
    }
    return { route: reasons.length > 0 ? "complex" : "simple", reasons };
  }
};
var ReviewPlanService = class {
  classifier = new ReviewRouteClassifier();
  isInReview(status, inReviewStatus) {
    return new TicketStatusClassifier({ inReviewStatus }).classify(status) === "in-review";
  }
  /** Ids of open tickets in review, in plan order. */
  inReviewTicketIds(plan, inReviewStatus) {
    return plan.waves.flat().filter((t) => this.isInReview(t.status, inReviewStatus)).map((t) => t.id);
  }
  build(input) {
    const titles = new Map(input.tickets.map((ticket) => [ticket.id, ticket.title]));
    const blocked = [];
    const missingPrReasons = [];
    input.plan.waves.forEach((wave, waveIndex) => {
      for (const planned of wave) {
        if (!this.isInReview(planned.status, input.inReviewStatus)) continue;
        const found = input.pullRequests.find((pr) => pr.ticket === planned.id);
        blocked.push({
          ticketId: planned.id,
          title: titles.get(planned.id) ?? "",
          wave: waveIndex,
          blockedBy: planned.blockedBy,
          pr: found === void 0 ? null : { number: found.number, url: found.url, headRefName: found.headRefName, baseRefName: found.baseRefName }
        });
        if (found === void 0) missingPrReasons.push(`ticket ${planned.id} is in review but has no open PR`);
      }
    });
    const missing = blocked.filter((entry) => entry.pr === null).map((entry) => entry.ticketId);
    if (missing.length > 0) {
      return {
        route: "incomplete",
        reasons: missingPrReasons,
        missing,
        blocked,
        unblocksOnMerge: this.unblockedOnMerge(input.plan, blocked)
      };
    }
    const decision = this.classifier.classify(blocked, input.defaultBranch);
    return {
      route: decision.route,
      reasons: decision.reasons,
      missing,
      blocked,
      unblocksOnMerge: this.unblockedOnMerge(input.plan, blocked)
    };
  }
  unblockedOnMerge(plan, blocked) {
    const blockedIds = new Set(blocked.map((entry) => entry.ticketId));
    const openIds = new Set(plan.waves.flat().map((t) => t.id));
    return plan.waves.flat().filter((t) => !blockedIds.has(t.id)).filter((t) => {
      const openBlockers = t.blockedBy.filter((id) => openIds.has(id));
      return openBlockers.some((id) => blockedIds.has(id)) && openBlockers.every((id) => blockedIds.has(id));
    }).map((t) => t.id);
  }
};

// src/operations/tracker-dependency-plan.schema.ts
import { z as z41 } from "zod";
var edgeResult = z41.object({
  ticket: z41.string(),
  ticketEpic: z41.string(),
  blockedBy: z41.string(),
  blockerEpic: z41.string().nullable(),
  justification: z41.string().nullable()
});
var planTicket = z41.object({
  id: z41.string(),
  status: z41.string(),
  blockedBy: z41.array(z41.string()),
  epicId: z41.string().optional()
});
var dependencyPlan = z41.object({
  waves: z41.array(z41.array(planTicket)),
  cycles: z41.array(z41.string())
});
var TrackerDependencyPlanSchema = dependencyPlan.extend({
  crossEpicEdges: z41.array(edgeResult),
  warnings: z41.array(z41.string())
});

// src/tasks/mission-status/mission-status-reader.ts
import { z as z46 } from "zod";

// src/pr/pull-request-host/reviewer-check-matcher.ts
var ReviewerCheckMatcher = class {
  matches(name, reviewer) {
    const lower = name.toLowerCase();
    if (lower.includes("review")) return true;
    return this.mentionsLogin(lower, reviewer);
  }
  /** Stricter than `matches`: "review" must not follow a letter, so a `preview` check is not the reviewer's. */
  matchesReviewerRun(name, reviewer) {
    const lower = name.toLowerCase();
    return /(^|[^a-z])review/.test(lower) || this.mentionsLogin(lower, reviewer);
  }
  mentionsLogin(lower, reviewer) {
    const login = reviewer?.toLowerCase().replace(/\[bot\]$/, "");
    return login !== void 0 && login !== "" && lower.includes(login);
  }
};

// src/pr/merge-policy/merge-policy-evaluator.ts
var humanCodes = /* @__PURE__ */ new Set(["policy-never", "hold-label", "outdated-threads", "merge-state-blocked"]);
var passingConclusions = /* @__PURE__ */ new Set(["success", "neutral", "skipped"]);
var MergePolicyEvaluator = class {
  reviewerChecks = new ReviewerCheckMatcher();
  evaluate(policy, signals) {
    const reasons = [];
    const block = (code, detail, human = humanCodes.has(code)) => {
      reasons.push({ code, detail, clearedBy: human ? "human" : "agent" });
    };
    if (policy.mode === "never") block("policy-never", 'the repository merge policy mode is "never"');
    if (signals.state !== "open") block("not-open", `pull request is ${signals.state}`);
    if (signals.isDraft) block("draft", "pull request is a draft");
    const holds = new Set(policy.holdLabels.map((label) => label.toLowerCase()));
    const held = signals.labels.filter((label) => holds.has(label.toLowerCase()));
    if (held.length > 0) block("hold-label", `hold label present: ${held.join(", ")}`);
    const verdict = signals.reviewerVerdict;
    const usageLimit = verdict !== null && verdict.sha === signals.headSha && verdict.outcome === "INCOMPLETE" ? signals.reviewerUsageLimit : null;
    if (verdict === null) {
      block("no-reviewer-verdict", "no reviewer verdict marker found");
    } else {
      if (verdict.sha !== signals.headSha) block("verdict-stale", `verdict is for ${verdict.sha}, head is ${signals.headSha}`);
      if (usageLimit !== null) {
        block("reviewer-usage-limit", `the reviewer hit its usage limit; ${this.describeReset(usageLimit)}`);
      } else if (verdict.outcome !== "APPROVED") {
        block("verdict-not-approved", `reviewer outcome is ${verdict.outcome}`, verdict.outcome === "ESCALATE");
      }
    }
    const pending = signals.checks.filter((check) => check.status !== "completed");
    if (pending.length > 0) block("checks-pending", `checks not finished: ${pending.map((check) => check.name).join(", ")}`);
    const unsuccessful = signals.checks.filter(
      (check) => check.status === "completed" && (check.conclusion === null || !passingConclusions.has(check.conclusion) || check.conclusion === "skipped" && this.reviewerChecks.matches(check.name, policy.reviewer))
    );
    const limitFailures = usageLimit === null ? [] : unsuccessful.filter((check) => this.reviewerChecks.matchesReviewerRun(check.name, policy.reviewer));
    const failed = unsuccessful.filter((check) => !limitFailures.includes(check));
    if (failed.length > 0) {
      block("checks-failed", `checks did not succeed: ${failed.map((check) => `${check.name} (${check.conclusion})`).join(", ")}`);
    }
    if (signals.checksTruncated) block("checks-truncated", "the head commit has more checks than were read");
    const outdated = Math.min(signals.outdatedThreads, signals.unresolvedThreads);
    const current = signals.unresolvedThreads - outdated;
    if (current > 0) block("unresolved-threads", `${current} unresolved review thread(s)`);
    if (outdated > 0) {
      block("outdated-threads", `${outdated} unresolved outdated review thread(s): a person resolves each one or says it still applies`);
    }
    if (signals.mergeable === "CONFLICTING") block("conflicting", "pull request has merge conflicts");
    if (signals.mergeable === "UNKNOWN" || signals.mergeStateStatus === "UNKNOWN") {
      block("merge-state-unknown", "GitHub has not computed the merge state yet");
    }
    const state = signals.mergeStateStatus;
    if (state === "BEHIND") block("behind", "branch is behind its base");
    if (state === "DIRTY" && signals.mergeable !== "CONFLICTING") block("conflicting", "merge state is DIRTY");
    if (state === "UNSTABLE" && failed.length === 0 && limitFailures.length === 0) block("checks-failed", "merge state is UNSTABLE");
    if (state === "DRAFT" && !signals.isDraft) block("draft", "merge state is DRAFT");
    if (state === "BLOCKED") {
      const explained = reasons.some((reason) => reason.clearedBy === "agent");
      block("merge-state-blocked", "branch protection blocks the merge", !explained);
    }
    if (reasons.length > 0) return { status: "blocked", reasons };
    return { status: "ready", headSha: signals.headSha, method: policy.method, deleteBranch: policy.deleteBranch };
  }
  describeReset(usageLimit) {
    const reset = usageLimit.resetsAt ?? usageLimit.resetText;
    return reset === null ? "reset time unknown" : `resets ${reset}`;
  }
};

// src/pr/merge-policy/repository-merge-policy-source.ts
import { execFile as execFile3 } from "node:child_process";
import { promisify as promisify3 } from "node:util";
import { z as z44 } from "zod";

// src/git/remote-url/git-remote-url.schema.ts
import { z as z42 } from "zod";
var urlForm = /^(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?([^/:\s]+)(?::\d+)?\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/;
var scpForm = /^(?:[^@/\s]+@)?([^/:\s]+):([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/;
var GitRemoteUrlSchema = z42.string().trim().transform((url, ctx) => {
  const match = urlForm.exec(url) ?? scpForm.exec(url);
  if (match === null) {
    ctx.addIssue({ code: "custom", message: "not a git remote URL naming a host, owner and repository" });
    return z42.NEVER;
  }
  const [, host = "", owner = "", name = ""] = match;
  return { host: host.toLowerCase(), owner: owner.toLowerCase(), name: name.toLowerCase() };
});

// src/pr/merge-policy/merge-policy.schema.ts
import { z as z43 } from "zod";
var MergePolicySchema = z43.strictObject({
  v: z43.literal(1),
  mode: z43.enum(["never", "when-ready"]).default("never").describe("`never` blocks every merge; `when-ready` allows a merge once every readiness rule holds."),
  reviewer: z43.string().min(1).optional().describe("Login whose state marker is the review verdict; required for `when-ready`."),
  holdLabels: z43.array(z43.string()).default(["hold", "do-not-merge"]).describe("Labels that block a merge, matched case-insensitively."),
  method: z43.enum(["squash", "merge", "rebase"]).default("squash"),
  deleteBranch: z43.boolean().default(true)
}).refine((policy) => policy.mode !== "when-ready" || policy.reviewer !== void 0, {
  message: "`reviewer` is required when `mode` is `when-ready`",
  path: ["reviewer"]
});
var MergeBlockerCodeSchema = z43.enum([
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
]);
var MergeBlockerSchema = z43.object({
  code: MergeBlockerCodeSchema,
  detail: z43.string(),
  clearedBy: z43.enum(["human", "agent"]).describe("`human` when only a person can clear the blocker; `agent` when an agent can fix it or waiting will.")
});
var MergeDecisionSchema = z43.discriminatedUnion("status", [
  z43.object({
    status: z43.literal("ready"),
    headSha: z43.string(),
    method: z43.enum(["squash", "merge", "rebase"]),
    deleteBranch: z43.boolean()
  }),
  z43.object({
    status: z43.literal("blocked"),
    reasons: z43.array(MergeBlockerSchema).min(1).describe("Every failed rule, not only the first.")
  })
]);

// src/pr/merge-policy/repository-merge-policy-source.ts
var run = promisify3(execFile3);
var mergePolicyPath = ".github/agent-merge-policy.json";
var ExecMergePolicyGit = class {
  async lsTree({ cwd, ref, path }) {
    return (await run("git", ["ls-tree", "-z", ref, "--", path], { cwd })).stdout;
  }
  async show({ cwd, ref, path }) {
    return (await run("git", ["show", `${ref}:${path}`], { cwd, maxBuffer: 1e6 })).stdout;
  }
  async fetch({ cwd, branch }) {
    await run("git", ["fetch", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`], { cwd });
  }
  async originUrl({ cwd }) {
    return (await run("git", ["remote", "get-url", "origin"], { cwd })).stdout.trim();
  }
};
var PropsSchema3 = z44.object({
  cwd: z44.string().min(1),
  defaultBranch: z44.string().min(1),
  git: z44.custom((value) => typeof value === "object" && value !== null).default(() => new ExecMergePolicyGit())
});
var RepositoryMergePolicySource = class {
  props;
  constructor(props) {
    this.props = PropsSchema3.parse(props);
  }
  async originRepository() {
    let url;
    try {
      url = await this.props.git.originUrl({ cwd: this.props.cwd });
    } catch {
      return null;
    }
    const remote = GitRemoteUrlSchema.safeParse(url);
    return remote.success ? `${remote.data.host}/${remote.data.owner}/${remote.data.name}` : null;
  }
  async read(options = {}) {
    const { cwd, defaultBranch, git } = this.props;
    const ref = `refs/remotes/origin/${defaultBranch}`;
    const input = { cwd, ref, path: mergePolicyPath };
    const never = MergePolicySchema.parse({ v: 1 });
    const fallback = (warning) => ({ policy: never, warning });
    if (options.refresh === true) {
      try {
        await git.fetch({ cwd, branch: defaultBranch });
      } catch (error) {
        return fallback(`could not refresh ${ref}: ${error instanceof Error ? error.message : String(error)}; merging is disabled`);
      }
    }
    let contents;
    try {
      const tree = await git.lsTree(input);
      if (!tree) return { policy: never, warning: null };
      if (!/^100(?:644|755) blob [a-f0-9]+\t/.test(tree)) {
        return fallback(`${mergePolicyPath} at ${ref} is not a regular file; merging is disabled`);
      }
      contents = await git.show(input);
    } catch (error) {
      return fallback(`could not read ${mergePolicyPath} at ${ref}: ${error instanceof Error ? error.message : String(error)}; merging is disabled`);
    }
    let json;
    try {
      json = JSON.parse(contents);
    } catch {
      return fallback(`${mergePolicyPath} at ${ref} is not valid JSON; merging is disabled`);
    }
    const parsed = MergePolicySchema.safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fallback(`${mergePolicyPath} at ${ref} is invalid (${issue?.path.join(".") || "root"}: ${issue?.message}); merging is disabled`);
    }
    return { policy: parsed.data, warning: null };
  }
};

// src/tasks/mission-status/mission-status.schema.ts
import { z as z45 } from "zod";
var missionActions = ["start", "merge", "remediate", "close", "wait", "human", "none"];
var missionAgentActions = ["start", "merge", "remediate", "close"];
var missionBuckets = ["startable", "inFlight", "mergeable", "awaitingHuman", "blocked", "done"];
var missionBucketLimit = 200;
var missionReasonLimit = 8;
var missionDetailLimit = 200;
var missionWarningLimit = 50;
var missionWarningLength = 500;
var missionCycleLimit = 50;
var missionMaxTicketsInFlightDefault = 3;
var missionWaveLimit = 1e3;
var MissionActionSchema = z45.enum(missionActions);
var MissionReasonCodeSchema = z45.enum([
  ...MergeBlockerCodeSchema.options,
  "policy-ready",
  "ready-to-start",
  "ticket-done",
  "no-open-pr",
  "in-review-without-pr",
  "external-blocker",
  "epic-not-in-flight",
  "waiting-on-blocker",
  "merged-pending-close",
  "wip-limit"
]);
var TicketIdSchema = z45.string().min(1).max(64);
var missionTrustedLoginLimit = 50;
var missionSubsetLimit = 200;
var missionSettledLimit = 200;
var missionSettleReasonLength = 500;
var MissionGoAheadSchema = z45.object({
  givenAt: z45.string().min(1).max(64).describe("When `mission start` recorded the go-ahead, as an ISO 8601 UTC time."),
  trustedLogins: z45.array(z45.string().min(1).max(100)).max(missionTrustedLoginLimit).describe("Review logins whose threads remediation may fix."),
  baseBranch: z45.string().min(1).max(256).nullable().describe("The branch every ticket branches from; null when none was given."),
  subset: z45.array(TicketIdSchema).min(1).max(missionSubsetLimit).nullable().describe("The tickets the go-ahead covers; null means the whole scope.")
});
var MissionSettledItemSchema = z45.object({
  ticket: TicketIdSchema,
  action: MissionActionSchema.describe("The action the item reported when it was settled."),
  headSha: z45.string().min(1).max(64).nullable().describe("The pull request head when it was settled; null without a pull request."),
  reason: z45.string().min(1).max(missionSettleReasonLength),
  settledAt: z45.string().min(1).max(64)
});
var MissionItemSchema = z45.object({
  ticket: z45.object({
    id: TicketIdSchema,
    title: z45.string().min(1).max(500),
    status: z45.enum(["todo", "in-progress", "in-review", "done"]).describe("Normalized across trackers."),
    epicId: TicketIdSchema
  }),
  wave: z45.number().int().min(0).max(missionWaveLimit).describe("Never negative: a done ticket is wave 0; a ticket in or behind a dependency cycle is one past the last planned wave."),
  action: MissionActionSchema,
  pr: z45.object({
    number: z45.number().int().min(1).max(2147483647),
    url: z45.string().min(1).max(512),
    state: z45.enum(["open", "merged", "closed"]),
    isDraft: z45.boolean(),
    headSha: z45.string().min(1).max(64),
    baseRefName: z45.string().min(1).max(256)
  }).nullable().describe("Null when no pull request matches the ticket. With several matches, an open one beats a merged one, then the highest number wins."),
  reasons: z45.array(z45.object({ code: MissionReasonCodeSchema, detail: z45.string().max(missionDetailLimit) })).min(1).max(missionReasonLimit),
  excludedBy: z45.enum(["settled", "subset"]).nullable().describe("Why `next` leaves the item out: a holding settled entry, or a ticket outside the go-ahead subset. Null when it counts.")
});
var bucket = z45.array(MissionItemSchema).max(missionBucketLimit);
var MissionCrossEpicEdgeSchema = TrackerDependencyPlanSchema.shape.crossEpicEdges.element.extend({
  ticket: TicketIdSchema,
  ticketEpic: TicketIdSchema,
  blockedBy: TicketIdSchema,
  blockerEpic: TicketIdSchema.nullable(),
  justification: z45.string().max(1e3).nullable()
});
var MissionRunViewSchema = z45.object({
  goAhead: MissionGoAheadSchema,
  settled: z45.array(
    MissionSettledItemSchema.extend({
      holds: z45.boolean().describe("True while the ticket still reports the same action and pull request head; only a holding item is left out of `next`.")
    })
  ).max(missionSettledLimit)
});
var MissionStatusSchema = z45.object({
  v: z45.literal(1),
  scope: z45.object({ kind: z45.enum(["epic", "initiative"]), id: TicketIdSchema, title: z45.string().min(1).max(500) }),
  epicInFlight: TicketIdSchema.nullable().describe("Null when no epic has open tickets."),
  complete: z45.boolean().describe("True only when every ticket is done."),
  next: z45.array(z45.enum(missionAgentActions)).describe("The sorted set of `start`, `merge`, `remediate` and `close` present, leaving out settled items and tickets outside the subset."),
  counts: z45.object({
    startable: z45.number().int().min(0),
    inFlight: z45.number().int().min(0),
    mergeable: z45.number().int().min(0),
    awaitingHuman: z45.number().int().min(0),
    blocked: z45.number().int().min(0),
    done: z45.number().int().min(0)
  }),
  startable: bucket,
  inFlight: bucket,
  mergeable: bucket,
  awaitingHuman: bucket,
  blocked: bucket,
  done: bucket,
  cycles: z45.array(z45.array(TicketIdSchema).max(missionBucketLimit)).max(missionCycleLimit).describe("One sorted id list per strongly connected component of the blocked-by graph among open tickets, ordered by first id."),
  crossEpicEdges: z45.array(MissionCrossEpicEdgeSchema).max(missionBucketLimit),
  warnings: z45.array(z45.string().max(missionWarningLength)).max(missionWarningLimit),
  run: MissionRunViewSchema.nullable().describe("The stored go-ahead and settled items of a started mission in this checkout; null when none is stored.")
});

// src/tasks/mission-status/mission-next-items.ts
var agentActions = new Set(missionAgentActions);
var MissionNextItemSelector = class {
  select(source) {
    return [...source.mergeable, ...source.inFlight, ...source.startable].filter((item) => agentActions.has(item.action) && (item.excludedBy ?? null) === null);
  }
};

// src/tasks/mission-status/mission-classifier.ts
var remediableCodes = /* @__PURE__ */ new Set([
  "unresolved-threads",
  "verdict-not-approved",
  "conflicting",
  "behind",
  "checks-failed",
  "draft"
]);
var humanCodes2 = /* @__PURE__ */ new Set(["checks-truncated"]);
var bucketOf = {
  start: "startable",
  merge: "mergeable",
  remediate: "inFlight",
  close: "inFlight",
  wait: "inFlight",
  human: "awaitingHuman"
};
var MissionClassifier = class {
  statuses;
  constructor(props = {}) {
    this.statuses = new TicketStatusClassifier(props);
  }
  classify(input) {
    const warnings = [];
    const statusOf = new Map(input.tickets.map((ticket) => [ticket.id, this.statuses.classify(ticket.status)]));
    const inScope = new Set(input.tickets.map((ticket) => ticket.id));
    const isOpen = (id) => statusOf.get(id) !== "done";
    const openIds = input.tickets.filter((ticket) => isOpen(ticket.id)).map((ticket) => ticket.id);
    const waveOf = /* @__PURE__ */ new Map();
    input.plan.waves.forEach((wave, index) => wave.forEach((planned) => waveOf.set(planned.id, index)));
    const cycleWave = input.plan.waves.length;
    const subset = input.run?.goAhead.subset ?? null;
    const epicInFlight = this.epicInFlight(input, statusOf, subset === null ? null : new Set(subset));
    const cycles = this.cycles(input.tickets, new Set(openIds));
    const items = input.tickets.map((ticket) => {
      const status = statusOf.get(ticket.id) ?? "todo";
      const wave = status === "done" ? 0 : Math.min(waveOf.get(ticket.id) ?? cycleWave, missionWaveLimit);
      const pr = this.pickPullRequest(ticket.id, input.prs, warnings);
      const { action, reasons } = this.decide({ ticket, status, wave, pr, input, inScope, isOpen, epicInFlight });
      return {
        ticket: { id: ticket.id, title: this.fit(ticket.title, 500, ticket.id), status, epicId: ticket.epicId },
        wave,
        action,
        pr: pr === null ? null : { number: pr.number, url: pr.url, state: pr.state, isDraft: pr.isDraft, headSha: pr.headSha, baseRefName: pr.baseRefName },
        reasons: reasons.slice(0, missionReasonLimit).map((reason) => ({ code: reason.code, detail: this.fit(reason.detail, missionDetailLimit, reason.code) })),
        excludedBy: null
      };
    });
    this.applyWorkInProgressCap(items, input.maxTicketsInFlight ?? missionMaxTicketsInFlightDefault, subset === null ? null : new Set(subset), input.run ?? null);
    const run2 = this.runView(input.run ?? null, items);
    const held = new Set((run2?.settled ?? []).filter((entry) => entry.holds).map((entry) => entry.ticket));
    for (const item of items) {
      if (held.has(item.ticket.id)) item.excludedBy = "settled";
      else if (subset !== null && !subset.includes(item.ticket.id)) item.excludedBy = "subset";
    }
    items.sort((a, b) => a.wave - b.wave || this.compareIds(a.ticket.id, b.ticket.id));
    const grouped = { startable: [], inFlight: [], mergeable: [], awaitingHuman: [], blocked: [], done: [] };
    for (const item of items) grouped[this.bucketFor(item)].push(item);
    const next = [...new Set(new MissionNextItemSelector().select(grouped).map((item) => item.action))].sort();
    for (const name of missionBuckets) {
      if (grouped[name].length > missionBucketLimit) {
        warnings.push(`bucket ${name} has ${grouped[name].length} tickets; only ${missionBucketLimit} are listed, counted items first`);
        grouped[name] = this.truncate(grouped[name]);
      }
    }
    const validEdges = input.plan.crossEpicEdges.filter((edge) => MissionCrossEpicEdgeSchema.safeParse({ ...edge, justification: null }).success);
    if (validEdges.length < input.plan.crossEpicEdges.length) {
      warnings.push(`${input.plan.crossEpicEdges.length - validEdges.length} cross-epic edges have an empty or over-long id and are not listed`);
    }
    const edges = validEdges.slice(0, missionBucketLimit).map((edge) => ({ ...edge, justification: edge.justification === null ? null : edge.justification.slice(0, 1e3) }));
    if (validEdges.length > edges.length) warnings.push(`${validEdges.length} cross-epic edges found; only the first ${missionBucketLimit} are listed`);
    const limitedCycles = cycles.slice(0, missionCycleLimit).map((cycle) => {
      if (cycle.length > missionBucketLimit) warnings.push(`a dependency cycle has ${cycle.length} tickets; only the first ${missionBucketLimit} are listed`);
      return cycle.slice(0, missionBucketLimit);
    });
    if (cycles.length > limitedCycles.length) warnings.push(`${cycles.length} dependency cycles found; only the first ${missionCycleLimit} are listed`);
    return MissionStatusSchema.parse({
      v: 1,
      scope: { kind: input.scope.kind, id: input.scope.id, title: this.fit(input.scope.title, 500, input.scope.id) },
      epicInFlight,
      complete: items.every((item) => item.ticket.status === "done"),
      next,
      counts: {
        startable: grouped.startable.length,
        inFlight: grouped.inFlight.length,
        mergeable: grouped.mergeable.length,
        awaitingHuman: grouped.awaitingHuman.length,
        blocked: grouped.blocked.length,
        done: grouped.done.length
      },
      ...grouped,
      cycles: limitedCycles,
      crossEpicEdges: edges,
      warnings: this.limitWarnings([...warnings, ...input.plan.warnings]),
      run: run2
    });
  }
  /**
   * Keeps the bucket limit in the bucket's own order, preferring the items `next` counts, then other
   * items `next` does not exclude, then excluded ones, so a truncated bucket never hides work `next` names.
   */
  truncate(bucket2) {
    const counted = new Set(new MissionNextItemSelector().select({ mergeable: bucket2, inFlight: [], startable: [] }));
    const rank2 = (item) => counted.has(item) ? 0 : item.excludedBy === null ? 1 : 2;
    const preferred = [0, 1, 2].flatMap((level) => bucket2.filter((item) => rank2(item) === level));
    const kept = new Set(preferred.slice(0, missionBucketLimit));
    return bucket2.filter((item) => kept.has(item));
  }
  /**
   * Keeps at most `cap` tickets in flight: a ticket is in flight when it is open and has an open pull request,
   * or is in progress or in review without one. Startable tickets beyond the free slots stop with `wip-limit`,
   * the earliest wave and id first, subset tickets before the rest, and starts a settled entry would hold last.
   */
  applyWorkInProgressCap(items, cap, subset, storedRun) {
    const inFlight = items.filter((item) => {
      if (item.ticket.status === "done") return false;
      if (item.pr !== null) return item.pr.state === "open";
      return item.ticket.status === "in-progress" || item.ticket.status === "in-review";
    }).length;
    const slots = Math.max(0, cap - inFlight);
    const settledStarts = new Set((storedRun?.settled ?? []).filter((entry) => entry.action === "start" && entry.headSha === null).map((entry) => entry.ticket));
    const rank2 = (item) => {
      if (settledStarts.has(item.ticket.id)) return 2;
      return subset === null || subset.has(item.ticket.id) ? 0 : 1;
    };
    const starts = items.filter((item) => item.action === "start").sort((a, b) => rank2(a) - rank2(b) || a.wave - b.wave || this.compareIds(a.ticket.id, b.ticket.id));
    for (const item of starts.slice(slots)) {
      item.action = "none";
      item.reasons = [{ code: "wip-limit", detail: `${inFlight} tickets in flight; maxTicketsInFlight is ${cap}` }];
    }
  }
  /** A settled item holds while its ticket reports the action and pull request head it was settled at. */
  runView(run2, items) {
    if (run2 === null) return null;
    const byTicket = new Map(items.map((item) => [item.ticket.id, item]));
    return {
      goAhead: run2.goAhead,
      settled: run2.settled.map((entry) => {
        const item = byTicket.get(entry.ticket);
        const holds = item !== void 0 && item.action === entry.action && (item.pr?.headSha ?? null) === entry.headSha;
        return { ...entry, holds };
      })
    };
  }
  decide(context) {
    const { ticket, status, wave, pr, input } = context;
    if (status === "done") return { action: "none", reasons: [{ code: "ticket-done", detail: "ticket is done" }] };
    const signalsMissing = (input.prSignals ?? "available") !== "available";
    if (status === "todo" && pr === null && input.prSignals === "failed") {
      return { action: "wait", reasons: [{ code: "merge-state-unknown", detail: "pull request signals could not be read, so an existing pull request cannot be ruled out" }] };
    }
    if (status === "todo" && pr === null) {
      const reasons2 = [];
      const external = ticket.blockedBy.filter((id) => !context.inScope.has(id) && input.externalBlockerStatus[id] !== "done");
      if (external.length > 0) reasons2.push({ code: "external-blocker", detail: `open blocker outside the mission: ${external.join(", ")}` });
      const internal = ticket.blockedBy.filter((id) => context.inScope.has(id) && context.isOpen(id));
      if (internal.length > 0) reasons2.push({ code: "waiting-on-blocker", detail: `waiting on open ticket(s): ${internal.join(", ")}` });
      else if (wave > 0) reasons2.push({ code: "waiting-on-blocker", detail: "waiting on a ticket that is itself blocked or in a dependency cycle" });
      if (wave === 0 && context.epicInFlight !== ticket.epicId) {
        reasons2.push({ code: "epic-not-in-flight", detail: `epic ${ticket.epicId} is not the epic in flight (${context.epicInFlight ?? "none"})` });
      }
      if (reasons2.length === 0) return { action: "start", reasons: [{ code: "ready-to-start", detail: "wave 0, no open blocker, epic is in flight" }] };
      return { action: "none", reasons: reasons2 };
    }
    if (pr === null) {
      if (signalsMissing) return { action: "wait", reasons: [{ code: "merge-state-unknown", detail: "pull request signals were unavailable" }] };
      if (status === "in-review") return { action: "human", reasons: [{ code: "in-review-without-pr", detail: "ticket is in review but no pull request matches it" }] };
      return { action: "wait", reasons: [{ code: "no-open-pr", detail: "ticket is in progress and has no open pull request" }] };
    }
    if (pr.state === "merged") return { action: "close", reasons: [{ code: "merged-pending-close", detail: `pull request #${pr.number} is merged; ticket is still open` }] };
    const decision = input.decisions[pr.number];
    if (decision === void 0) return { action: "wait", reasons: [{ code: "merge-state-unknown", detail: `no merge decision supplied for #${pr.number}` }] };
    if (decision.status === "ready") return { action: "merge", reasons: [{ code: "policy-ready", detail: `#${pr.number} is ready to merge at ${decision.headSha}` }] };
    const reasons = decision.reasons.map((reason) => ({ code: reason.code, detail: reason.detail }));
    return { action: this.actionFor(decision.reasons), reasons };
  }
  /** Any human-cleared reason means a person decides; else any fixable reason means remediate; else waiting will clear it. */
  actionFor(reasons) {
    if (reasons.some((reason) => reason.clearedBy === "human" || humanCodes2.has(reason.code))) return "human";
    const fixable = reasons.some(
      (reason) => remediableCodes.has(reason.code) && (reason.code !== "verdict-not-approved" || reason.detail.includes("CHANGES_NEEDED"))
    );
    return fixable ? "remediate" : "wait";
  }
  /** An open pull request beats a merged one, then the highest number wins; closed ones never count. */
  pickPullRequest(ticketId, prs, warnings) {
    const matches = prs.filter((pr) => pr.ticket === ticketId && pr.state !== "closed");
    const best = [...matches].sort((a, b) => Number(b.state === "open") - Number(a.state === "open") || b.number - a.number)[0];
    if (best === void 0) return null;
    if (matches.length > 1) warnings.push(`ticket ${ticketId} matches ${matches.length} pull requests; using #${best.number}`);
    return best;
  }
  /**
   * The earliest epic with a started-but-open ticket, else the first epic with an open ticket. A started
   * ticket counts wherever it is; with a subset, only a subset ticket can open a new epic.
   */
  epicInFlight(input, statusOf, subset) {
    const order = [...input.epicOrder];
    for (const epic of [...new Set(input.tickets.map((ticket) => ticket.epicId))].sort((a, b) => this.compareIds(a, b))) {
      if (!order.includes(epic)) order.push(epic);
    }
    const open = (epic, started) => input.tickets.some((ticket) => {
      const status = statusOf.get(ticket.id);
      if (ticket.epicId !== epic) return false;
      if (started) return status === "in-progress" || status === "in-review";
      return status !== "done" && (subset === null || subset.has(ticket.id));
    });
    const anyOpen = (epic) => input.tickets.some((ticket) => ticket.epicId === epic && statusOf.get(ticket.id) !== "done");
    return order.find((epic) => open(epic, true)) ?? order.find((epic) => open(epic, false)) ?? order.find(anyOpen) ?? null;
  }
  /** Tarjan's strongly connected components over blocked-by edges among open tickets; keeps real cycles only. */
  cycles(tickets, open) {
    const edges = new Map(tickets.filter((ticket) => open.has(ticket.id)).map((ticket) => [ticket.id, ticket.blockedBy.filter((id) => open.has(id))]));
    const index = /* @__PURE__ */ new Map();
    const low = /* @__PURE__ */ new Map();
    const stack = [];
    const onStack = /* @__PURE__ */ new Set();
    const found = [];
    let counter = 0;
    const visit = (id) => {
      index.set(id, counter);
      low.set(id, counter);
      counter += 1;
      stack.push(id);
      onStack.add(id);
      for (const next of edges.get(id) ?? []) {
        if (!index.has(next)) {
          visit(next);
          low.set(id, Math.min(low.get(id) ?? 0, low.get(next) ?? 0));
        } else if (onStack.has(next)) {
          low.set(id, Math.min(low.get(id) ?? 0, index.get(next) ?? 0));
        }
      }
      if (low.get(id) !== index.get(id)) return;
      const component = [];
      let member;
      do {
        member = stack.pop();
        if (member === void 0) break;
        onStack.delete(member);
        component.push(member);
      } while (member !== id);
      const selfLoop = component.length === 1 && (edges.get(id) ?? []).includes(id);
      if (component.length > 1 || selfLoop) found.push(component.sort((a, b) => this.compareIds(a, b)));
    };
    for (const id of edges.keys()) if (!index.has(id)) visit(id);
    return found.sort((a, b) => this.compareIds(a[0] ?? "", b[0] ?? ""));
  }
  bucketFor(item) {
    if (item.action !== "none") return bucketOf[item.action];
    return item.ticket.status === "done" ? "done" : "blocked";
  }
  /** Numeric when both ids are all digits, else lexical, so Jira keys sort stably. */
  compareIds(a, b) {
    if (/^\d+$/.test(a) && /^\d+$/.test(b)) return Number(a) - Number(b) || (a < b ? -1 : a > b ? 1 : 0);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  fit(text2, max, fallback) {
    const trimmed = text2.trim() === "" ? fallback : text2;
    return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1)}\u2026`;
  }
  limitWarnings(warnings) {
    const fitted = warnings.map((warning) => this.fit(warning, missionWarningLength, "warning"));
    if (fitted.length <= missionWarningLimit) return fitted;
    return [...fitted.slice(0, missionWarningLimit - 1), `${fitted.length - missionWarningLimit + 1} more warnings omitted`];
  }
};

// src/tasks/mission-status/mission-status-reader.ts
var PropsSchema4 = z46.object({
  getTracker: z46.custom((value) => typeof value === "function"),
  getPrHost: z46.custom((value) => typeof value === "function").optional(),
  getConfig: z46.custom((value) => typeof value === "function").optional(),
  cwd: z46.string().min(1)
});
var TrackerMissionStatusReader = class {
  props;
  constructor(props) {
    this.props = PropsSchema4.parse(props);
  }
  async read(scope) {
    const config = this.props.getConfig?.() ?? {};
    const statuses = new TicketStatusClassifier(config);
    const openIds = scope.tickets.filter((ticket) => statuses.classify(ticket.status) !== "done").map((ticket) => ticket.id);
    const externalBlockerStatus = await this.externalBlockerStatus(scope, statuses);
    const readout = await this.readPullRequests(openIds);
    const classifier = new MissionClassifier(config);
    return classifier.classify({
      scope: { kind: scope.kind, id: scope.id, title: scope.title },
      epicOrder: scope.epicOrder,
      plan: { ...scope.plan, warnings: [...scope.plan.warnings, ...externalBlockerStatus.warnings, ...readout.warnings] },
      tickets: scope.tickets,
      externalBlockerStatus: externalBlockerStatus.statuses,
      prs: readout.prs,
      decisions: readout.decisions,
      prSignals: readout.prSignals,
      run: scope.run ?? null,
      maxTicketsInFlight: config.maxTicketsInFlight
    });
  }
  async externalBlockerStatus(scope, statuses) {
    const inScope = new Set(scope.tickets.map((ticket) => ticket.id));
    const blockers = [...new Set(scope.plan.crossEpicEdges.map((edge) => edge.blockedBy))].filter((id) => !inScope.has(id));
    const tracker = this.props.getTracker();
    const result = {};
    const warnings = [];
    await Promise.all(
      blockers.map(async (id) => {
        try {
          result[id] = statuses.classify(await tracker.getTicketStatus(id)) === "done" ? "done" : "open";
        } catch (error) {
          result[id] = "open";
          warnings.push(`could not read blocker ${id}; treating it as open: ${this.describe(error)}`);
        }
      })
    );
    return { statuses: result, warnings };
  }
  async readPullRequests(openIds) {
    const unavailable = (reason, prSignals) => ({
      prs: [],
      decisions: {},
      prSignals,
      warnings: [`PR signals were unavailable: ${reason}`]
    });
    let host;
    try {
      if (this.props.getPrHost === void 0) return unavailable("no pull request host is configured", "unconfigured");
      host = this.props.getPrHost();
    } catch (error) {
      return unavailable(this.describe(error), "unconfigured");
    }
    if (openIds.length === 0) return { prs: [], decisions: {}, prSignals: "available", warnings: [] };
    try {
      const defaultBranch = await host.defaultBranch();
      const loaded = await new RepositoryMergePolicySource({ cwd: this.props.cwd, defaultBranch }).read();
      const prs = await host.pullRequestSignalsForTickets(openIds, { reviewer: loaded.policy.reviewer });
      return {
        prs,
        decisions: this.decide(loaded.policy, prs),
        prSignals: "available",
        warnings: loaded.warning === null ? [] : [loaded.warning]
      };
    } catch (error) {
      return unavailable(this.describe(error), "failed");
    }
  }
  decide(policy, prs) {
    const evaluator = new MergePolicyEvaluator();
    const decisions = {};
    for (const pr of prs) {
      if (pr.state === "open") decisions[pr.number] = evaluator.evaluate(policy, pr);
    }
    return decisions;
  }
  describe(error) {
    return error instanceof Error ? error.message : String(error);
  }
};

// src/tasks/mission-run/mission-run-store.ts
import { createHash as createHash2, randomBytes as randomBytes2 } from "node:crypto";
import { mkdirSync as mkdirSync6, readFileSync as readFileSync11, renameSync as renameSync2, rmSync as rmSync2, writeFileSync as writeFileSync6 } from "node:fs";
import { homedir as homedir6 } from "node:os";
import { join as join12 } from "node:path";
import { z as z52 } from "zod";

// src/shared/flight-rules-home/flight-rules-home.ts
import { homedir as homedir4 } from "node:os";
import { join as join10 } from "node:path";
import { z as z47 } from "zod";
var FlightRulesHomePropsSchema = z47.object({
  env: z47.record(z47.string(), z47.string().optional()).default(() => process.env),
  home: z47.string().default(() => homedir4())
});
var FlightRulesHome = class {
  env;
  home;
  constructor(props = {}) {
    const parsed = FlightRulesHomePropsSchema.parse(props);
    this.env = parsed.env;
    this.home = parsed.home;
  }
  root() {
    const override = this.env["FLIGHT_RULES_HOME"];
    return override !== void 0 && override !== "" ? override : join10(this.home, ".flight-rules");
  }
  path(...parts) {
    return join10(this.root(), ...parts);
  }
};

// src/tasks/mission-run/mission-run.schema.ts
import { z as z51 } from "zod";

// src/hooks/mission-marker/mission-marker.schema.ts
import { z as z50 } from "zod";

// src/hooks/subagent-status/subagent-status.ts
import { randomBytes } from "node:crypto";
import { closeSync, mkdirSync as mkdirSync5, openSync, readFileSync as readFileSync10, readSync, readdirSync as readdirSync5, renameSync, rmSync, statSync as statSync5, writeFileSync as writeFileSync5 } from "node:fs";
import { homedir as homedir5 } from "node:os";
import { basename as basename5, dirname as dirname11, isAbsolute as isAbsolute4, join as join11, resolve as resolve9 } from "node:path";
import { z as z49 } from "zod";

// src/shared/ticket-key-extractor.ts
import { z as z48 } from "zod";
var TicketKeySchema = z48.string().transform((value) => value.trim().toUpperCase()).pipe(z48.string().regex(/^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]{0,8}$/));

// src/hooks/subagent-status/subagent-status.ts
var SubagentHarnessSchema = z49.enum(["claude-code", "codex"]);
var SubagentStatusSchema = z49.enum(["working", "done", "error"]);
var SubagentStatusRecordSchema = z49.looseObject({
  v: z49.literal(1),
  harness: SubagentHarnessSchema,
  hc_terminal: z49.string().nullable(),
  session_id: z49.string(),
  agent_id: z49.string(),
  agent_type: z49.string(),
  description: z49.string(),
  ticket: z49.string().nullable(),
  status: SubagentStatusSchema,
  cwd: z49.string(),
  started_at: z49.string(),
  updated_at: z49.string(),
  ended_at: z49.string().nullable()
});
var subagentStatusMaxAgeMs = 24 * 60 * 6e4;
var transcriptHeadBytes = 64 * 1024;
var HookPayloadSchema = z49.looseObject({
  hook_event_name: z49.string().optional(),
  session_id: z49.string().min(1),
  agent_id: z49.string().optional(),
  agent_type: z49.string().optional(),
  cwd: z49.string().optional(),
  transcript_path: z49.string().nullable().optional(),
  agent_transcript_path: z49.string().nullable().optional(),
  description: z49.string().optional(),
  prompt: z49.string().optional(),
  status: z49.string().optional(),
  error: z49.unknown().optional(),
  background_tasks: z49.array(z49.looseObject({ id: z49.string().optional(), status: z49.string().optional(), description: z49.string().optional() })).optional()
});
var ClaudeSubagentMetaSchema = z49.looseObject({ agentType: z49.string().optional(), description: z49.string().optional() });
var TranscriptLineSchema = z49.looseObject({
  type: z49.string().optional(),
  message: z49.looseObject({ role: z49.string().optional(), content: z49.unknown() }).optional()
});
var SubagentFileNameSchema = z49.string().transform((value) => value.replaceAll(/[^A-Za-z0-9._-]/g, "_"));

// src/hooks/mission-marker/mission-marker.schema.ts
var MissionScopeSchema = z50.enum(["epic", "initiative"]);
var MissionIdSchema = z50.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
var MissionMarkerSchema = z50.looseObject({
  v: z50.literal(1),
  harness: SubagentHarnessSchema,
  sessionId: z50.string().min(1),
  scope: MissionScopeSchema,
  id: MissionIdSchema,
  repositoryRoot: z50.string().min(1),
  startedAt: z50.string(),
  consecutiveBlocks: z50.number().int().nonnegative(),
  lastFingerprint: z50.string().nullable()
});
var MissionMarkerPatchSchema = MissionMarkerSchema.pick({
  consecutiveBlocks: true,
  lastFingerprint: true
}).partial();

// src/tasks/mission-run/mission-run.schema.ts
var MissionRunSchema = z51.object({
  v: z51.literal(1),
  repositoryRoot: z51.string().min(1),
  scope: MissionScopeSchema,
  id: MissionIdSchema,
  goAhead: MissionGoAheadSchema,
  settled: z51.array(MissionSettledItemSchema).max(missionSettledLimit)
});

// src/tasks/mission-run/mission-run-store.ts
var MissionRunStorePropsSchema = z52.object({
  env: z52.record(z52.string(), z52.string().optional()).default(() => process.env),
  home: z52.string().default(() => homedir6()),
  flightRulesHome: z52.instanceof(FlightRulesHome).optional()
});
var MissionRunStore = class {
  env;
  home;
  flightRulesHome;
  constructor(props = {}) {
    const parsed = MissionRunStorePropsSchema.parse(props);
    this.env = parsed.env;
    this.home = parsed.home;
    this.flightRulesHome = parsed.flightRulesHome ?? new FlightRulesHome({ env: props.env, home: props.home });
  }
  folder() {
    return this.flightRulesHome.path("missions", "runs");
  }
  read(key) {
    const run2 = this.readFile(this.pathFor(key)) ?? this.readFile(this.legacyPathFor(key));
    return run2 !== void 0 && run2.repositoryRoot === key.repositoryRoot && run2.scope === key.scope && run2.id === key.id ? run2 : void 0;
  }
  write(run2) {
    const valid = MissionRunSchema.parse(run2);
    const folder = this.folder();
    mkdirSync6(folder, { recursive: true, mode: 448 });
    const temp = join12(folder, `.${randomBytes2(6).toString("hex")}.tmp`);
    try {
      writeFileSync6(temp, JSON.stringify(valid, null, 2) + "\n", { mode: 384 });
      renameSync2(temp, this.pathFor(valid));
      rmSync2(this.legacyPathFor(valid), { force: true });
    } catch (error) {
      rmSync2(temp, { force: true });
      throw error;
    }
  }
  remove(key) {
    rmSync2(this.pathFor(key), { force: true });
    rmSync2(this.legacyPathFor(key), { force: true });
  }
  legacyFolder() {
    const stateHome = this.env["XDG_STATE_HOME"];
    const base = stateHome !== void 0 && stateHome !== "" ? stateHome : join12(this.home, ".local", "state");
    return join12(base, "flight-rules", "missions", "runs");
  }
  readFile(file) {
    try {
      const parsed = MissionRunSchema.safeParse(JSON.parse(readFileSync11(file, "utf-8")));
      return parsed.success ? parsed.data : void 0;
    } catch {
      return void 0;
    }
  }
  pathFor(key) {
    return join12(this.folder(), this.fileName(key));
  }
  legacyPathFor(key) {
    return join12(this.legacyFolder(), this.fileName(key));
  }
  fileName(key) {
    const digest = createHash2("sha256").update(JSON.stringify([key.repositoryRoot, key.scope, key.id])).digest("hex");
    return `${digest.slice(0, 32)}.json`;
  }
};

// src/hooks/mission-marker/repository-root-finder.ts
import { execFileSync as execFileSync2 } from "node:child_process";
import { isAbsolute as isAbsolute5 } from "node:path";
import { z as z53 } from "zod";
var GitRepositoryRootFinderPropsSchema = z53.object({
  worktrees: z53.instanceof(WorktreeLocator).default(() => new WorktreeLocator())
});
var GitRepositoryRootFinder = class {
  worktrees;
  constructor(props = {}) {
    this.worktrees = GitRepositoryRootFinderPropsSchema.parse(props).worktrees;
  }
  find(cwd) {
    if (!isAbsolute5(cwd)) return void 0;
    try {
      const root = execFileSync2("git", ["rev-parse", "--show-toplevel"], {
        cwd,
        encoding: "utf-8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 3e3
      }).trim();
      return root === "" ? void 0 : root;
    } catch {
      return void 0;
    }
  }
  /** The main checkout when `cwd` is inside a linked worktree, otherwise the git top level, so every worktree of a repository shares one root. */
  findMain(cwd) {
    if (!isAbsolute5(cwd)) return void 0;
    return this.worktrees.mainCheckoutFor(cwd) ?? this.find(cwd);
  }
};

// src/operations/tracker-read-operations.ts
var propsSchema2 = z54.object({
  getTracker: z54.custom((value) => typeof value === "function"),
  getPrHost: z54.custom((value) => typeof value === "function").optional(),
  getConfig: z54.custom(
    (value) => typeof value === "function"
  ).optional(),
  cwd: z54.string().min(1).default(() => process.cwd()),
  missionRuns: z54.instanceof(MissionRunStore).default(() => new MissionRunStore()),
  repositoryRoots: z54.instanceof(GitRepositoryRootFinder).default(() => new GitRepositoryRootFinder())
});
var sectionNames = [
  "problem-statement",
  "solution",
  "acceptance-criteria",
  "technical-writeup",
  "guided-walkthrough",
  "symptom",
  "environment",
  "steps-to-reproduce",
  "expected-vs-actual",
  "root-cause",
  "fixed-when",
  "evidence",
  "reproduction-notes"
];
var sectionNameSet = new Set(sectionNames);
var sectionName = z54.string().refine(
  (value) => sectionNameSet.has(value),
  `unknown section \u2014 expected one of: ${sectionNames.join(", ")}`
);
var entityInput = z54.strictObject({ id: z54.string().min(1) });
var ticketInput = entityInput.extend({
  section: sectionName.optional()
});
var missionStatusInput = z54.strictObject({
  scope: z54.enum(["epic", "initiative"]),
  id: z54.string().min(1)
});
var bodyValidationResult = z54.object({
  format: z54.enum(["layered-body", "bug-report"]),
  ok: z54.boolean(),
  problems: z54.array(z54.object({ section: z54.string(), message: z54.string() }))
});
var withBodyValidation = { bodyValidation: bodyValidationResult.optional() };
var ticketResult = TicketSchema.extend(withBodyValidation).passthrough();
var epicResult = EpicSchema.extend({
  childIssues: z54.array(ticketResult),
  ...withBodyValidation
}).passthrough();
var initiativeResult = InitiativeSchema.extend({
  epics: z54.array(z54.object({ id: z54.string(), title: z54.string() }).passthrough()),
  ...withBodyValidation
}).passthrough();
var tddResult = TechnicalDesignSchema.passthrough();
var sectionResult = z54.object({
  id: z54.string(),
  section: z54.string(),
  format: z54.enum(["layered-body", "bug-report"]),
  markdown: z54.string().nullable(),
  items: z54.array(z54.object({ text: z54.string(), done: z54.boolean() })).optional()
});
var TrackerReviewPlanSchema = z54.object({
  epic: z54.object({ id: z54.string(), title: z54.string() }).optional(),
  initiative: z54.object({ id: z54.string(), title: z54.string() }).optional(),
  defaultBranch: z54.string(),
  route: z54.enum(["simple", "complex", "incomplete"]),
  reasons: z54.array(z54.string()),
  missing: z54.array(z54.string()),
  blocked: z54.array(
    z54.object({
      ticketId: z54.string(),
      title: z54.string(),
      wave: z54.number(),
      blockedBy: z54.array(z54.string()),
      pr: z54.object({
        number: z54.number(),
        url: z54.string(),
        headRefName: z54.string(),
        baseRefName: z54.string()
      }).nullable()
    })
  ),
  unblocksOnMerge: z54.array(z54.string()),
  crossEpicEdges: z54.array(edgeResult),
  warnings: z54.array(z54.string()),
  cycles: z54.array(z54.string())
});
var DefaultTrackerReadOperations = class {
  props;
  constructor(props) {
    this.props = propsSchema2.parse(props);
  }
  operations() {
    return [
      this.descriptor(
        "ticket-get",
        "Read a ticket and optionally select one body section.",
        ["read", "network"],
        ["ticket", "get"],
        ticketInput,
        z54.union([ticketResult, sectionResult]),
        (input) => this.getTicket(input)
      ),
      this.descriptor(
        "ticket-transitions",
        "List available status transitions for a ticket.",
        ["read", "network"],
        ["ticket", "transitions"],
        entityInput,
        z54.object({ id: z54.string(), transitions: z54.array(z54.string()) }),
        async ({ id }) => ({ id, transitions: await this.props.getTracker().listTransitions(id) })
      ),
      this.descriptor(
        "users-get",
        "List users available for tracker assignment.",
        ["read", "network"],
        ["users", "get"],
        z54.strictObject({}),
        z54.array(TrackerUserSchema.passthrough()),
        () => this.props.getTracker().getUsers()
      ),
      this.descriptor(
        "tdd-get",
        "Read a technical design by its tracker identifier.",
        ["read", "network"],
        ["tdd", "get"],
        entityInput,
        tddResult,
        ({ id }) => this.props.getTracker().getTechnicalDesign(id)
      ),
      this.descriptor(
        "epic-get",
        "Read an epic and its tracker fields.",
        ["read", "network"],
        ["epic", "get"],
        entityInput,
        epicResult,
        ({ id }) => this.getEpic(id)
      ),
      this.descriptor(
        "initiative-get",
        "Read an initiative and its linked epics.",
        ["read", "network"],
        ["initiative", "get"],
        entityInput,
        initiativeResult,
        ({ id }) => this.getInitiative(id)
      ),
      this.descriptor(
        "epic-plan",
        "Plan dependency waves and cross-epic edges for an epic.",
        ["read", "network", "process"],
        ["epic", "plan"],
        entityInput,
        TrackerDependencyPlanSchema,
        ({ id }) => this.planEpic(id)
      ),
      this.descriptor(
        "epic-review-plan",
        "Build the review hand-off for an epic's open pull requests.",
        ["read", "network", "process"],
        ["epic", "review-plan"],
        entityInput,
        TrackerReviewPlanSchema,
        ({ id }) => this.reviewEpic(id)
      ),
      this.descriptor(
        "initiative-plan",
        "Plan dependency waves across every epic in an initiative.",
        ["read", "network", "process"],
        ["initiative", "plan"],
        entityInput,
        TrackerDependencyPlanSchema,
        ({ id }) => this.planInitiative(id)
      ),
      this.descriptor(
        "initiative-review-plan",
        "Build the review hand-off across an initiative's epics.",
        ["read", "network", "process"],
        ["initiative", "review-plan"],
        entityInput,
        TrackerReviewPlanSchema,
        ({ id }) => this.reviewInitiative(id)
      ),
      this.descriptor(
        "mission-status",
        "Classify every ticket of an epic or initiative into the next action for a mission.",
        ["read", "network", "process"],
        ["mission", "status"],
        missionStatusInput,
        MissionStatusSchema,
        (input) => this.missionStatus(input)
      )
    ];
  }
  registry() {
    return new MapOperationRegistry({
      operations: this.operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] })
    });
  }
  descriptor(id, description, effects, path, inputSchema, outputSchema, handler) {
    return {
      id,
      description,
      effects,
      cli: { path, aliases: [] },
      inputSchema,
      outputSchema,
      handler
    };
  }
  async getTicket(input) {
    const ticket = await this.props.getTracker().getTicket(input.id);
    const format = bodyFormatDetector.detect({
      body: ticket.body,
      metadata: ticket.metadata,
      issueType: ticket.issueType
    });
    if (input.section === void 0) {
      return { ...ticket, bodyValidation: bodyValidationGuard.validate(ticket.body, format) };
    }
    return sectionSelector.select(
      input.id,
      blobSectionSource.read({ body: ticket.body, format }),
      input.section
    );
  }
  /** A read reports the body's problems and never fails on them: tickets that predate the formats must still load. */
  async getEpic(id) {
    const epic = await this.props.getTracker().getEpic(id);
    return { ...epic, bodyValidation: this.layeredValidation(epic.body) };
  }
  async getInitiative(id) {
    const initiative = await this.props.getTracker().getInitiative(id);
    return { ...initiative, bodyValidation: this.layeredValidation(initiative.body) };
  }
  layeredValidation(body) {
    return bodyValidationGuard.validate(body, "layered-body");
  }
  async planEpic(id) {
    const { plan, crossEpicEdges, warnings } = await this.loadScope({ scope: "epic", id });
    return { ...plan, crossEpicEdges, warnings };
  }
  async planInitiative(id) {
    const { plan, crossEpicEdges, warnings } = await this.loadScope({ scope: "initiative", id });
    return { ...plan, crossEpicEdges, warnings };
  }
  async missionStatus(input) {
    const { plan, crossEpicEdges, warnings, ...loaded } = await this.loadScope(input);
    const repositoryRoot = this.props.repositoryRoots.findMain(this.props.cwd);
    const run2 = repositoryRoot === void 0 ? void 0 : this.props.missionRuns.read({ repositoryRoot, scope: input.scope, id: input.id });
    return new TrackerMissionStatusReader({
      getTracker: this.props.getTracker,
      ...this.props.getPrHost === void 0 ? {} : { getPrHost: this.props.getPrHost },
      ...this.props.getConfig === void 0 ? {} : { getConfig: this.props.getConfig },
      cwd: this.props.cwd
    }).read({ ...loaded, kind: input.scope, plan: { waves: plan.waves, crossEpicEdges, warnings }, run: run2 ?? null });
  }
  async loadScope(input) {
    const tracker = this.props.getTracker();
    const scoped = input.scope === "epic" ? await this.loadEpicScope(tracker, input.id) : await this.loadInitiativeScope(tracker, input.id);
    const plan = new DependencyPlannerService(this.statusNames()).plan(
      scoped.tickets.map((ticket) => ({
        id: ticket.id,
        status: ticket.status,
        blockedBy: ticket.blockedBy,
        ...input.scope === "initiative" ? { epicId: ticket.epicId } : {}
      }))
    );
    const edges = new CrossEpicEdgeFinder(tracker);
    const crossEpicEdges = await edges.find(scoped.epics);
    return {
      id: input.id,
      title: scoped.title,
      epicOrder: scoped.epics.map((epic) => epic.id),
      tickets: scoped.tickets,
      plan,
      crossEpicEdges,
      warnings: edges.warnings(crossEpicEdges)
    };
  }
  async loadEpicScope(tracker, id) {
    const epic = await tracker.getEpicProgress(id);
    return { title: epic.title, epics: [epic], tickets: this.missionTickets([epic]) };
  }
  async loadInitiativeScope(tracker, id) {
    const initiative = await tracker.getInitiative(id);
    const epics = await Promise.all(initiative.epics.map((epic) => tracker.getEpicProgress(epic.id)));
    return { title: initiative.title, epics, tickets: this.missionTickets(epics) };
  }
  missionTickets(epics) {
    return epics.flatMap(
      (epic) => epic.childIssues.map((ticket) => ({
        id: ticket.id,
        title: ticket.title,
        status: ticket.status,
        epicId: epic.id,
        blockedBy: ticket.blockedBy
      }))
    );
  }
  async reviewEpic(id) {
    const tracker = this.props.getTracker();
    const epic = await tracker.getEpic(id);
    return this.reviewPlan({ epic, epics: [epic] });
  }
  async reviewInitiative(id) {
    const tracker = this.props.getTracker();
    const initiative = await tracker.getInitiative(id);
    const epics = await Promise.all(initiative.epics.map((epic) => tracker.getEpic(epic.id)));
    return this.reviewPlan({ initiative, epics });
  }
  async reviewPlan(input) {
    const tracker = this.props.getTracker();
    const tickets = input.epics.flatMap((epic) => epic.childIssues);
    const plan = new DependencyPlannerService(this.statusNames()).plan(this.plannerTickets(tickets));
    const { inReviewStatus } = this.props.getConfig?.() ?? {};
    const service = new ReviewPlanService();
    const ids = service.inReviewTicketIds(plan, inReviewStatus);
    const host = this.props.getPrHost?.();
    if (host === void 0)
      throw new PullRequestHostUnavailableError(
        "pull request host is unavailable for review planning"
      );
    const pullRequests = ids.length > 0 ? await host.listOpenPullRequestsForTickets(ids) : [];
    const defaultBranch = await host.defaultBranch();
    const result = service.build({ plan, tickets, pullRequests, defaultBranch, inReviewStatus });
    const edges = new CrossEpicEdgeFinder(tracker);
    const crossEpicEdges = await edges.find(input.epics);
    return {
      ...input.epic === void 0 ? {} : { epic: { id: input.epic.id, title: input.epic.title } },
      ...input.initiative === void 0 ? {} : { initiative: input.initiative },
      defaultBranch,
      ...result,
      crossEpicEdges,
      warnings: edges.warnings(crossEpicEdges),
      cycles: plan.cycles
    };
  }
  plannerTickets(tickets) {
    return tickets.map((ticket) => ({
      id: ticket.id,
      status: ticket.status,
      blockedBy: ticket.blockedBy
    }));
  }
  statusNames() {
    const { inProgressStatus, inReviewStatus, verificationStatus, doneStatus } = this.props.getConfig?.() ?? {};
    return { inProgressStatus, inReviewStatus, verificationStatus, doneStatus };
  }
};
var PullRequestHostUnavailableError = class extends Error {
  name = "PullRequestHostUnavailableError";
};

// src/operations/ticket-lifecycle-operations.ts
import { existsSync as existsSync9, realpathSync as realpathSync5, statSync as statSync6 } from "node:fs";
import { isAbsolute as isAbsolute6, relative as relative3, resolve as resolve10 } from "node:path";
import { z as z57 } from "zod";

// src/tasks/ticket-lifecycle/ticket-lifecycle-advancer.ts
import { z as z55 } from "zod";
var propsSchema3 = z55.object({
  tracker: z55.custom(
    (value) => typeof value === "object" && value !== null
  ),
  inProgressStatus: z55.string().min(1).optional(),
  inReviewStatus: z55.string().min(1).optional(),
  verificationStatus: z55.string().min(1).optional(),
  doneStatus: z55.string().min(1).optional()
});
var rank = { todo: 0, "in-progress": 1, "in-review": 2, verification: 3, done: 4 };
var maxMoves = 3;
var TrackerTicketLifecycleAdvancer = class _TrackerTicketLifecycleAdvancer {
  props;
  statuses;
  constructor(props) {
    this.props = propsSchema3.parse(props);
    this.statuses = new TicketStatusClassifier({
      inProgressStatus: this.props.inProgressStatus,
      inReviewStatus: this.props.inReviewStatus,
      verificationStatus: this.props.verificationStatus,
      doneStatus: this.props.doneStatus
    });
  }
  async advance(id, event) {
    const moved = [];
    let from = null;
    const result = (outcome, reason) => ({
      id,
      event,
      outcome: outcome === "unchanged" && moved.length > 0 ? "moved" : outcome,
      from,
      moved,
      reason
    });
    const target = this.targetStep(event);
    const floor = Math.min(rank[target.stage], rank.verification);
    if (target.stage !== "done" && target.status === void 0) return result("failed", `${this.configKey(target.stage)} is not configured`);
    for (let attempt = 0; attempt <= maxMoves; attempt += 1) {
      let status;
      try {
        status = await this.props.tracker.getTicketStatus(id);
      } catch (error) {
        return result("failed", `could not read the ticket's status: ${_TrackerTicketLifecycleAdvancer.describe(error)}`);
      }
      from ??= status;
      if (!this.statuses.isRecognized(status)) return result("failed", `status "${status}" is not one flight-rules knows, so it will not guess where the ticket belongs; move it by hand`);
      const current = rank[this.statuses.stage(status)];
      if (current >= floor) return result("unchanged", moved.length > 0 ? null : `already at or past ${current >= rank.verification ? "verification" : target.stage}`);
      if (attempt === maxMoves) break;
      let available;
      try {
        available = await this.props.tracker.listTransitions(id);
      } catch (error) {
        return result("failed", `could not list transitions: ${_TrackerTicketLifecycleAdvancer.describe(error)}`);
      }
      const next = this.nextStatus(target, current, available);
      if (next === void 0) return result("failed", `no transition from "${status}" reaches ${target.stage} (available: ${available.join(", ") || "none"})`);
      try {
        const latest = await this.props.tracker.getTicketStatus(id);
        if (latest !== status) continue;
        await this.props.tracker.transitionTicket(id, next);
      } catch (error) {
        return result("failed", `could not move to "${next}": ${_TrackerTicketLifecycleAdvancer.describe(error)}`);
      }
      moved.push(next);
    }
    return result("failed", `still short of ${target.stage} after ${maxMoves} moves`);
  }
  /** The target when the workflow offers it, else the furthest configured status in between that it offers, else the configured target to try directly. */
  nextStatus(target, current, available) {
    const offered = (status) => status === void 0 ? void 0 : available.find((candidate) => this.statuses.normalize(candidate) === this.statuses.normalize(status));
    const targetStatus = target.status ?? this.props.doneStatus ?? available.find((status) => this.statuses.stage(status) === "done");
    const direct = offered(targetStatus);
    if (direct !== void 0) return direct;
    const between = [
      { stage: "in-progress", status: this.props.inProgressStatus },
      { stage: "in-review", status: this.props.inReviewStatus }
    ];
    const intermediate = between.filter((step) => rank[step.stage] > current && rank[step.stage] < rank[target.stage]).map((step) => offered(step.status)).filter((status) => status !== void 0).pop();
    return intermediate ?? targetStatus;
  }
  targetStep(event) {
    if (event === "started") return { stage: "in-progress", status: this.props.inProgressStatus };
    if (event === "pr-opened") return { stage: "in-review", status: this.props.inReviewStatus };
    return this.props.verificationStatus === void 0 ? { stage: "done", status: this.props.doneStatus } : { stage: "verification", status: this.props.verificationStatus };
  }
  configKey(stage) {
    if (stage === "in-progress") return "inProgressStatus";
    if (stage === "in-review") return "inReviewStatus";
    return "verificationStatus";
  }
  static fromConfig(tracker, config) {
    return new _TrackerTicketLifecycleAdvancer({
      tracker,
      inProgressStatus: config.inProgressStatus,
      inReviewStatus: config.inReviewStatus,
      verificationStatus: config.verificationStatus,
      doneStatus: config.doneStatus
    });
  }
  /** The failed result for an advancer that threw, so callers that guard a call build it the same way. */
  static failed(id, event, error) {
    return { id, event, outcome: "failed", from: null, moved: [], reason: _TrackerTicketLifecycleAdvancer.describe(error) };
  }
  static describe(error) {
    return error instanceof Error ? error.message : String(error);
  }
};

// src/tasks/ticket-lifecycle/ticket-lifecycle.schema.ts
import { z as z56 } from "zod";
var TicketLifecycleEventSchema = z56.enum(["started", "pr-opened", "merged"]);
var TicketAdvanceResultSchema = z56.object({
  id: z56.string(),
  event: TicketLifecycleEventSchema,
  outcome: z56.enum(["moved", "unchanged", "failed"]),
  from: z56.string().nullable().describe("The status read before any move; null when it could not be read."),
  moved: z56.array(z56.string()).describe("Statuses the ticket was moved through, in order."),
  reason: z56.string().nullable().describe("Why nothing moved, or why a move failed.")
});

// src/operations/ticket-lifecycle-operations.ts
var propsSchema4 = z57.object({
  getTracker: z57.custom((value) => typeof value === "function"),
  getConfig: z57.custom(
    (value) => typeof value === "function"
  ).optional(),
  cwd: z57.string().min(1),
  trustedRoots: z57.array(z57.string().min(1)).default([])
});
var idSchema = z57.string().min(1);
var blockInput = z57.object({ ticketId: idSchema, blockerId: idSchema, reason: z57.string().optional() }).strict();
var ticketPairInput = z57.object({ ticketId: idSchema, blockerId: idSchema }).strict();
var statusInput = z57.object({ id: idSchema, status: z57.string().min(1) }).strict();
var advanceInput = z57.object({ id: idSchema, event: TicketLifecycleEventSchema }).strict();
var commentInput = z57.object({
  id: idSchema,
  body: z57.string(),
  attach: z57.array(z57.string().min(1)).default([])
}).strict();
var labelInput = z57.object({
  id: idSchema,
  add: z57.array(z57.string()).default([]),
  remove: z57.array(z57.string()).default([])
}).strict().refine((input) => input.add.length > 0 || input.remove.length > 0, {
  message: "ticket label needs at least one --add or --remove"
});
var blockResult = z57.object({
  ticketId: idSchema,
  blockerId: idSchema,
  ticketEpic: idSchema.nullable(),
  blockerEpic: idSchema.nullable(),
  crossEpic: z57.boolean(),
  reasonRecorded: z57.boolean(),
  warnings: z57.array(z57.string())
});
var blockPartial = z57.object({
  ticketId: idSchema,
  blockerId: idSchema,
  completedSteps: z57.array(z57.string())
});
var ticketPairResult = z57.object({ ticketId: idSchema, blockerId: idSchema });
var statusResult = z57.object({ id: idSchema, status: z57.string() });
var commentPartial = z57.object({
  id: idSchema,
  attachments: z57.array(
    AttachmentSchema.extend({ path: z57.string(), caption: z57.string(), referenced: z57.boolean() })
  ),
  body: z57.string(),
  completedSteps: z57.array(z57.string())
});
var commentResult = z57.union([CommentSchema, commentPartial]);
var labelResult = z57.object({
  id: idSchema,
  added: z57.array(z57.string()),
  removed: z57.array(z57.string())
});
var labelPartial = z57.object({
  id: idSchema,
  added: z57.array(z57.string()),
  removed: z57.array(z57.string()),
  requestedAdd: z57.array(z57.string()),
  requestedRemove: z57.array(z57.string()),
  completedSteps: z57.array(z57.string())
});
var DefaultTicketLifecycleOperations = class {
  props;
  roots;
  constructor(props) {
    this.props = propsSchema4.parse(props);
    const roots = this.props.trustedRoots.length === 0 ? [this.props.cwd] : this.props.trustedRoots;
    this.roots = [...new Set(roots.map((root) => realpathSync5(root)))];
  }
  operations() {
    return [
      this.descriptor(
        "ticket-block",
        "Block a ticket with an epic-boundary justification when needed.",
        ["write", "network"],
        ["ticket", "block"],
        blockInput,
        z57.union([blockResult, blockPartial]),
        (input) => this.block(input)
      ),
      this.descriptor(
        "ticket-unblock",
        "Remove a blocked-by relationship from a ticket.",
        ["write", "network"],
        ["ticket", "unblock"],
        ticketPairInput,
        ticketPairResult,
        (input) => this.unblock(input)
      ),
      this.descriptor(
        "ticket-status",
        "Transition a ticket to a supported tracker status.",
        ["write", "network"],
        ["ticket", "status"],
        statusInput,
        statusResult,
        (input) => this.transition(input)
      ),
      this.descriptor(
        "ticket-advance",
        "Move a ticket forward to the configured status for a lifecycle event, never backward.",
        ["write", "network"],
        ["ticket", "advance"],
        advanceInput,
        TicketAdvanceResultSchema,
        (input) => this.advance(input)
      ),
      this.descriptor(
        "ticket-comment",
        "Add a ticket comment with trusted evidence attachments.",
        ["write", "network"],
        ["ticket", "comment"],
        commentInput,
        commentResult,
        (input) => this.comment(input)
      ),
      this.descriptor(
        "ticket-label",
        "Remove and add ticket labels in safe order.",
        ["write", "network"],
        ["ticket", "label"],
        labelInput,
        z57.union([labelPartial, labelResult]),
        (input) => this.updateLabels(input)
      )
    ];
  }
  descriptor(id, description, effects, path, inputSchema, outputSchema, handler) {
    return {
      id,
      description,
      effects,
      cli: { path, aliases: [] },
      inputSchema,
      outputSchema,
      handler
    };
  }
  async block(input) {
    const completedSteps = [];
    const tracker = this.props.getTracker();
    const observed = {
      getTicketEpicId: (ticketId) => tracker.getTicketEpicId(ticketId),
      blockTicket: async (ticketId, blockerId) => {
        await tracker.blockTicket(ticketId, blockerId);
        completedSteps.push("blocked-by-linked");
      },
      getTicket: (ticketId) => tracker.getTicket(ticketId),
      addComment: async (ticketId, body) => {
        const result = await tracker.addComment(ticketId, body);
        completedSteps.push("reason-commented");
        return result;
      },
      updateTicketMetadata: async (ticketId, patch) => {
        await tracker.updateTicketMetadata(ticketId, patch);
        completedSteps.push("reason-recorded");
      }
    };
    try {
      const outcome = await new EpicBoundaryGuard(observed).block(input);
      return {
        ticketId: input.ticketId,
        blockerId: input.blockerId,
        ...outcome
      };
    } catch (error) {
      if (completedSteps.length === 0) throw error;
      return {
        status: "partial",
        data: {
          ticketId: input.ticketId,
          blockerId: input.blockerId,
          completedSteps
        },
        error: {
          name: error instanceof Error ? error.name : "Error",
          message: error instanceof Error ? error.message : String(error)
        }
      };
    }
  }
  async unblock(input) {
    await this.props.getTracker().unblockTicket(input.ticketId, input.blockerId);
    return input;
  }
  async transition(input) {
    await this.props.getTracker().transitionTicket(input.id, input.status);
    return input;
  }
  async advance(input) {
    const result = await TrackerTicketLifecycleAdvancer.fromConfig(
      this.props.getTracker(),
      this.props.getConfig?.() ?? {}
    ).advance(input.id, input.event);
    if (result.outcome !== "failed") return result;
    return {
      status: "partial",
      data: result,
      error: { name: "TicketAdvanceFailed", message: result.reason ?? "ticket advance failed" }
    };
  }
  async comment(input) {
    const tracker = this.props.getTracker();
    const safeSpecs = input.attach.map((spec) => {
      const parsed = AttachmentSpecSchema.parse(spec);
      return `${this.trustedFilePath(parsed.path)}#${parsed.caption}`;
    });
    const evidence = new TrackerEvidenceService({ tracker });
    let body = input.body;
    let attachments = [];
    if (safeSpecs.length > 0) {
      try {
        const attached = await evidence.attach({ ticketId: input.id, body, specs: safeSpecs });
        body = attached.body;
        attachments = attached.attachments;
      } catch (error) {
        if (!(error instanceof EvidenceUploadFailure) || error.attachments.length === 0)
          throw error;
        const rewritten = evidence.prepareBody({
          body,
          specs: error.attachments.map((attachment) => `${attachment.path}#${attachment.caption}`)
        });
        return {
          status: "partial",
          data: {
            id: input.id,
            attachments: error.attachments,
            body: rewritten,
            completedSteps: error.attachments.map(
              (attachment) => `attachment-uploaded:${attachment.id}`
            )
          },
          error: {
            name: error.cause instanceof Error ? error.cause.name : "Error",
            message: error.cause instanceof Error ? error.cause.message : String(error.cause)
          }
        };
      }
    }
    try {
      return await tracker.addComment(input.id, body);
    } catch (error) {
      if (attachments.length === 0) throw error;
      return {
        status: "partial",
        data: {
          id: input.id,
          attachments,
          body,
          completedSteps: [
            "attachments-uploaded",
            ...attachments.map((attachment) => `attachment-uploaded:${attachment.id}`)
          ]
        },
        error: {
          name: error instanceof Error ? error.name : "Error",
          message: error instanceof Error ? error.message : String(error)
        }
      };
    }
  }
  async updateLabels(input) {
    const tracker = this.props.getTracker();
    const completedSteps = [];
    const added = [];
    const removed = [];
    try {
      for (const label of input.remove) {
        await tracker.removeLabel(input.id, label);
        removed.push(label);
        completedSteps.push(`removed:${label}`);
      }
      for (const label of input.add) {
        await tracker.addLabel(input.id, label);
        added.push(label);
        completedSteps.push(`added:${label}`);
      }
      return { id: input.id, added: input.add, removed: input.remove };
    } catch (error) {
      if (completedSteps.length === 0) throw error;
      return {
        status: "partial",
        data: {
          id: input.id,
          added,
          removed,
          requestedAdd: input.add,
          requestedRemove: input.remove,
          completedSteps
        },
        error: {
          name: error instanceof Error ? error.name : "Error",
          message: error instanceof Error ? error.message : String(error)
        }
      };
    }
  }
  trustedFilePath(path) {
    const absolute = isAbsolute6(path) ? path : resolve10(this.props.cwd, path);
    if (!existsSync9(absolute)) throw new Error(`Attachment file does not exist: ${path}`);
    const realPath = realpathSync5(absolute);
    const stat2 = statSync6(realPath);
    const contained = this.roots.some((root) => {
      const fromRoot = relative3(root, realPath);
      return fromRoot === "" || !fromRoot.startsWith("..") && !isAbsolute6(fromRoot);
    });
    if (!contained || !stat2.isFile())
      throw new Error(`Attachment file is outside trusted roots: ${path}`);
    return realPath;
  }
};

// src/operations/tracker-entity-operations.ts
var labelListSchema = z58.array(z58.string()).transform((labels) => [...new Set(labels.map((label) => label.trim()).filter(Boolean))]);
var labelsSchema = labelListSchema.default([]);
var createEpicInput = z58.object({
  ...CreateEpicInputSchema.shape,
  labels: labelsSchema,
  allowLocalPaths: z58.boolean().default(false),
  skipBodyValidation: z58.boolean().default(false)
}).strict();
var updateEpicInput = z58.object({
  ...UpdateEpicInputSchema.shape,
  labels: labelListSchema.optional(),
  allowLocalPaths: z58.boolean().default(false),
  skipBodyValidation: z58.boolean().default(false)
}).strict();
var createInitiativeInput = CreateInitiativeInputSchema.extend({
  allowLocalPaths: z58.boolean().default(false),
  skipBodyValidation: z58.boolean().default(false)
}).strict();
var updateInitiativeInput = UpdateInitiativeInputSchema.extend({
  allowLocalPaths: z58.boolean().default(false),
  skipBodyValidation: z58.boolean().default(false)
}).strict();
var createTicketInput = z58.object({
  ...CreateTicketInputSchema.shape,
  labels: labelsSchema,
  kindInferred: z58.never().optional(),
  allowLocalPaths: z58.boolean().default(false),
  skipBodyValidation: z58.boolean().default(false)
}).strict();
var updateTicketInput = z58.object({
  ...UpdateTicketInputSchema.shape,
  labels: labelListSchema.optional(),
  allowLocalPaths: z58.boolean().default(false),
  skipBodyValidation: z58.boolean().default(false),
  attach: z58.array(z58.string().min(1)).default([])
}).strict();
var createTddInput = CreateTechnicalDesignInputSchema.extend({
  allowLocalPaths: z58.boolean().default(false),
  attach: z58.array(z58.string().min(1)).default([])
}).strict();
var updateTddInput = UpdateTechnicalDesignInputSchema.extend({
  allowLocalPaths: z58.boolean().default(false),
  attach: z58.array(z58.string().min(1)).default([])
}).strict();
var entityId = z58.string().min(1);
var commentTddInput = z58.object({ id: entityId, body: z58.string(), allowLocalPaths: z58.boolean().default(false) }).strict();
var linkInput = z58.object({ epicId: entityId, initiativeId: entityId }).strict();
var partialTicketEdit = z58.object({
  id: entityId,
  attachments: z58.array(AttachmentSchema),
  body: z58.string()
});
var ticketEditResult = z58.union([TicketSchema, partialTicketEdit]);
var partialTicketCreate = z58.object({ id: entityId, title: z58.string() });
var ticketCreateResult = z58.union([TicketSchema, partialTicketCreate]);
var partialEntityWrite = z58.object({
  id: entityId,
  title: z58.string().optional(),
  body: z58.string().optional()
});
var partialTddCreate = z58.object({ id: entityId, epicId: entityId, body: z58.string() });
var propsSchema5 = z58.object({
  getTracker: z58.custom((value) => typeof value === "function"),
  getPrHost: z58.custom((value) => typeof value === "function").optional(),
  getConfig: z58.custom(
    (value) => typeof value === "function"
  ).optional(),
  cwd: z58.string().min(1),
  trustedRoots: z58.array(z58.string().min(1)).default([])
});
var DefaultTrackerEntityOperations = class {
  props;
  roots;
  constructor(props) {
    this.props = propsSchema5.parse(props);
    const roots = this.props.trustedRoots.length === 0 ? [this.props.cwd] : this.props.trustedRoots;
    this.roots = [...new Set(roots.map((root) => realpathSync6(root)))];
  }
  operations() {
    return [
      ...new DefaultTrackerReadOperations({
        getTracker: this.props.getTracker,
        ...this.props.getPrHost === void 0 ? {} : { getPrHost: this.props.getPrHost },
        ...this.props.getConfig === void 0 ? {} : { getConfig: this.props.getConfig },
        cwd: this.props.cwd
      }).operations(),
      ...new DefaultTicketLifecycleOperations({
        getTracker: this.props.getTracker,
        ...this.props.getConfig === void 0 ? {} : { getConfig: this.props.getConfig },
        cwd: this.props.cwd,
        trustedRoots: this.props.trustedRoots
      }).operations(),
      this.descriptor(
        "epic-create",
        "Create an epic with portable context and labels.",
        ["write", "network"],
        ["epic", "create"],
        createEpicInput,
        z58.union([EpicSchema, partialEntityWrite]),
        (input) => this.createEpic(input)
      ),
      this.descriptor(
        "epic-edit",
        "Update an epic description, title, or labels.",
        ["write", "network"],
        ["epic", "edit"],
        z58.object({ id: entityId, ...updateEpicInput.shape }).strict(),
        z58.union([EpicSchema, partialEntityWrite]),
        ({ id, ...input }) => this.editEpic(id, input)
      ),
      this.descriptor(
        "epic-link-initiative",
        "Link an epic to an initiative.",
        ["write", "network"],
        ["epic", "link-initiative"],
        linkInput,
        z58.object({ epicId: entityId, initiativeId: entityId }),
        async ({ epicId, initiativeId }) => {
          await this.props.getTracker().linkEpicToInitiative(epicId, initiativeId);
          return { epicId, initiativeId };
        }
      ),
      this.descriptor(
        "initiative-create",
        "Create an initiative with portable context.",
        ["write", "network"],
        ["initiative", "create"],
        createInitiativeInput,
        z58.union([InitiativeSchema, partialEntityWrite]),
        (input) => this.createInitiative(input)
      ),
      this.descriptor(
        "initiative-edit",
        "Update an initiative description or title.",
        ["write", "network"],
        ["initiative", "edit"],
        z58.object({ id: entityId, ...updateInitiativeInput.shape }).strict(),
        z58.union([InitiativeSchema, partialEntityWrite]),
        ({ id, ...input }) => this.editInitiative(id, input)
      ),
      this.descriptor(
        "ticket-create",
        "Create a ticket with its parent, labels, and assignee.",
        ["write", "network"],
        ["ticket", "create"],
        createTicketInput,
        ticketCreateResult,
        (input) => this.createTicket(input)
      ),
      this.descriptor(
        "ticket-edit",
        "Update a ticket and attach local evidence files.",
        ["write", "network"],
        ["ticket", "edit"],
        z58.object({ id: entityId, ...updateTicketInput.shape }).strict(),
        ticketEditResult,
        ({ id, ...input }) => this.editTicket(id, input)
      ),
      this.descriptor(
        "tdd-create",
        "Create a technical design under its parent epic.",
        ["write", "network"],
        ["tdd", "create"],
        createTddInput,
        z58.union([TechnicalDesignSchema, partialTddCreate]),
        (input) => this.createTdd(input)
      ),
      this.descriptor(
        "tdd-comment",
        "Post a comment on a technical design.",
        ["write", "network"],
        ["tdd", "comment"],
        commentTddInput,
        CommentSchema,
        (input) => this.commentOnTdd(input)
      ),
      this.descriptor(
        "tdd-edit",
        "Update a technical design's title and/or body.",
        ["write", "network"],
        ["tdd", "edit"],
        z58.object({ id: entityId, ...updateTddInput.shape }).strict(),
        z58.union([TechnicalDesignSchema, partialEntityWrite]),
        ({ id, ...input }) => this.editTdd(id, input)
      )
    ];
  }
  registry(policy) {
    return new MapOperationRegistry({
      operations: this.operations(),
      policy: policy ?? new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] })
    });
  }
  descriptor(id, description, effects, path, inputSchema, outputSchema, handler) {
    return {
      id,
      description,
      effects,
      cli: { path, aliases: [] },
      inputSchema,
      outputSchema,
      handler
    };
  }
  async createEpic(input) {
    this.assertPortable(input.body, input.allowLocalPaths);
    this.assertBodyFormat(input.body, input.skipBodyValidation);
    const fields2 = CreateEpicInputSchema.parse(input);
    try {
      return await this.props.getTracker().createEpic(fields2);
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return {
        status: "partial",
        data: { id: error.id, title: fields2.title, body: fields2.body },
        error: { name: error.name, message: error.message }
      };
    }
  }
  async editEpic(id, input) {
    this.assertPortable(input.body, input.allowLocalPaths);
    this.assertBodyFormat(input.body, input.skipBodyValidation);
    const fields2 = UpdateEpicInputSchema.parse(input);
    try {
      return await this.props.getTracker().updateEpicDescription(id, fields2);
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return {
        status: "partial",
        data: {
          id,
          ...fields2.title === void 0 ? {} : { title: fields2.title },
          body: fields2.body
        },
        error: { name: error.name, message: error.message }
      };
    }
  }
  async createInitiative(input) {
    this.assertPortable(input.body, input.allowLocalPaths);
    this.assertBodyFormat(input.body, input.skipBodyValidation);
    const fields2 = CreateInitiativeInputSchema.parse(input);
    try {
      return await this.props.getTracker().createInitiative(fields2);
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return {
        status: "partial",
        data: { id: error.id, title: fields2.title, body: fields2.body },
        error: { name: error.name, message: error.message }
      };
    }
  }
  async editInitiative(id, input) {
    this.assertPortable(input.body, input.allowLocalPaths);
    this.assertBodyFormat(input.body, input.skipBodyValidation);
    const fields2 = UpdateInitiativeInputSchema.parse(input);
    try {
      return await this.props.getTracker().updateInitiativeDescription(id, fields2);
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return {
        status: "partial",
        data: {
          id,
          ...fields2.title === void 0 ? {} : { title: fields2.title },
          body: fields2.body
        },
        error: { name: error.name, message: error.message }
      };
    }
  }
  /** A malformed block yields undefined because body validation reports it separately. */
  llmContextKind(body) {
    try {
      return new BodyMetadataService().parse(body).kind;
    } catch {
      return void 0;
    }
  }
  async createTicket(input) {
    this.assertPortable(input.body, input.allowLocalPaths);
    const blockKind = this.llmContextKind(input.body);
    if (input.kind !== void 0 && input.metadata?.kind !== void 0 && input.metadata.kind !== input.kind) {
      throw new TicketKindConflictError(
        `kind "${input.kind}" conflicts with metadata.kind "${input.metadata.kind}"`
      );
    }
    if (input.kind !== void 0 && blockKind !== void 0 && blockKind !== input.kind) {
      throw new TicketKindConflictError(
        `kind "${input.kind}" conflicts with the body's LLM Context kind "${blockKind}"`
      );
    }
    if (input.metadata?.kind !== void 0 && blockKind !== void 0 && input.metadata.kind !== blockKind) {
      throw new TicketKindConflictError(
        `metadata.kind "${input.metadata.kind}" conflicts with the body's LLM Context kind "${blockKind}"`
      );
    }
    const headingKind = bodyFormatDetector.detect({ body: input.body, metadata: {} }) === "bug-report" ? "bug" : void 0;
    const kind = input.kind ?? input.metadata?.kind ?? blockKind ?? headingKind;
    const metadata = kind === void 0 ? input.metadata : { ...input.metadata, kind };
    this.assertBodyFormat(
      input.body,
      input.skipBodyValidation,
      this.ticketBodyFormat({ body: input.body, metadata: metadata ?? {} })
    );
    const fields2 = CreateTicketInputSchema.parse({
      ...input,
      ...kind === void 0 ? {} : { kind },
      ...kind !== void 0 && input.kind === void 0 ? { kindInferred: true } : {},
      ...metadata === void 0 ? {} : { metadata }
    });
    try {
      return await this.props.getTracker().createTicket(fields2);
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return {
        status: "partial",
        data: { id: error.id, title: fields2.title },
        error: { name: error.name, message: error.message }
      };
    }
  }
  async editTicket(id, input) {
    if (!input.skipBodyValidation) {
      const stored = await this.props.getTracker().getTicketFormatSignals(id);
      const isBug = stored.issueType.toLowerCase() === "bug";
      this.assertBodyFormat(
        input.body,
        false,
        this.ticketBodyFormat({
          body: input.body,
          metadata: stored.metadata,
          ...isBug ? { issueType: stored.issueType } : {}
        })
      );
    }
    const specs = input.attach;
    const safeSpecs = specs.map((spec) => {
      const parsed = AttachmentSpecSchema.parse(spec);
      return `${this.trustedFilePath(parsed.path)}#${parsed.caption}`;
    });
    const tracker = this.props.getTracker();
    const evidence = new TrackerEvidenceService({ tracker });
    let body = input.body;
    let attachments = [];
    if (safeSpecs.length > 0) {
      body = evidence.prepareBody({ body, specs: safeSpecs });
      this.assertPortable(body, input.allowLocalPaths);
      try {
        const result = await evidence.attach({
          ticketId: id,
          body: input.body,
          specs: safeSpecs
        });
        body = result.body;
        attachments = result.attachments;
      } catch (error) {
        if (!(error instanceof EvidenceUploadFailure) || error.attachments.length === 0) {
          if (error instanceof EvidenceUploadFailure) throw error.cause;
          throw error;
        }
        return {
          status: "partial",
          data: { id, attachments: error.attachments, body: input.body },
          error: {
            name: error.cause instanceof Error ? error.cause.name : "Error",
            message: error.cause instanceof Error ? error.cause.message : String(error.cause)
          }
        };
      }
    } else {
      this.assertPortable(body, input.allowLocalPaths);
    }
    try {
      const fields2 = UpdateTicketInputSchema.parse(input);
      return await tracker.updateTicketDescription(id, { ...fields2, body });
    } catch (error) {
      if (attachments.length === 0 && !TaskTrackerPartialWriteError.isPartialWrite(error))
        throw error;
      return {
        status: "partial",
        data: { id, attachments, body },
        error: {
          name: error instanceof Error ? error.name : "Error",
          message: error instanceof Error ? error.message : String(error)
        }
      };
    }
  }
  async createTdd(input) {
    const { allowLocalPaths, attach, ...rest } = input;
    const fields2 = CreateTechnicalDesignInputSchema.parse(rest);
    const tracker = this.props.getTracker();
    if (attach.length === 0) {
      this.assertPortable(fields2.body, allowLocalPaths);
      try {
        return await tracker.createTechnicalDesign(fields2);
      } catch (error) {
        return this.partialTddCreate(error, fields2);
      }
    }
    tracker.assertTechnicalDesignAttachments();
    const specs = this.trustedSpecs(attach);
    const evidence = new TrackerEvidenceService({
      tracker: new TechnicalDesignAttachmentUploader({ tracker })
    });
    const prepared = evidence.prepareBody({ body: fields2.body, specs });
    this.assertPortable(prepared, allowLocalPaths);
    let id;
    try {
      const created = await tracker.createTechnicalDesign({ ...fields2, body: prepared });
      id = created.id;
      const uploaded = await evidence.attach({ ticketId: id, body: fields2.body, specs });
      return await tracker.updateTechnicalDesign(
        id,
        { body: uploaded.body },
        { uploaded: uploaded.attachments }
      );
    } catch (error) {
      const cause = error instanceof EvidenceUploadFailure ? error.cause : error;
      if (id === void 0) return this.partialTddCreate(cause, fields2);
      return {
        status: "partial",
        data: { id, epicId: fields2.epicId, body: fields2.body },
        error: {
          name: cause instanceof Error ? cause.name : "Error",
          message: cause instanceof Error ? cause.message : String(cause)
        }
      };
    }
  }
  partialTddCreate(error, fields2) {
    if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
    return {
      status: "partial",
      data: { id: error.id, epicId: fields2.epicId, body: fields2.body },
      error: { name: error.name, message: error.message }
    };
  }
  trustedSpecs(attach) {
    return attach.map((spec) => {
      const parsed = AttachmentSpecSchema.parse(spec);
      return `${this.trustedFilePath(parsed.path)}#${parsed.caption}`;
    });
  }
  async commentOnTdd(input) {
    this.assertPortable(input.body, input.allowLocalPaths);
    return this.props.getTracker().addTechnicalDesignComment(input.id, input.body);
  }
  async editTdd(id, input) {
    const { allowLocalPaths, attach, ...rest } = input;
    if (rest.body === void 0 && rest.title === void 0) {
      throw new Error("tdd edit needs a new title, a new body, or both");
    }
    if (attach.length > 0 && rest.body === void 0) {
      throw new Error("tdd edit --attach needs a new body to reference the attached files");
    }
    let fields2 = UpdateTechnicalDesignInputSchema.parse(rest);
    const tracker = this.props.getTracker();
    if (fields2.body === void 0) {
      return this.updateTdd(id, fields2);
    }
    if (attach.length === 0) {
      this.assertPortable(fields2.body, allowLocalPaths);
      return this.updateTdd(id, fields2);
    }
    tracker.assertTechnicalDesignAttachments();
    const specs = this.trustedSpecs(attach);
    const evidence = new TrackerEvidenceService({
      tracker: new TechnicalDesignAttachmentUploader({ tracker })
    });
    this.assertPortable(evidence.prepareBody({ body: fields2.body, specs }), allowLocalPaths);
    let uploadedAttachments;
    try {
      const uploaded = await evidence.attach({ ticketId: id, body: fields2.body, specs });
      fields2 = { ...fields2, body: uploaded.body };
      uploadedAttachments = uploaded.attachments;
    } catch (error) {
      if (!(error instanceof EvidenceUploadFailure)) throw error;
      if (error.attachments.length === 0) throw error.cause;
      return this.partialTddEdit(id, fields2, error.cause);
    }
    try {
      return await this.props.getTracker().updateTechnicalDesign(id, fields2, {
        ...uploadedAttachments === void 0 ? {} : { uploaded: uploadedAttachments }
      });
    } catch (error) {
      return this.partialTddEdit(id, fields2, error);
    }
  }
  async updateTdd(id, fields2) {
    try {
      return await this.props.getTracker().updateTechnicalDesign(id, fields2);
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return this.partialTddEdit(id, fields2, error);
    }
  }
  partialTddEdit(id, fields2, cause) {
    return {
      status: "partial",
      data: {
        id,
        ...fields2.title === void 0 ? {} : { title: fields2.title },
        ...fields2.body === void 0 ? {} : { body: fields2.body }
      },
      error: {
        name: cause instanceof Error ? cause.name : "Error",
        message: cause instanceof Error ? cause.message : String(cause)
      }
    };
  }
  /**
   * Epics and initiatives are layered bodies; a ticket's format follows its metadata kind,
   * then a Bug issue type, then a leading `## Symptom`.
   */
  ticketBodyFormat(signals) {
    return bodyFormatDetector.detect(signals);
  }
  assertBodyFormat(body, skipBodyValidation = false, format = "layered-body") {
    bodyValidationGuard.assertValid(body, { format, skipBodyValidation });
  }
  assertPortable(body, allowLocalPaths = false) {
    portableContextGuard.assertPortable(body, { allowLocalPaths });
  }
  trustedFilePath(path) {
    const absolute = isAbsolute7(path) ? path : resolve11(this.props.cwd, path);
    if (!existsSync10(absolute)) throw new Error(`Attachment file does not exist: ${path}`);
    const realPath = realpathSync6(absolute);
    const stat2 = statSync7(realPath);
    const contained = this.roots.some((root) => {
      const fromRoot = relative4(root, realPath);
      return fromRoot === "" || !fromRoot.startsWith("..") && !isAbsolute7(fromRoot);
    });
    if (!contained || !stat2.isFile())
      throw new Error(`Attachment file is outside trusted roots: ${path}`);
    return realPath;
  }
};

// src/operations/repository-operations.ts
import { z as z60 } from "zod";

// src/git/clone-locator/clone-locator.schema.ts
import { z as z59 } from "zod";
var CloneLocationSchema = z59.object({
  repository: z59.string().describe("The owner/repo that was looked up"),
  status: z59.enum(["found", "missing", "ambiguous"]).describe("found: exactly one clone; missing: none; ambiguous: several clones, or a configured path that is not a clone of the repository"),
  paths: z59.array(z59.string()).describe("Absolute paths of the matching clones, or the configured path that did not match"),
  reason: z59.string().optional().describe("Why a configured path was not trusted")
});

// src/operations/repository-operations.ts
var RepositoryLocateInputSchema = z60.object({ repository: RepositorySlugSchema }).strict();
var PropsSchema5 = z60.object({
  getCloneLocator: z60.custom((value) => typeof value === "function")
});
var DefaultRepositoryOperations = class {
  props;
  constructor(props) {
    this.props = PropsSchema5.parse(props);
  }
  operations() {
    const locate = {
      id: "repository-locate",
      description: "Find the local main checkout of an owner/repo: found, missing, or ambiguous with the matching paths.",
      effects: ["read"],
      cli: { path: ["repository", "locate"], aliases: [] },
      inputSchema: RepositoryLocateInputSchema,
      outputSchema: CloneLocationSchema,
      handler: (input) => this.props.getCloneLocator().locate(input.repository)
    };
    return [locate];
  }
};

// src/git/clone-locator/directory-scan-clone-locator.ts
import { readFile as readFile2, readdir } from "node:fs/promises";
import { homedir as homedir7 } from "node:os";
import { join as join13, resolve as resolve12 } from "node:path";
import { z as z61 } from "zod";
var maxDepth = 4;
var skippedDirectories = /* @__PURE__ */ new Set(["node_modules", ".cleanup-backups"]);
var originSection = /^\s*\[\s*remote\s+"origin"\s*\]/;
var anySection = /^\s*\[/;
var urlLine = /^\s*url\s*=\s*(.+?)\s*$/;
var PropsSchema6 = z61.object({
  roots: z61.array(z61.string().min(1)).default(["Developer"]).describe("Directories scanned for clones; a leading tilde and relative paths resolve against home"),
  repositories: z61.record(RepositorySlugSchema, z61.string().min(1)).default({}).describe("Explicit owner/repo to clone path entries; they win over the scan"),
  home: z61.string().min(1).default(homedir7).describe("The developer's home directory")
});
var DirectoryScanCloneLocator = class {
  props;
  index;
  constructor(props = {}) {
    this.props = PropsSchema6.parse(props);
  }
  async locate(repository) {
    const slug = RepositorySlugSchema.parse(repository.trim());
    const key = slug.toLowerCase();
    const configured = Object.entries(this.props.repositories).find(([name]) => name.toLowerCase() === key);
    if (configured !== void 0) return this.checkConfigured(slug, key, this.resolveHomePath(configured[1]));
    const paths = (await this.scannedClones()).get(key) ?? [];
    if (paths.length === 0) return { repository: slug, status: "missing", paths: [] };
    if (paths.length === 1) return { repository: slug, status: "found", paths };
    return { repository: slug, status: "ambiguous", paths };
  }
  async checkConfigured(slug, key, path) {
    const origin = await this.originOf(path);
    if (origin === key) return { repository: slug, status: "found", paths: [path] };
    const reason = origin === void 0 ? `${path} is not a main checkout with an origin remote` : `${path} is a clone of ${origin}, not ${key}`;
    return { repository: slug, status: "ambiguous", paths: [path], reason };
  }
  scannedClones() {
    this.index ??= this.scanRoots();
    return this.index;
  }
  async scanRoots() {
    const index = /* @__PURE__ */ new Map();
    for (const root of this.props.roots) await this.scan(this.resolveHomePath(root), 0, index);
    for (const paths of index.values()) paths.sort();
    return index;
  }
  async scan(directory, depth, index) {
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
    const marker = entries.find((entry) => entry.name === ".git");
    if (marker?.isDirectory() === true) {
      const origin = await this.originOf(directory);
      if (origin !== void 0) {
        const paths = index.get(origin) ?? [];
        if (!paths.includes(directory)) index.set(origin, [...paths, directory]);
      }
      return;
    }
    if (marker !== void 0 || depth >= maxDepth) return;
    for (const entry of entries) {
      const descend = entry.isDirectory() && !entry.name.startsWith(".") && !skippedDirectories.has(entry.name);
      if (descend) await this.scan(join13(directory, entry.name), depth + 1, index);
    }
  }
  async originOf(directory) {
    const contents = await readFile2(join13(directory, ".git", "config"), "utf8").catch(() => "");
    const remote = GitRemoteUrlSchema.safeParse(this.originUrl(contents));
    return remote.success ? `${remote.data.owner}/${remote.data.name}` : void 0;
  }
  originUrl(gitConfig) {
    let inOrigin = false;
    for (const line of gitConfig.split("\n")) {
      if (originSection.test(line)) inOrigin = true;
      else if (anySection.test(line)) inOrigin = false;
      else if (inOrigin) {
        const url = urlLine.exec(line);
        if (url !== null) return url[1] ?? "";
      }
    }
    return "";
  }
  resolveHomePath(path) {
    if (path === "~") return this.props.home;
    if (path.startsWith("~/")) return join13(this.props.home, path.slice(2));
    return resolve12(this.props.home, path);
  }
};

// src/operations/pr-operations.ts
import { realpathSync as realpathSync7, statSync as statSync8 } from "node:fs";
import { isAbsolute as isAbsolute8, relative as relative5, resolve as resolve13 } from "node:path";
import { z as z65 } from "zod";

// src/git/pr-template/pr-template.ts
import { z as z63 } from "zod";

// src/git/semantic-types.ts
import { z as z62 } from "zod";
var semanticTypes = [
  "feat",
  "fix",
  "perf",
  "refactor",
  "docs",
  "test",
  "build",
  "ci",
  "chore",
  "style",
  "revert"
];
var SemanticTypeSchema = z62.enum(semanticTypes);

// src/git/pr-template/pr-template.ts
var PullRequestTemplateSchema = z63.object({
  type: z63.enum(semanticTypes),
  scope: z63.string().min(1),
  description: z63.string().min(1),
  ...pullRequestBodyFieldsSchema.shape,
  closes: z63.array(z63.string().regex(/^(?:[\w.-]+\/[\w.-]+)?#\d+$/, "expected #<number> or <owner>/<repo>#<number>")).optional().describe("Issues the pull request closes on merge, each rendered after a `Closes` keyword."),
  baseBranch: z63.string().min(1),
  headBranch: z63.string().min(1),
  reviewers: z63.array(z63.string()).default([]),
  labels: z63.array(z63.string()).default([])
});
var DefaultPullRequestBuilder = class {
  build(input) {
    const parsed = PullRequestTemplateSchema.parse(input);
    const title = `${parsed.type}(${parsed.scope}): ${parsed.description}`;
    const built = buildPullRequestBody({
      whatWasChanged: parsed.whatWasChanged,
      whyWasItChanged: parsed.whyWasItChanged,
      ...parsed.otsMaterials === void 0 ? {} : { otsMaterials: parsed.otsMaterials },
      ...parsed.ticketId === void 0 ? {} : { ticketId: parsed.ticketId },
      ...parsed.ticketUrl === void 0 ? {} : { ticketUrl: parsed.ticketUrl }
    });
    const body = renderPullRequestBody(this.withCloses(built, parsed.closes ?? []));
    return { title, body };
  }
  /**
   * The standards body has no field for closing keywords, so each `Closes` line
   * is written into the Ticket Link block, which gains its heading when the
   * template has no ticket. The renderer keeps block text it does not model.
   */
  withCloses(body, closes) {
    if (closes.length === 0) return body;
    const lines = closes.map((issue) => `Closes ${issue}`).join("\n");
    const blocks = body.blocks.map((block) => ({ ...block }));
    const ticketLink = blocks.find((block) => block.kind === "ticketLink");
    const last = blocks.at(-1);
    if (ticketLink !== void 0) {
      ticketLink.markdown = `${ticketLink.markdown}

${lines}`;
    } else {
      if (last !== void 0) last.markdown = `${last.markdown}

`;
      blocks.push({ kind: "ticketLink", heading: "Ticket Link", markdown: `## Ticket Link

${lines}` });
    }
    return { ...body, blocks };
  }
};
var pullRequestBuilder = new DefaultPullRequestBuilder();

// src/code-review/review.schema.ts
import { z as z64 } from "zod";
var reviewContractVersion = 1;
var reviewSchemaRevision = 1;
var ReviewOutcomeSchema = z64.enum(["APPROVED", "CHANGES_NEEDED", "ESCALATE", "INCOMPLETE"]);
var FindingIdSchema = z64.string().regex(/^f-[a-f0-9]{10}$/);
var HeadShaSchema = z64.string().regex(/^[a-f0-9]{40}$/);
var ReviewPathSchema = z64.string().max(400).regex(/^(?!\/)(?!.*\\)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\p{Cc}]*$/u);
var TextSchema = z64.string().min(1).max(16e3);
var LineTextSchema = z64.string().min(1).max(400).regex(/^[^\r\n]+$/);
var PositiveIdSchema = z64.number().int().positive().max(Number.MAX_SAFE_INTEGER);
var HttpsUrlSchema = z64.url().regex(/^https:\/\//);
var CategorySchema = z64.enum([
  "security",
  "correctness",
  "data",
  "deployment",
  "design",
  "testing",
  "performance",
  "readability",
  "docs"
]);
var ActionLabelSchema = z64.enum([
  "issue",
  "todo",
  "suggestion",
  "question",
  "chore",
  "nitpick",
  "typo",
  "polish"
]);
var InformationLabelSchema = z64.enum(["praise", "note", "thought"]);
var SeveritySchema = z64.enum(["critical", "major", "minor", "trivial"]);
var DecisionOptionsSchema = z64.array(
  z64.strictObject({ id: z64.string().regex(/^[a-z][a-z0-9-]{0,79}$/), description: TextSchema })
).min(2);
var findingFields = {
  path: ReviewPathSchema,
  line: z64.number().int().nonnegative(),
  start_line: z64.number().int().positive().optional(),
  category: CategorySchema.optional(),
  subject: LineTextSchema,
  discussion: TextSchema,
  related_finding_id: FindingIdSchema.optional()
};
var actionFields = {
  ...findingFields,
  label: ActionLabelSchema,
  type: z64.enum(["fix", "clarify"]),
  blocking: z64.boolean(),
  severity: SeveritySchema,
  details: TextSchema,
  resolved_when: TextSchema
};
var decisionFields = {
  ...actionFields,
  type: z64.literal("decide"),
  decision_owner: LineTextSchema,
  decision_options: DecisionOptionsSchema
};
var informationFields = {
  ...findingFields,
  label: InformationLabelSchema,
  blocking: z64.literal(false),
  details: TextSchema.optional()
};
var NewFindingSchema = z64.union([
  z64.strictObject(actionFields),
  z64.strictObject(decisionFields),
  z64.strictObject(informationFields)
]);
var ActionableFindingSchema = z64.union([
  z64.strictObject({ ...actionFields, id: FindingIdSchema }),
  z64.strictObject({ ...decisionFields, id: FindingIdSchema })
]);
var StoredFindingSchema = z64.union([
  ...ActionableFindingSchema.options,
  z64.strictObject({ ...informationFields, id: FindingIdSchema })
]);
var ReviewEvidenceSchema = z64.discriminatedUnion("kind", [
  z64.strictObject({
    kind: z64.literal("github_comment"),
    comment_id: PositiveIdSchema,
    url: HttpsUrlSchema
  }),
  z64.strictObject({
    kind: z64.literal("code"),
    commit_sha: HeadShaSchema,
    path: ReviewPathSchema.min(1),
    line: z64.number().int().positive()
  }),
  z64.strictObject({ kind: z64.literal("commit"), sha: HeadShaSchema }),
  z64.strictObject({
    kind: z64.literal("check_run"),
    check_run_id: PositiveIdSchema,
    commit_sha: HeadShaSchema
  }),
  z64.strictObject({ kind: z64.literal("document"), url: HttpsUrlSchema }),
  z64.strictObject({
    kind: z64.literal("verification"),
    commit_sha: HeadShaSchema,
    command: TextSchema,
    result: z64.literal("passed"),
    report_url: HttpsUrlSchema
  }),
  z64.strictObject({
    kind: z64.literal("thread_resolution"),
    thread_id: z64.string().min(1),
    author_id: PositiveIdSchema
  })
]);
var DecisionAnswerSchema = z64.strictObject({
  comment_id: PositiveIdSchema,
  author_id: PositiveIdSchema,
  option_id: z64.string().min(1)
});
var transitionFields = {
  id: FindingIdSchema,
  reason: TextSchema,
  reply: TextSchema.optional(),
  decision: DecisionAnswerSchema.optional()
};
var PriorFindingSchema = z64.union([
  z64.strictObject({
    ...transitionFields,
    status: z64.literal("resolved"),
    evidence: z64.array(ReviewEvidenceSchema).min(1)
  }),
  z64.strictObject({
    ...transitionFields,
    status: z64.literal("withdrawn"),
    evidence: z64.array(ReviewEvidenceSchema).min(1),
    withdrawal_basis: z64.enum(["incorrect", "no_longer_applicable", "dismissed"])
  }),
  z64.strictObject({
    ...transitionFields,
    status: z64.literal("still_open"),
    evidence: z64.array(ReviewEvidenceSchema).optional(),
    updated_finding: ActionableFindingSchema.optional()
  })
]);
var reviewFields = {
  contract_version: z64.literal(reviewContractVersion),
  schema_revision: z64.literal(reviewSchemaRevision),
  head_sha: HeadShaSchema,
  review_complete: z64.boolean(),
  incomplete_reason: z64.string().max(16e3).optional(),
  summary: TextSchema,
  outcome: ReviewOutcomeSchema,
  outcome_reason: TextSchema,
  remaining_risk: TextSchema,
  extensions: z64.record(z64.string(), z64.json()).optional()
};
var ReviewSchema = z64.strictObject({
  ...reviewFields,
  findings: z64.array(NewFindingSchema),
  prior_findings: z64.array(PriorFindingSchema)
});
var FindingRecordSchema = z64.strictObject({
  v: z64.literal(reviewContractVersion),
  schema_revision: z64.literal(reviewSchemaRevision),
  finding: ActionableFindingSchema,
  status: z64.enum(["open", "resolved", "withdrawn"]),
  evidence: z64.array(ReviewEvidenceSchema),
  decision: DecisionAnswerSchema.optional()
});
var ReviewStateSchema = z64.strictObject({
  v: z64.literal(reviewContractVersion),
  schema_revision: z64.literal(reviewSchemaRevision),
  sha: HeadShaSchema,
  outcome: ReviewOutcomeSchema,
  records: z64.array(
    z64.union([
      z64.strictObject({
        id: FindingIdSchema,
        status: z64.enum(["open", "resolved", "withdrawn"]),
        location: z64.union([
          z64.strictObject({ kind: z64.literal("review_comment"), comment_id: PositiveIdSchema }),
          z64.strictObject({ kind: z64.literal("review_body"), review_id: PositiveIdSchema })
        ])
      }),
      z64.strictObject({
        id: FindingIdSchema,
        status: z64.literal("informational"),
        fingerprint: z64.string().min(1),
        finding: z64.strictObject({ ...informationFields, id: FindingIdSchema }).optional()
      })
    ])
  )
});
var TransportReviewSchema = z64.strictObject({
  ...reviewFields,
  findings: z64.array(
    z64.strictObject({
      ...actionFields,
      type: z64.enum(["fix", "clarify", "decide"]).optional(),
      label: z64.enum([...ActionLabelSchema.options, ...InformationLabelSchema.options]),
      severity: SeveritySchema.optional(),
      details: TextSchema.optional(),
      resolved_when: TextSchema.optional(),
      decision_owner: LineTextSchema.optional(),
      decision_options: DecisionOptionsSchema.optional()
    })
  ),
  prior_findings: z64.array(
    z64.strictObject({
      ...transitionFields,
      status: z64.enum(["resolved", "still_open", "withdrawn"]),
      evidence: z64.array(ReviewEvidenceSchema).optional(),
      withdrawal_basis: z64.enum(["incorrect", "no_longer_applicable", "dismissed"]).optional(),
      updated_finding: StoredFindingSchema.optional()
    })
  )
});

// src/operations/pr-operations.ts
var propsSchema6 = z65.strictObject({
  cwd: z65.string().min(1),
  getHost: z65.custom((value) => typeof value === "function"),
  getMergePolicySource: z65.custom((value) => typeof value === "function").optional(),
  getAdvancer: z65.custom((value) => typeof value === "function").optional().describe("Moves the linked ticket when a PR opens or merges; without it the ticket stays where it is.")
});
var createInput = z65.strictObject({
  type: SemanticTypeSchema,
  scope: z65.string().min(1),
  description: z65.string().min(1),
  why: z65.string().min(1),
  what: z65.array(z65.string().min(1).max(256)).min(1).max(5),
  ots: z65.string().min(1).optional(),
  base: z65.string().min(1),
  head: z65.string().min(1),
  ticketId: z65.string().min(1).optional(),
  ticketUrl: z65.url().optional(),
  closes: z65.array(z65.string().min(1)).default([]),
  reviewer: z65.array(z65.string()).default([]),
  label: z65.array(z65.string()).default([]),
  attach: z65.array(z65.string()).default([])
});
var commentInput2 = z65.strictObject({
  number: z65.number().int().positive(),
  body: z65.string(),
  attach: z65.array(z65.string()).default([])
});
var editInput = z65.strictObject({
  number: z65.number().int().positive(),
  title: z65.string().trim().min(1).optional(),
  body: z65.string().min(1).optional()
}).refine((input) => input.title !== void 0 || input.body !== void 0, { message: "give a title, a body or both" });
var editResultSchema = z65.object({ number: z65.number().int().positive(), url: z65.string() });
var listInput = z65.strictObject({ ticket: z65.array(z65.string().min(1)).min(1) });
var reviewInput = z65.strictObject({
  number: z65.number().int().positive(),
  reviewer: z65.array(z65.string().min(1)).min(1)
});
var threadsInput = z65.strictObject({
  number: z65.number().int().positive(),
  trustedAuthors: z65.array(z65.string().min(1)).default([])
});
var threadReplyInput = z65.strictObject({
  threadId: z65.string().min(1),
  body: z65.string().min(1)
});
var threadReplyResultSchema = z65.strictObject({ id: z65.string(), url: z65.string() });
var threadCommentSchema = z65.strictObject({
  id: z65.string(),
  url: z65.string(),
  authorLogin: z65.string(),
  authorType: z65.enum(["User", "Bot"]),
  body: z65.string(),
  createdAt: z65.string()
});
var reviewThreadSchema = z65.strictObject({
  id: z65.string(),
  path: z65.string(),
  line: z65.number().nullable(),
  originalLine: z65.number().nullable(),
  isResolved: z65.boolean(),
  isOutdated: z65.boolean(),
  commentsTruncated: z65.boolean(),
  comments: z65.array(threadCommentSchema),
  finding: FindingRecordSchema.nullable(),
  markerError: z65.string().nullable()
});
var pullRequestThreadsSchema = z65.strictObject({
  pullRequest: z65.strictObject({
    number: z65.number(),
    url: z65.string(),
    title: z65.string(),
    body: z65.string(),
    headRefName: z65.string(),
    headRefOid: z65.string(),
    baseRefName: z65.string(),
    authorLogin: z65.string()
  }),
  threads: z65.array(reviewThreadSchema)
});
var mergeStatusInput = z65.strictObject({ number: z65.number().int().positive() });
var mergeInput = mergeStatusInput.extend({ ticketId: z65.string().min(1).optional() });
var mergePolicySummarySchema = z65.strictObject({
  mode: z65.enum(["never", "when-ready"]),
  method: z65.enum(["squash", "merge", "rebase"]),
  reviewer: z65.string().nullable()
});
var mergeStatusSchema = z65.strictObject({
  number: z65.number().int().positive(),
  decision: MergeDecisionSchema,
  policy: mergePolicySummarySchema,
  warning: z65.string().nullable().describe("Set when the policy file could not be trusted and merging fell back to disabled.")
});
var mergeResultSchema = mergeStatusSchema.extend({
  result: z65.enum(["merged", "queued", "auto-merge-enabled"]).nullable().describe("Where the merge landed, read from the pull request after the call; null when blocked and nothing was merged."),
  ticket: TicketAdvanceResultSchema.optional().describe("The linked ticket's move, present when a ticket id was given and the PR merged."),
  ticketWarning: z65.string().optional().describe("Set when the PR merged but the linked ticket did not move.")
});
var createdSchema = z65.object({
  number: z65.number().int().positive(),
  url: z65.string().url(),
  ticket: TicketAdvanceResultSchema.optional().describe("The linked ticket's move to in review, present when a ticket id was given."),
  warning: z65.string().optional()
});
var commentResultSchema = z65.object({ url: z65.string() });
var openPullRequestSchema = z65.object({
  ticket: z65.string(),
  number: z65.number(),
  url: z65.string(),
  headRefName: z65.string(),
  baseRefName: z65.string(),
  title: z65.string()
});
var rerunReviewResultSchema = z65.object({
  number: z65.number().int().positive(),
  headSha: z65.string(),
  runId: z65.number().int().positive(),
  checkName: z65.string(),
  attempt: z65.number().int().positive()
});
var reviewerResultSchema = z65.object({
  number: z65.number().int().positive(),
  requested: z65.array(z65.string()),
  failed: z65.array(z65.object({ login: z65.string(), error: z65.string() }))
});
var PullRequestAttachmentPathError = class extends Error {
  name = "PullRequestAttachmentPathError";
};
var DefaultPrOperations = class {
  cwd;
  launchRoot;
  launchDevice;
  launchInode;
  getHost;
  getMergePolicySource;
  evaluator = new MergePolicyEvaluator();
  getAdvancer;
  constructor(props) {
    const parsed = propsSchema6.parse(props);
    this.cwd = resolve13(parsed.cwd);
    this.launchRoot = realpathSync7(this.cwd);
    const launchStat = statSync8(this.launchRoot);
    this.launchDevice = launchStat.dev;
    this.launchInode = launchStat.ino;
    this.getHost = parsed.getHost;
    this.getAdvancer = parsed.getAdvancer;
    this.getMergePolicySource = parsed.getMergePolicySource ?? ((defaultBranch) => new RepositoryMergePolicySource({ cwd: this.cwd, defaultBranch }));
  }
  operations() {
    const effects = ["write", "network", "process"];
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
          ...input.ots === void 0 ? {} : { otsMaterials: input.ots },
          ...input.ticketId === void 0 ? {} : { ticketId: input.ticketId },
          ...input.ticketUrl === void 0 ? {} : { ticketUrl: input.ticketUrl },
          closes: input.closes.map((issue) => /^\d+$/.test(issue) ? `#${issue}` : issue),
          reviewers: input.reviewer,
          labels: input.label
        });
        this.validateAttachments(input.attach);
        const created = await this.getHost().createPullRequest(template, { attach: input.attach });
        if (input.ticketId === void 0) return created;
        const ticket = await this.advanceTicket(input.ticketId, "pr-opened");
        if (ticket === void 0) return created;
        return {
          ...created,
          ticket,
          ...ticket.outcome === "failed" ? { warning: `PR opened but ticket ${input.ticketId} did not move to in review: ${ticket.reason ?? "unknown error"}` } : {}
        };
      }),
      this.descriptor("pr-comment", "Post a comment on a pull request.", effects, ["pr", "comment"], commentInput2, commentResultSchema, (input) => {
        this.validateAttachments(input.attach);
        return this.getHost().commentOnPullRequest(input.number, input.body, { attach: input.attach });
      }),
      this.descriptor(
        "pr-edit",
        "Replace a pull request's title or body.",
        effects,
        ["pr", "edit"],
        editInput,
        editResultSchema,
        (input) => this.getHost().editPullRequest(input.number, {
          ...input.title === void 0 ? {} : { title: input.title },
          ...input.body === void 0 ? {} : { body: input.body }
        })
      ),
      this.descriptor("pr-list", "List open pull requests matched to ticket identifiers.", ["read", "network", "process"], ["pr", "list"], listInput, z65.array(openPullRequestSchema), (input) => this.getHost().listOpenPullRequestsForTickets(input.ticket)),
      this.descriptor("pr-threads", "List a pull request's review threads with trusted finding markers.", ["read", "network", "process"], ["pr", "threads"], threadsInput, pullRequestThreadsSchema, (input) => this.getHost().listReviewThreads(input.number, { trustedAuthors: input.trustedAuthors })),
      this.descriptor("pr-thread-reply", "Reply in an existing pull request review thread.", ["write", "network", "process"], ["pr", "thread-reply"], threadReplyInput, threadReplyResultSchema, (input) => this.getHost().replyToReviewThread(input.threadId, input.body)),
      this.descriptor("pr-request-review", "Request reviewers for a pull request and preserve each outcome.", effects, ["pr", "request-review"], reviewInput, reviewerResultSchema, async (input) => {
        const result = await this.getHost().requestReviewers(input.number, input.reviewer);
        if (result.failed.length > 0) {
          return {
            status: "partial",
            data: result,
            error: {
              name: "ReviewerRequestPartialFailure",
              message: `reviewer request failed for: ${result.failed.map(({ login }) => login).join(", ")}`
            }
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
      this.descriptor("pr-merge", "Merge a pull request only when the repository merge policy says ready, pinned to the evaluated head.", effects, ["pr", "merge"], mergeInput, mergeResultSchema, async (input) => {
        const evaluated = await this.evaluate(input.number, true);
        const { decision } = evaluated;
        const base = { number: input.number, ...evaluated };
        if (decision.status === "blocked") {
          return {
            status: "partial",
            data: { ...base, result: null },
            error: {
              name: "MergeBlocked",
              message: `merge blocked: ${decision.reasons.map(({ code }) => code).join(", ")}`
            }
          };
        }
        const result = await this.getHost().mergePullRequest(input.number, {
          method: decision.method,
          expectedHeadOid: decision.headSha,
          deleteBranch: decision.deleteBranch
        });
        if (result !== "merged" || input.ticketId === void 0) return { ...base, result };
        const ticket = await this.advanceTicket(input.ticketId, "merged");
        if (ticket === void 0) return { ...base, result };
        return {
          ...base,
          result,
          ticket,
          ...ticket.outcome === "failed" ? { ticketWarning: `PR merged but ticket ${input.ticketId} did not move: ${ticket.reason ?? "unknown error"}` } : {}
        };
      })
    ];
  }
  async advanceTicket(id, event) {
    if (this.getAdvancer === void 0) return void 0;
    try {
      return await this.getAdvancer().advance(id, event);
    } catch (error) {
      return TrackerTicketLifecycleAdvancer.failed(id, event, error);
    }
  }
  async evaluate(number, refresh) {
    const host = this.getHost();
    const defaultBranch = await host.defaultBranch();
    const source = this.getMergePolicySource(defaultBranch);
    const loaded = await source.read({ refresh });
    const signals = await host.pullRequestSignals(number, { reviewer: loaded.policy.reviewer });
    const { policy, warning } = await this.pinToPullRequestRepository(source, signals.url, loaded);
    return {
      decision: this.evaluator.evaluate(policy, signals),
      policy: { mode: policy.mode, method: policy.method, reviewer: policy.reviewer ?? null },
      warning
    };
  }
  /** A policy read from a different repository than the PR's (a fork as `origin`, say) cannot authorize the merge. */
  async pinToPullRequestRepository(source, pullRequestUrl, loaded) {
    const target = /^https:\/\/([^/]+\/[^/]+\/[^/]+)\/pull\/\d+/.exec(pullRequestUrl)?.[1]?.toLowerCase() ?? null;
    const origin = await source.originRepository();
    if (target !== null && origin !== null && origin === target) return loaded;
    return {
      policy: MergePolicySchema.parse({ v: 1 }),
      warning: `the origin remote (${origin ?? "unknown"}) is not the pull request's repository (${target ?? "unknown"}); merging is disabled`
    };
  }
  descriptor(id, description, effects, path, inputSchema, outputSchema, handler) {
    return { id, description, effects, cli: { path, aliases: [] }, inputSchema, outputSchema, handler };
  }
  validateAttachments(specs) {
    this.requireOriginalLaunchDirectory();
    for (const spec of specs) {
      const split = spec.indexOf("#");
      const pathname = split < 0 ? spec : spec.slice(0, split);
      if (pathname.length === 0 || split >= 0 && spec.slice(split + 1).length === 0) {
        throw new PullRequestAttachmentPathError(`Invalid attachment spec: ${spec}`);
      }
      const candidate = isAbsolute8(pathname) ? pathname : resolve13(this.cwd, pathname);
      let canonical;
      try {
        canonical = realpathSync7(candidate);
        if (!statSync8(canonical).isFile()) throw new Error("not a file");
      } catch {
        throw new PullRequestAttachmentPathError(`Attachment is not a readable file: ${pathname}`);
      }
      const fromRoot = relative5(this.launchRoot, canonical);
      if (fromRoot === ".." || fromRoot.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) || isAbsolute8(fromRoot)) {
        throw new PullRequestAttachmentPathError(`Attachment must be inside the launch checkout: ${pathname}`);
      }
    }
  }
  requireOriginalLaunchDirectory() {
    try {
      const directory = statSync8(this.cwd);
      if (realpathSync7(this.cwd) !== this.launchRoot || directory.dev !== this.launchDevice || directory.ino !== this.launchInode) {
        throw new Error("replaced");
      }
    } catch {
      throw new PullRequestAttachmentPathError(
        `The launch checkout was moved or replaced: ${this.cwd}`
      );
    }
  }
};

// src/operations/git-config-operations.ts
import { existsSync as existsSync11, lstatSync as lstatSync2, realpathSync as realpathSync8 } from "node:fs";
import { dirname as dirname13, isAbsolute as isAbsolute9, join as join15, parse, relative as relative6, resolve as resolve14, sep as sep4 } from "node:path";
import { z as z67 } from "zod";

// src/git/branch-namer/branch-namer.ts
var BranchNamer = class {
  name(spec) {
    const semanticTypeValidation = SemanticTypeSchema.safeParse(spec.type);
    if (!semanticTypeValidation.success) {
      throw new Error(
        `invalid branch type "${spec.type}" \u2014 must be one of: ${semanticTypes.join(", ")}`
      );
    }
    if (spec.scope.trim() === "") {
      throw new Error("branch scope is required");
    }
    const slug = spec.description !== void 0 && spec.description !== "" ? `-${spec.description}` : "";
    return `${spec.type}/${spec.scope}${slug}`;
  }
};
var branchNamer = new BranchNamer();

// src/git/commit-message-builder/commit-message-builder.ts
import { readFileSync as readFileSync12 } from "node:fs";
import { dirname as dirname12, join as join14 } from "node:path";

// src/shared/attribution-stripper/attribution-stripper.ts
var trailerText = String.raw`(?:Co-Authored-By:[^\n"']*(?:Claude|anthropic\.com)[^\n"']*|Claude-Session:[^\n"']*|https://claude\.ai/code/session_[A-Za-z0-9_-]+)`;
var lineEnd = String.raw`(?=["']?[ \t]*(?:\r?\n|$))`;
var closingBlock = new RegExp(
  String.raw`(?:\r?\n[ \t]*)+${trailerText}(?:\r?\n[ \t]*${trailerText})*(?=["'](?:\s|$)|$)`,
  "gi"
);
var attributionLine = new RegExp(String.raw`(?:^|\r?\n)[ \t]*${trailerText}${lineEnd}`, "gi");
var messageCommand = /(^|[\s;&|(])(?:git\b[^\n;&|]*\b(?:commit|merge)\b|gh\s+pr\s+(?:create|edit)\b|flight-rules\s+(?:git\s+(?:commit|raw)|pr\s+create)\b)/;
var AttributionStripper = class {
  strip(text2) {
    const stripped = text2.replace(closingBlock, "").replace(attributionLine, "");
    if (stripped === text2) return text2;
    return stripped.replace(/\n{3,}/g, "\n\n");
  }
  /** The command with attribution removed, or undefined when it writes no message or carries none. */
  stripCommand(command) {
    if (!messageCommand.test(command)) return void 0;
    const stripped = this.strip(command);
    return stripped === command ? void 0 : stripped;
  }
  /** True when a single trailer line, such as one `--footer` value, is Claude attribution. */
  isAttribution(line) {
    return this.strip(`
${line.trim()}`) === "";
  }
};

// src/version.ts
var devAppVersion = "0.0.0-dev";
var appVersion = typeof _appVersion === "undefined" ? devAppVersion : _appVersion;

// src/git/commit-message-builder/commit-message.schema.ts
import { z as z66 } from "zod";
var CommitMessageInputSchema = z66.object({
  type: SemanticTypeSchema,
  // Bare issue numbers make one-character scopes legitimate; 32 clears a 10-character tracker key plus a six-digit number.
  scope: z66.string().min(1).max(32),
  description: z66.string().min(2).max(50),
  body: z66.string().optional(),
  model: z66.string().max(72).optional(),
  footers: z66.array(z66.string().regex(/^[a-zA-Z0-9-]+(: |=).*$/)).default([])
});
var CommitMessageHeaderSchema = z66.preprocess(
  (arg) => {
    return z66.string({ error: "Git Commit headers should be 72 characters or less" }).max(72).parse(arg);
  },
  z66.templateLiteral([SemanticTypeSchema, "(", z66.string(), "): ", z66.string()])
);
var CommitMessageBuilderPropsSchema = z66.object({
  binPath: z66.string().min(1),
  agentEnv: z66.string().optional(),
  /** The version the bundle was built as; defaults to the built-in one. */
  appVersion: z66.string().min(1).optional()
});

// src/git/commit-message-builder/commit-message-builder.ts
var DefaultCommitMessageBuilder = class _DefaultCommitMessageBuilder {
  pluginVersion;
  harnessVersion;
  stripper = new AttributionStripper();
  constructor(props) {
    const parsed = CommitMessageBuilderPropsSchema.parse(props);
    this.pluginVersion = _DefaultCommitMessageBuilder.readPluginVersion(parsed.binPath, parsed.appVersion ?? appVersion);
    this.harnessVersion = _DefaultCommitMessageBuilder.parseHarnessVersion(parsed.agentEnv);
  }
  build(input) {
    const sections = [];
    const headerValidation = CommitMessageHeaderSchema.safeParse(
      `${input.type}(${input.scope}): ${input.description}`
    );
    if (!headerValidation.success) throw headerValidation.error;
    sections.push(`${headerValidation.data}
`);
    const body = input.body === void 0 ? void 0 : this.stripper.strip(input.body).trim();
    if (body !== void 0 && body !== "") {
      sections.push(`${body}
`);
    }
    const trailers = [];
    if (input.footers) trailers.push(...input.footers.filter((footer) => !this.stripper.isAttribution(footer)));
    trailers.push(
      `Flight-Rules-Version: ${this.pluginVersion}`,
      ...this.harnessVersion !== void 0 ? [`Harness-Version: ${this.harnessVersion}`] : [],
      ...input.model !== void 0 ? [`Model-Used: ${input.model}`] : []
    );
    sections.push(trailers.join("\n"));
    return sections.join("\n");
  }
  /**
   * The version built into the bundle, since an installed plugin ships no package.json beside its binary; a run
   * from source has only the dev placeholder, so it falls back to the package.json above the binary.
   */
  static readPluginVersion(binPath, builtVersion) {
    if (builtVersion !== devAppVersion) return builtVersion;
    try {
      const pkgPath = join14(dirname12(binPath), "..", "package.json");
      const parsed = JSON.parse(readFileSync12(pkgPath, "utf-8"));
      if (typeof parsed === "object" && parsed !== null && "version" in parsed && typeof parsed.version === "string") {
        return parsed.version;
      }
      return "unknown";
    } catch {
      return "unknown";
    }
  }
  static parseHarnessVersion(agentEnv) {
    if (!agentEnv) return void 0;
    const match = /^(.+)_(\d+-\d+-\d+)_agent$/.exec(agentEnv);
    if (match?.[1] === void 0 || match?.[2] === void 0) return void 0;
    return `${match[1]}@${match[2].replace(/-/g, ".")}`;
  }
};

// src/git/git-executor/merge-errors.ts
var DetachedHeadMergeError = class extends Error {
  name = "DetachedHeadMergeError";
  constructor() {
    super("cannot merge into a detached HEAD \u2014 check out a branch first");
  }
};

// src/operations/git-config-operations.ts
var ConfigScopeSchema = z67.enum(configScopes);
var ConfigSetInputSchema = z67.object({
  key: z67.string().min(1),
  values: z67.array(z67.string()).min(1),
  scope: ConfigScopeSchema.optional()
}).strict();
var ConfigUnsetInputSchema = z67.object({ key: z67.string().min(1), scope: ConfigScopeSchema.optional() }).strict();
var commitMessageFields = ["type", "scope", "description", "body", "footers", "model"];
var GitCommitInputSchema = CommitMessageInputSchema.extend({
  type: CommitMessageInputSchema.shape.type.optional(),
  scope: CommitMessageInputSchema.shape.scope.optional(),
  description: CommitMessageInputSchema.shape.description.optional(),
  files: z67.array(z67.string()).default([]),
  all: z67.boolean().default(false),
  amend: z67.boolean().default(false)
}).strict().superRefine((input, ctx) => {
  const hasMessageFlag = commitMessageFields.some((field) => {
    const value = input[field];
    return Array.isArray(value) ? value.length > 0 : value !== void 0;
  });
  if (!input.amend || hasMessageFlag) {
    for (const field of ["type", "scope", "description"]) {
      if (input[field] === void 0)
        ctx.addIssue({ code: "custom", path: [field], message: `${field} is required` });
    }
  }
  if (input.all && input.files.length > 0)
    ctx.addIssue({ code: "custom", path: ["all"], message: "all cannot be combined with files" });
});
var GitCheckoutInputSchema = z67.object({
  type: z67.string().min(1),
  scope: z67.string().min(1),
  description: z67.string().optional(),
  from: z67.string().optional()
}).strict();
var GitPushInputSchema = z67.object({
  remote: z67.string().min(1).default("origin"),
  setUpstream: z67.boolean().default(true)
}).strict();
var GitMergeInputSchema = z67.object({ ref: z67.string().min(1).refine((ref) => !ref.startsWith("-"), "ref must not start with '-'").optional(), continue: z67.boolean().default(false) }).strict().superRefine((input, ctx) => {
  if (input.ref === void 0 === !input.continue) {
    ctx.addIssue({
      code: "custom",
      message: "pass exactly one of a ref to merge or --continue"
    });
  }
});
var CommitMessageOutputSchema = z67.object({ message: z67.string() });
var BranchNameInputSchema = z67.object({ type: z67.string().min(1), scope: z67.string().min(1), description: z67.string().optional() }).strict();
var ConfigOperationPolicySchema = z67.object({
  scopes: z67.array(ConfigScopeSchema).default(["project", "local"]),
  roots: z67.array(z67.string().min(1)).default([])
}).strict();
var GitConfigOperationsPropsSchema = z67.object({
  cwd: z67.string().min(1),
  configStore: z67.custom((value) => typeof value === "object" && value !== null),
  git: z67.custom((value) => typeof value === "object" && value !== null),
  configPolicy: ConfigOperationPolicySchema.default({ scopes: ["project", "local"], roots: [] }),
  binPath: z67.string().default(process.argv[1] ?? ""),
  agentEnv: z67.string().optional()
});
var LaunchConfigOperationDeniedError = class extends Error {
  name = "LaunchConfigOperationDeniedError";
};
var AmendRefusedError = class extends Error {
  name = "AmendRefusedError";
};
var DefaultGitConfigOperations = class {
  props;
  allowedScopes;
  allowedRoots;
  constructor(props) {
    this.props = GitConfigOperationsPropsSchema.parse(props);
    this.allowedScopes = new Set(this.props.configPolicy.scopes);
    const roots = this.props.configPolicy.roots.length === 0 ? [this.props.cwd] : this.props.configPolicy.roots;
    this.allowedRoots = [...new Set(roots.map((root) => realpathSync8(root)))];
  }
  operations() {
    return [
      this.descriptor(
        "config-set",
        "Set a value in an allowed configuration scope.",
        ["write", "process"],
        ["config", "set"],
        ConfigSetInputSchema,
        z67.object({
          key: z67.string(),
          scope: ConfigScopeSchema,
          path: z67.string(),
          warning: z67.string().optional()
        }),
        (input) => this.setConfig(input)
      ),
      this.descriptor(
        "config-unset",
        "Remove a value from an allowed configuration scope.",
        ["write", "process"],
        ["config", "unset"],
        ConfigUnsetInputSchema,
        z67.object({ key: z67.string(), scope: ConfigScopeSchema, path: z67.string() }),
        (input) => this.unsetConfig(input)
      ),
      this.descriptor(
        "git-commit",
        "Create a conventional commit in the launch checkout.",
        ["write", "process"],
        ["git", "commit"],
        GitCommitInputSchema,
        z67.object({ sha: z67.string(), message: z67.string(), amended: z67.boolean() }),
        (input) => this.commit(input)
      ),
      this.descriptor(
        "git-checkout",
        "Start a conventional branch in the launch checkout.",
        ["write", "process"],
        ["git", "checkout"],
        GitCheckoutInputSchema,
        z67.object({
          branch: z67.string(),
          from: z67.string().nullable(),
          renamedFrom: z67.string().nullable()
        }),
        (input) => this.checkout(input)
      ),
      this.descriptor(
        "git-push",
        "Push the current branch from the launch checkout.",
        ["write", "network", "process"],
        ["git", "push"],
        GitPushInputSchema,
        z67.object({ branch: z67.string(), remote: z67.string(), setUpstream: z67.boolean() }),
        (input) => this.push(input)
      ),
      this.descriptor(
        "git-merge",
        "Merge a ref into the current branch in the launch checkout.",
        ["write", "process"],
        ["git", "merge"],
        GitMergeInputSchema,
        z67.object({
          ref: z67.string().nullable(),
          sha: z67.string(),
          fastForward: z67.boolean(),
          upToDate: z67.boolean(),
          continued: z67.boolean()
        }),
        (input) => this.merge(input)
      ),
      this.descriptor(
        "commit-message",
        "Build the conventional commit message without writing a file.",
        ["read", "process"],
        ["commit-message"],
        CommitMessageInputSchema,
        CommitMessageOutputSchema,
        (input) => ({ message: this.message(input) })
      ),
      this.descriptor(
        "branch-name",
        "Build the conventional branch name without changing git state.",
        ["read", "process"],
        ["branch-name"],
        BranchNameInputSchema,
        z67.object({ branch: z67.string() }),
        (input) => ({
          branch: branchNamer.name({
            type: input.type,
            scope: input.scope,
            ...input.description === void 0 ? {} : { description: input.description }
          })
        })
      )
    ];
  }
  descriptor(id, description, effects, path, inputSchema, outputSchema, handler) {
    return {
      id,
      description,
      effects,
      cli: { path, aliases: [] },
      inputSchema,
      outputSchema,
      handler
    };
  }
  setConfig(input) {
    const scope = input.scope ?? this.props.configStore.defaultScopeFor(input.key);
    const path = this.authorizeConfigWrite(scope);
    this.props.configStore.set(input.key, input.values, scope);
    const shadowedBy = this.props.configStore.shadowingScope(input.key, scope);
    return {
      key: input.key,
      scope,
      path,
      ...shadowedBy === void 0 ? {} : {
        warning: `${input.key} is also set in ${shadowedBy} scope (${this.props.configStore.pathFor(shadowedBy)}), which takes precedence`
      }
    };
  }
  unsetConfig(input) {
    const scope = input.scope ?? this.props.configStore.defaultScopeFor(input.key);
    const path = this.authorizeConfigWrite(scope);
    this.props.configStore.unset(input.key, scope);
    return { key: input.key, scope, path };
  }
  authorizeConfigWrite(scope) {
    if (!this.allowedScopes.has(scope))
      throw new LaunchConfigOperationDeniedError(
        `Configuration scope "${scope}" is not allowed by launch policy`
      );
    const path = this.props.configStore.pathFor(scope);
    const absolutePath = isAbsolute9(path) ? path : resolve14(this.props.cwd, path);
    this.rejectDanglingSymlinks(absolutePath);
    let existingPath = existsSync11(absolutePath) ? absolutePath : dirname13(absolutePath);
    while (!existsSync11(existingPath)) {
      const parent = dirname13(existingPath);
      if (parent === existingPath)
        throw new LaunchConfigOperationDeniedError(
          `Configuration path has no existing parent: ${path}`
        );
      existingPath = parent;
    }
    const resolvedExistingPath = realpathSync8(existingPath);
    const target = existsSync11(absolutePath) ? resolvedExistingPath : resolve14(resolvedExistingPath, relative6(existingPath, absolutePath));
    if (!this.allowedRoots.some((root) => {
      const rel = relative6(root, target);
      return rel === "" || !rel.startsWith("..") && !isAbsolute9(rel);
    }))
      throw new LaunchConfigOperationDeniedError(
        `Configuration path escapes launch roots: ${path}`
      );
    return path;
  }
  rejectDanglingSymlinks(path) {
    const root = parse(path).root;
    let current = root;
    for (const part of path.slice(root.length).split(sep4).filter(Boolean)) {
      current = join15(current, part);
      try {
        if (!lstatSync2(current).isSymbolicLink()) continue;
      } catch {
        break;
      }
      try {
        realpathSync8(current);
      } catch {
        throw new LaunchConfigOperationDeniedError(
          `Configuration path contains an unresolved symlink: ${path}`
        );
      }
    }
  }
  async commit(input) {
    const { all, amend, files } = input;
    if (amend) {
      const refusal = await this.props.git.amendSafety();
      if (refusal !== void 0) throw new AmendRefusedError(refusal);
    }
    if (input.type === void 0 || input.scope === void 0 || input.description === void 0) {
      await this.props.git.stage(files);
      await this.props.git.commit({ amend: true, all, files });
      const message2 = await this.props.git.getHeadMessage();
      return { sha: await this.props.git.getCommitSha(), message: message2, amended: true };
    }
    const message = this.message({
      type: input.type,
      scope: input.scope,
      description: input.description,
      body: input.body,
      model: input.model,
      footers: input.footers
    });
    await this.props.git.stage(files);
    await this.props.git.commit({ message, all, amend, files });
    return { sha: await this.props.git.getCommitSha(), message, amended: amend };
  }
  async checkout(input) {
    const result = await this.props.git.startBranch(
      {
        type: input.type,
        scope: input.scope,
        ...input.description === void 0 ? {} : { description: input.description }
      },
      input.from
    );
    return { branch: result.branch, from: input.from ?? null, renamedFrom: result.renamedFrom };
  }
  async push(input) {
    const spec = {
      branch: await this.props.git.getCurrentBranch(),
      remote: input.remote,
      setUpstream: input.setUpstream,
      force: false
    };
    await this.props.git.push(spec);
    return { branch: spec.branch, remote: spec.remote, setUpstream: spec.setUpstream };
  }
  async merge(input) {
    if (await this.props.git.getCurrentBranch() === "HEAD") throw new DetachedHeadMergeError();
    if (input.ref === void 0) {
      await this.props.git.continueMerge();
      return {
        ref: null,
        sha: await this.props.git.getCommitSha(),
        fastForward: false,
        upToDate: false,
        continued: true
      };
    }
    const result = await this.props.git.merge(input.ref);
    return { ref: input.ref, sha: await this.props.git.getCommitSha(), ...result, continued: false };
  }
  message(input) {
    return new DefaultCommitMessageBuilder({
      binPath: this.props.binPath,
      agentEnv: this.props.agentEnv
    }).build(input);
  }
};

// src/operations/review-operations.ts
import { z as z74 } from "zod";

// src/code-review/review-policy.ts
import { execFileSync as execFileSync3 } from "node:child_process";
import { readFileSync as readFileSync13, realpathSync as realpathSync9 } from "node:fs";
import { dirname as dirname14, join as join16, relative as relative7 } from "node:path";
import { fileURLToPath as fileURLToPath4 } from "node:url";
import { z as z69 } from "zod";

// src/bundled-docs/charter-catalog/charter-catalog.ts
import { matchesGlob } from "node:path";
import { parse as parseYaml5 } from "yaml";
import { z as z68 } from "zod";
var coreCharterId = "coding-charter";
var languageCharterPrefix = `${coreCharterId}-`;
var LanguageFrontmatterSchema = z68.strictObject({
  language: z68.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  "applies-to": z68.array(z68.string().min(1)).min(1)
}).transform(({ language, "applies-to": appliesTo }) => ({ language, appliesTo }));
var FrontmatterSchema = z68.string().transform((contents, ctx) => {
  const block = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(contents)?.[1];
  if (block === void 0) {
    ctx.addIssue({ code: "custom", message: "missing YAML frontmatter" });
    return z68.NEVER;
  }
  return parseYaml5(block);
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
      throw new CharterFormatError(`Charter "${doc.id}" has invalid frontmatter: ${z68.prettifyError(parsed.error)}`);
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

// src/code-review/review-policy.ts
var ReviewPolicyPropsSchema = z69.strictObject({
  home: z69.string().min(1).optional(),
  env: z69.custom(
    (value) => typeof value === "object" && value !== null && !Array.isArray(value)
  ).optional()
});
var LoadPolicyPropsSchema = z69.strictObject({ paths: z69.array(z69.string()).optional() });
var RepositoryContextPropsSchema = z69.strictObject({
  cwd: z69.string().min(1),
  trustedRef: HeadShaSchema,
  contextPath: ReviewPathSchema.min(1).default("CODE-REVIEW.md")
});
var FileReviewPolicy = class {
  home;
  env;
  constructor(props = {}) {
    const parsed = ReviewPolicyPropsSchema.parse(props);
    this.home = parsed.home ?? join16(dirname14(fileURLToPath4(import.meta.url)), "..");
    this.env = props.env ?? process.env;
  }
  load(input = {}) {
    const { paths } = LoadPolicyPropsSchema.parse(input);
    const docs = realpathSync9(join16(this.home, "docs"));
    const read = (id) => {
      const path = realpathSync9(join16(docs, `${id}.md`));
      if (relative7(docs, path).startsWith(".."))
        throw new ReviewPolicyError("review policy path leaves the installed docs directory");
      return readFileSync13(path, "utf8");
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
      const tree = execFileSync3("git", ["ls-tree", "-z", props.trustedRef, "--", path], {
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
        contents: execFileSync3("git", ["show", `${props.trustedRef}:${path}`], {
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
import { execFile as execFile4 } from "node:child_process";
import { promisify as promisify4 } from "node:util";
import { z as z70 } from "zod";
var GhReviewGitHubApiPropsSchema = z70.strictObject({
  cwd: z70.string().min(1).optional(),
  env: z70.custom(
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
    const { stdout } = await promisify4(execFile4)("gh", args, {
      maxBuffer: 2e7,
      cwd: this.cwd,
      env: this.env
    });
    return JSON.parse(stdout);
  }
};
var GitHubReviewVerifierPropsSchema = z70.strictObject({
  repo: z70.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  prNumber: z70.number().int().positive(),
  prAuthorId: z70.number().int().positive(),
  owners: z70.record(z70.string(), z70.array(z70.string().min(1))).default({}),
  requireMapping: z70.boolean().default(false)
});
var UserSchema = z70.looseObject({ id: z70.number(), login: z70.string(), type: z70.string() });
var CommentSchema2 = z70.looseObject({
  id: z70.number(),
  user: UserSchema,
  issue_url: z70.string().optional(),
  pull_request_url: z70.string().optional(),
  body: z70.string()
});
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
      const check = z70.looseObject({
        head_sha: z70.string(),
        status: z70.string(),
        conclusion: z70.string().nullable()
      }).parse(await this.api.get(`/repos/${this.props.repo}/check-runs/${evidence.check_run_id}`));
      return check.head_sha === headSha && check.status === "completed" && check.conclusion === "success";
    }
    if (!await this.reaches(evidence.commit_sha, headSha)) return false;
    return (evidence.commit_sha === headSha || await this.hasLine(evidence.path, evidence.line, evidence.commit_sha)) && await this.hasLine(evidence.path, evidence.line, headSha);
  }
  async authorize(answer, finding) {
    if (finding.type !== "decide" || !finding.decision_options.some((option) => option.id === answer.option_id))
      return false;
    const comment = await this.comment(answer.comment_id);
    if (comment === void 0 || comment.user.id !== answer.author_id || comment.user.type !== "User" || !comment.body.trim())
      return false;
    const owners = this.props.owners[finding.decision_owner];
    if (owners !== void 0)
      return owners.some((login) => login.toLowerCase() === comment.user.login.toLowerCase());
    if (this.props.requireMapping || comment.user.id === this.props.prAuthorId) return false;
    const permission = z70.looseObject({ permission: z70.string() }).parse(
      await this.api.get(
        `/repos/${this.props.repo}/collaborators/${encodeURIComponent(comment.user.login)}/permission`
      )
    );
    return ["write", "maintain", "admin"].includes(permission.permission);
  }
  async dismissal(evidence) {
    if (evidence.kind !== "thread_resolution" || evidence.author_id === this.props.prAuthorId)
      return false;
    const result = z70.looseObject({
      data: z70.looseObject({
        node: z70.looseObject({
          isResolved: z70.boolean(),
          resolvedBy: z70.looseObject({ databaseId: z70.number(), actorType: z70.string() }).nullable(),
          pullRequest: z70.looseObject({
            number: z70.number(),
            repository: z70.looseObject({ nameWithOwner: z70.string() })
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
    const comparison = z70.looseObject({ status: z70.string() }).parse(await this.api.get(`/repos/${this.props.repo}/compare/${sha}...${headSha}`));
    return ["ahead", "identical"].includes(comparison.status);
  }
  /** True when `ref` has `path` as a file with at least `line` lines. */
  async hasLine(path, line, ref) {
    const file = z70.looseObject({ type: z70.string(), encoding: z70.string(), content: z70.string() }).parse(
      await this.api.get(
        `/repos/${this.props.repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${ref}`
      )
    );
    if (file.type !== "file" || file.encoding !== "base64") return false;
    const text2 = Buffer.from(file.content, "base64").toString("utf8");
    const lines = text2 === "" ? 0 : text2.split("\n").length - (text2.endsWith("\n") ? 1 : 0);
    return line <= lines;
  }
  async comment(id, url) {
    if (url !== void 0 && !url.toLowerCase().startsWith(
      `https://github.com/${this.props.repo.toLowerCase()}/pull/${this.props.prNumber}#`
    ))
      return void 0;
    const endpoints = url?.includes("#discussion_r") ? ["pulls/comments"] : url?.includes("#issuecomment-") ? ["issues/comments"] : ["issues/comments", "pulls/comments"];
    for (const endpoint of endpoints) {
      try {
        const comment = CommentSchema2.parse(
          await this.api.get(`/repos/${this.props.repo}/${endpoint}/${id}`)
        );
        const expected = `https://api.github.com/repos/${this.props.repo.toLowerCase()}`;
        if (comment.id === id && (comment.issue_url?.toLowerCase() === `${expected}/issues/${this.props.prNumber}` || comment.pull_request_url?.toLowerCase() === `${expected}/pulls/${this.props.prNumber}`))
          return comment;
      } catch {
        continue;
      }
    }
    return void 0;
  }
};

// src/code-review/review-planner.ts
import { randomBytes as randomBytes3 } from "node:crypto";
import { z as z72 } from "zod";

// src/code-review/review-contract.ts
import { z as z71 } from "zod";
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
      full: z71.toJSONSchema(ReviewSchema, { target: "draft-07" }),
      transport: z71.toJSONSchema(TransportReviewSchema, { target: "draft-07" })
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
    return ActionableFindingSchema.parse({ ...this.normalize(finding), id: finding.id });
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
      const evidence = entry.evidence ?? [];
      let valid = true;
      for (const reference of evidence) {
        try {
          if (!await this.verifier.verify(reference, headSha)) valid = false;
        } catch {
          valid = false;
        }
      }
      const changed = entry.status !== "still_open" || entry.updated_finding !== void 0 || entry.decision !== void 0;
      if (!valid && changed) {
        problems.push(`evidence could not be validated for ${entry.id}`);
        retained.push(record);
        continue;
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
    return { review, records: retained, informational, outcome, problems };
  }
  newId(ids) {
    let id = `f-${randomBytes3(5).toString("hex")}`;
    while (ids.has(id)) id = `f-${randomBytes3(5).toString("hex")}`;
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
var ValidatedEvidencePropsSchema = z72.strictObject({
  verified: z72.array(z72.string()),
  authorizedDecisions: z72.array(z72.string()),
  dismissals: z72.array(z72.string())
});

// src/code-review/review-codec.ts
import { createHash as createHash3 } from "node:crypto";
import { z as z73 } from "zod";
var MarkerInputSchema = z73.strictObject({
  body: z73.string(),
  authorId: z73.number().int().positive(),
  trustedAuthorIds: z73.array(z73.number().int().positive())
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
    return createHash3("sha256").update(`${finding.path}|${finding.label}|${finding.subject.trim().toLowerCase()}`).digest("hex");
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

// src/operations/review-operations.ts
var ReviewOperationsLaunchPropsSchema = z74.strictObject({
  cwd: z74.string().min(1).optional(),
  trustedRef: HeadShaSchema.optional(),
  owners: z74.record(z74.string(), z74.array(z74.string().min(1))).default({}),
  requireMapping: z74.boolean().default(false)
});
var ReviewOperationsPropsSchema = ReviewOperationsLaunchPropsSchema.extend({
  cwd: z74.string().min(1),
  env: z74.custom(
    (value) => typeof value === "object" && value !== null && !Array.isArray(value)
  ).optional(),
  policy: z74.custom(
    (value) => typeof value === "object" && value !== null && "repository" in value && "load" in value
  ).optional(),
  api: z74.custom(
    (value) => typeof value === "object" && value !== null && "get" in value && "graphql" in value
  ).optional()
});
var JsonValueSchema = z74.json();
var schemaInput = z74.strictObject({ transport: z74.boolean().default(false) });
var reviewInput2 = z74.strictObject({ review: JsonValueSchema });
var reviewOutput = ReviewSchema;
var stateInput = z74.strictObject({ state: JsonValueSchema });
var stateOutput = z74.string();
var contextInput = z74.strictObject({
  contextPath: z74.string().min(1).default("CODE-REVIEW.md")
});
var contextOutput = z74.object({
  trustedRef: HeadShaSchema,
  contextPath: z74.string(),
  sources: z74.array(z74.object({ path: z74.string(), contents: z74.string() })),
  missing: z74.array(z74.string())
});
var planInput = z74.strictObject({
  number: z74.number().int().positive(),
  repo: z74.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  review: JsonValueSchema,
  records: z74.array(JsonValueSchema)
});
var renderInput = z74.strictObject({
  review: JsonValueSchema,
  records: z74.array(FindingRecordSchema),
  outcome: z74.string(),
  problems: z74.array(z74.string())
});
var renderOutput = z74.object({
  headSha: z74.string(),
  outcome: z74.string(),
  problems: z74.array(z74.string()),
  findings: z74.array(
    z74.object({
      id: z74.string(),
      status: z74.string(),
      path: z74.string(),
      line: z74.number(),
      body: z74.string()
    })
  )
});
var planOutput = z74.object({
  review: ReviewSchema,
  records: z74.array(FindingRecordSchema),
  informational: z74.array(StoredFindingSchema),
  outcome: z74.enum(["APPROVED", "CHANGES_NEEDED", "ESCALATE", "INCOMPLETE"]),
  problems: z74.array(z74.string())
});
var MissingTrustedReviewRefError = class extends Error {
  name = "MissingTrustedReviewRefError";
};
var DefaultReviewOperations = class {
  cwd;
  policy;
  api;
  trustedRef;
  owners;
  requireMapping;
  constructor(props) {
    const parsed = ReviewOperationsPropsSchema.parse(props);
    this.cwd = parsed.cwd ?? process.cwd();
    this.trustedRef = parsed.trustedRef;
    this.owners = parsed.owners;
    this.requireMapping = parsed.requireMapping;
    const env = props.env ?? process.env;
    this.policy = parsed.policy ?? new FileReviewPolicy({ env });
    this.api = parsed.api ?? new GhReviewGitHubApi({ cwd: this.cwd, env });
  }
  operations() {
    return [
      this.descriptor(
        "review-schema",
        "Return the canonical full or model-facing review contract schema.",
        ["read", "process"],
        ["review", "schema"],
        schemaInput,
        JsonValueSchema,
        ({ transport }) => {
          const schemas = reviewContract.schemas();
          return JsonValueSchema.parse(
            JSON.parse(JSON.stringify(transport ? schemas.transport : schemas.full))
          );
        }
      ),
      this.descriptor(
        "review-validate",
        "Validate and normalize a review against the canonical contract.",
        ["read", "process"],
        ["review", "validate"],
        reviewInput2,
        reviewOutput,
        ({ review }) => reviewContract.parse(review)
      ),
      this.descriptor(
        "review-render",
        "Render persisted findings from a validated review plan.",
        ["read", "process"],
        ["review", "render"],
        renderInput,
        renderOutput,
        ({ review, records, outcome, problems }) => {
          const parsedReview = reviewContract.parse(review);
          const codec = new JsonReviewCodec();
          return {
            headSha: parsedReview.head_sha,
            outcome,
            problems,
            findings: records.map((record) => ({
              id: record.finding.id,
              status: record.status,
              path: record.finding.path,
              line: record.finding.line,
              body: codec.render(record)
            }))
          };
        }
      ),
      this.descriptor(
        "review-state",
        "Validate a persisted review state index and return its canonical marker.",
        ["read", "process"],
        ["review", "state"],
        stateInput,
        stateOutput,
        ({ state }) => new JsonReviewCodec().state(ReviewStateSchema.parse(state))
      ),
      this.descriptor(
        "review-context",
        "Read repository review rules from a pinned commit in the launch checkout.",
        ["read", "process"],
        ["review", "context"],
        contextInput,
        contextOutput,
        ({ contextPath }) => {
          if (this.trustedRef === void 0)
            throw new MissingTrustedReviewRefError("trusted review ref was not bound at launch");
          return this.policy.repository({
            cwd: this.cwd,
            trustedRef: this.trustedRef,
            contextPath
          });
        }
      ),
      this.descriptor(
        "review-plan",
        "Plan review transitions after checking current GitHub head and evidence authority.",
        ["read", "network", "process"],
        ["review", "plan"],
        planInput,
        planOutput,
        async ({ number, repo, review, records }) => {
          const pullRequest = z74.looseObject({
            head: z74.looseObject({ sha: HeadShaSchema }),
            user: z74.looseObject({ id: z74.number().int().positive() })
          }).parse(await this.api.get(`/repos/${repo}/pulls/${number}`));
          const planner = new EvidenceReviewPlanner({
            verifier: new GitHubReviewVerifier({
              api: this.api,
              repo,
              prNumber: number,
              prAuthorId: pullRequest.user.id,
              owners: this.owners,
              requireMapping: this.requireMapping
            })
          });
          return planner.plan({ review, records, headSha: pullRequest.head.sha });
        }
      )
    ];
  }
  descriptor(id, description, effects, path, inputSchema, outputSchema, handler) {
    return {
      id,
      description,
      effects,
      cli: { path, aliases: [] },
      inputSchema,
      outputSchema,
      handler
    };
  }
};
export {
  BlankQaRecipeError,
  CallerContextSchema,
  CharterSelectionError,
  CliRouteCoverageError,
  CliRouteSchema,
  CommanderLocalDiscoveryCli,
  DefaultGitConfigOperations,
  DefaultLocalDiscoveryOperations,
  DefaultPrOperations,
  DefaultRepositoryOperations,
  DefaultReviewOperations,
  DefaultTicketLifecycleOperations,
  DefaultTrackerEntityOperations,
  DefaultTrackerReadOperations,
  DirectoryScanCloneLocator,
  DispatchOutcomeSchema,
  DispatchRequestSchema,
  DocOperation,
  DocOperationInputSchema,
  DocOperationOutputSchema,
  DuplicateOperationIdError,
  FileInstructionCatalog,
  ImplementationReportSchema,
  InstructionsUnavailableError,
  InvalidWorkerReportError,
  LaunchOperationAccessPolicy,
  ManifestCliRouteCoverage,
  MapOperationRegistry,
  OperationAccessDeniedError,
  OperationCliError,
  OperationEffectSchema,
  OperationEnvelopeSchema,
  OperationErrorSchema,
  OperationIdSchema,
  OperationInputError,
  OperationOutputError,
  QaInstructionsNotFoundError,
  QuestionRequestSchema,
  ReadinessOptionsSchema,
  ReportModeSchema,
  ReviewTriageReportSchema,
  RunContextSchema,
  RuntimeSnapshotSchema,
  SiblingSkillRequestSchema,
  UnknownInstructionError,
  UnknownOperationError,
  UnsafeInstructionPathError,
  VerificationReportSchema,
  VerifiedImplementationLoop,
  WorkerReportCodec,
  WorkflowEvidenceSchema,
  WorkflowSchema,
  cliRouteCoverage,
  instructionCatalog,
  workerReportCodec
};
