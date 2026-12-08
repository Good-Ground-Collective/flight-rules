import { z } from 'zod';
/**
 * The validated shape of a pull request the CLI will open. Title parts mirror
 * the conventional-commit vocabulary; the body fields (`whatWasChanged`,
 * `whyWasItChanged`, `otsMaterials`, `ticketId`, `ticketUrl`) and their length
 * budget are the standards package's `pullRequestBodyFieldsSchema`, which
 * renders to the four human-facing sections (What / Why / OTS Materials /
 * Ticket Link) defined in docs/pr-body-format.md; branch/reviewer/label fields
 * are PR API parameters, not body content.
 *
 * The prose fields are authored upstream by the tech-writer agent — this
 * schema guarantees the skeleton and the length budget, not the wording.
 */
export declare const PullRequestTemplateSchema: z.ZodObject<{
    closes: z.ZodOptional<z.ZodArray<z.ZodString>>;
    baseBranch: z.ZodString;
    headBranch: z.ZodString;
    reviewers: z.ZodDefault<z.ZodArray<z.ZodString>>;
    labels: z.ZodDefault<z.ZodArray<z.ZodString>>;
    whatWasChanged: z.ZodArray<z.ZodString>;
    whyWasItChanged: z.ZodString;
    otsMaterials: z.ZodOptional<z.ZodString>;
    ticketId: z.ZodOptional<z.ZodString>;
    ticketUrl: z.ZodOptional<z.ZodURL>;
    type: z.ZodEnum<{
        docs: "docs";
        feat: "feat";
        fix: "fix";
        perf: "perf";
        refactor: "refactor";
        test: "test";
        build: "build";
        ci: "ci";
        chore: "chore";
        style: "style";
        revert: "revert";
    }>;
    scope: z.ZodString;
    description: z.ZodString;
}, z.core.$strip>;
export type PullRequestTemplate = z.infer<typeof PullRequestTemplateSchema>;
export interface RenderedPullRequest {
    title: string;
    body: string;
}
export interface PullRequestBuilder {
    build(input: PullRequestTemplate): RenderedPullRequest;
}
/**
 * Renders a validated template into a deterministic PR title and markdown body.
 * Same input always yields byte-identical output. The body is the standards
 * package's pull request body, built from the template's body fields and
 * rendered to markdown: "What Was Changed" and "Why Was It Changed" are always
 * present (their fields are required); "OTS Materials" and "Ticket Link"
 * appear only when their fields are supplied. The ticket link is a markdown
 * link when a URL is present, the bare id when only an id is, and the bare URL
 * when only a URL is. Each closed issue gets its own `Closes` line under
 * "Ticket Link", so the host closes it when the pull request merges.
 */
export declare class DefaultPullRequestBuilder implements PullRequestBuilder {
    build(input: PullRequestTemplate): RenderedPullRequest;
    /**
     * The standards body has no field for closing keywords, so each `Closes` line
     * is written into the Ticket Link block, which gains its heading when the
     * template has no ticket. The renderer keeps block text it does not model.
     */
    private withCloses;
}
export declare const pullRequestBuilder: PullRequestBuilder;
