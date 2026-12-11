import type { graphql } from "@octokit/graphql";
import { z } from "zod";

export type GraphqlClient = ReturnType<typeof graphql.defaults>;

const ReaderPropsSchema = z.object({
  gql: z.custom<GraphqlClient>((value) => typeof value === "function"),
  owner: z.string(),
  repo: z.string(),
});

const subIssuePageSize = 100;
const blockerPageSize = 50;

const PageInfoSchema = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullable(),
});

const BlockerPageSchema = z.object({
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
      updated_at: node.updatedAt,
    },
    blockers: node.blockedBy,
  }));

const EpicPageSchema = z.object({
  repository: z.object({
    issue: z.object({
      title: z.string(),
      subIssues: z.object({
        pageInfo: PageInfoSchema,
        nodes: z.array(SubIssueNodeSchema.nullable()),
      }),
    }),
  }),
});

const BlockerPageResponseSchema = z.object({
  repository: z.object({ issue: z.object({ blockedBy: BlockerPageSchema }) }),
});

const epicQuery = `
  query ($owner: String!, $name: String!, $number: Int!, $after: String) {
    repository(owner: $owner, name: $name) {
      issue(number: $number) {
        title
        subIssues(first: ${subIssuePageSize}, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes {
            number
            title
            state
            body
            updatedAt
            labels(first: 100) { nodes { name } }
            blockedBy(first: ${blockerPageSize}) {
              pageInfo { hasNextPage endCursor }
              nodes { number }
            }
          }
        }
      }
    }
  }
`;

const blockerQuery = `
  query ($owner: String!, $name: String!, $number: Int!, $after: String) {
    repository(owner: $owner, name: $name) {
      issue(number: $number) {
        blockedBy(first: ${blockerPageSize}, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes { number }
        }
      }
    }
  }
`;

/**
 * One ticket of an epic as GitHub reports it: the issue fields ticket mapping
 * reads, and the numbers of the tickets blocking it.
 */
export interface EpicProgressTicket {
  issue: {
    number: number;
    title: string;
    state: string;
    body: string;
    labels: Array<{ name: string }>;
    updated_at: string;
  };
  blockedBy: string[];
}

export interface EpicProgressSnapshot {
  title: string;
  tickets: EpicProgressTicket[];
}

export interface EpicProgressReader {
  read(issueNumber: number): Promise<EpicProgressSnapshot>;
}

/**
 * Reads an epic's title, every ticket under it and what blocks each ticket
 * with one GraphQL request per 100 tickets. A ticket with more blockers than
 * one page holds costs one further request per extra page.
 */
export class GraphqlEpicProgressReader implements EpicProgressReader {
  private readonly gql: GraphqlClient;
  private readonly owner: string;
  private readonly repo: string;

  constructor(props: z.input<typeof ReaderPropsSchema>) {
    const valid = ReaderPropsSchema.parse(props);
    this.gql = valid.gql;
    this.owner = valid.owner;
    this.repo = valid.repo;
  }

  async read(issueNumber: number): Promise<EpicProgressSnapshot> {
    const tickets: EpicProgressTicket[] = [];
    let after: string | null = null;

    for (;;) {
      const raw: unknown = await this.gql(epicQuery, {
        owner: this.owner,
        name: this.repo,
        number: issueNumber,
        after,
      });
      const { issue } = EpicPageSchema.parse(raw).repository;

      for (const node of issue.subIssues.nodes) {
        if (node === null) continue;
        const blockedBy = await this.allBlockers(node.issue.number, node.blockers);
        tickets.push({
          issue: { ...node.issue, body: node.issue.body ?? "" },
          blockedBy,
        });
      }

      const { hasNextPage, endCursor } = issue.subIssues.pageInfo;
      if (!hasNextPage || endCursor === null) return { title: issue.title, tickets };
      after = endCursor;
    }
  }

  private async allBlockers(issueNumber: number, first: z.output<typeof BlockerPageSchema>): Promise<string[]> {
    const numbers = this.blockerNumbers(first);
    let page = first;

    while (page.pageInfo.hasNextPage && page.pageInfo.endCursor !== null) {
      const raw: unknown = await this.gql(blockerQuery, {
        owner: this.owner,
        name: this.repo,
        number: issueNumber,
        after: page.pageInfo.endCursor,
      });
      page = BlockerPageResponseSchema.parse(raw).repository.issue.blockedBy;
      numbers.push(...this.blockerNumbers(page));
    }

    return numbers;
  }

  private blockerNumbers(page: z.output<typeof BlockerPageSchema>): string[] {
    return page.nodes.flatMap((node) => (node === null ? [] : [String(node.number)]));
  }
}
