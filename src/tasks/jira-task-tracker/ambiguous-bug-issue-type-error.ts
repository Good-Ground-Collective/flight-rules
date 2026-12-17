import { z } from "zod";

const AmbiguousBugIssueTypeErrorPropsSchema = z.object({
  project: z.string(),
  candidates: z.array(z.string()).min(2),
});

export type AmbiguousBugIssueTypeErrorProps = z.infer<typeof AmbiguousBugIssueTypeErrorPropsSchema>;

/** Thrown when a project's mappings name more than one available issue type as its bug type. */
export class AmbiguousBugIssueTypeError extends Error {
  readonly project: string;
  readonly candidates: string[];

  constructor(props: AmbiguousBugIssueTypeErrorProps) {
    const { project, candidates } = AmbiguousBugIssueTypeErrorPropsSchema.parse(props);
    super(
      `Project ${project} has no Bug issue type and its mappings give more than one bug-report issue type: ${candidates.join(", ")}. Keep one mapped with format: bug-report.`,
    );
    this.name = "AmbiguousBugIssueTypeError";
    this.project = project;
    this.candidates = candidates;
  }
}
