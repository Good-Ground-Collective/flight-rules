import { z } from "zod";
import { SemanticTypeSchema } from "../semantic-types.js";


export const CoAuthorSchema = z.string().regex(/^[^<>]+ <[^<>@\s]+@[^<>\s]+>$/, 'a co-author must look like "Name <email>"')

export const CommitMessageInputSchema = z.object({
    type: SemanticTypeSchema,
    scope: z.string().min(1).max(32).describe("Bare issue numbers make one-character scopes legitimate; 32 clears a 10-character tracker key plus a six-digit number."),
    description: z.string().min(2).max(50),
    body: z.string().optional(),
    model: z.string().max(72).optional(),
    footers: z.array(z.string().regex(/^[a-zA-Z0-9-]+(: |=).*$/)).default([]),
    coAuthors: z.array(CoAuthorSchema).default([])
})

export const CoAuthorTrailersPropsSchema = z.object({
    footers: z.array(z.string()).default([]),
    coAuthors: z.array(CoAuthorSchema).default([])
})

export const CommitMessageHeaderSchema = z.preprocess((arg: unknown) => {
        return z.string({ error: "Git Commit headers should be 72 characters or less"}).max(72).parse(arg);
    },
    z.templateLiteral([SemanticTypeSchema, '(', z.string(), '): ', z.string()]))

export const CommitMessageBuilderPropsSchema = z.object({
    binPath: z.string().min(1),
    agentEnv: z.string().optional(),
    /** The version the bundle was built as; defaults to the built-in one. */
    appVersion: z.string().min(1).optional()
})

export type CommitMessageInput = z.input<typeof CommitMessageInputSchema>

export type CoAuthorTrailersProps = z.input<typeof CoAuthorTrailersPropsSchema>

export type CommitMessageBuilderProps = z.infer<typeof CommitMessageBuilderPropsSchema>

