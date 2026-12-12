import { z } from "zod";

const PageInfoSchema = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullable(),
});

export const BlockerPageSchema = z.object({
  pageInfo: PageInfoSchema,
  nodes: z.array(z.object({ number: z.number() }).nullable()),
});

const SubIssueNodeSchema = z
  .object({
    number: z.number(),
    title: z.string(),
    state: z.string(),
    body: z.string().nullable(),
    updatedAt: z.string(),
    labels: z.object({ nodes: z.array(z.object({ name: z.string() }).nullable()) }),
    blockedBy: BlockerPageSchema,
  })
  .transform((node) => ({
    issue: {
      number: node.number,
      title: node.title,
      state: node.state.toLowerCase(),
      body: node.body,
      labels: node.labels.nodes.flatMap((label) => (label === null ? [] : [{ name: label.name }])),
      updatedAt: node.updatedAt,
    },
    blockers: node.blockedBy,
  }));

export const EpicPageSchema = z.object({
  repository: z.object({
    issue: z.object({
      title: z.string(),
      state: z.string().transform((state) => state.toLowerCase()),
      subIssues: z.object({
        pageInfo: PageInfoSchema,
        nodes: z.array(SubIssueNodeSchema.nullable()),
      }),
    }),
  }),
});

export const BlockerPageResponseSchema = z.object({
  repository: z.object({ issue: z.object({ blockedBy: BlockerPageSchema }) }),
});
