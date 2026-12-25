import type { graphql } from "@octokit/graphql";
import { z } from "zod";
import type { IssueRefCodec } from "../../git/issue-ref/github-issue-ref-codec.js";
import type { GitHubIssueRef } from "../../git/issue-ref/github-issue-ref.schema.js";
import {
  BlockerPageResponseSchema,
  EpicPageSchema,
  type BlockerPageSchema,
} from "./epic-progress-reader.schema.js";

export type GraphqlClient = ReturnType<typeof graphql.defaults>;

const ReaderPropsSchema = z.object({
  gql: z.custom<GraphqlClient>((value) => typeof value === "function"),
  refs: z.custom<IssueRefCodec>((value) => typeof value === "object" && value !== null),
  isDone: z
    .custom<(issue: DoneCandidate) => boolean>((value) => typeof value === "function")
    .describe(
      "Decides whether a ticket is finished from its issue state and label names; a finished ticket keeps only the blockers already in the epic page, and no further blocker page is read for it.",
    ),
});

/** What decides whether a ticket is finished: its issue state and label names. */
export interface DoneCandidate {
  state: string;
  labels: string[];
}

const subIssuePageSize = 100;
const blockerPageSize = 50;

const epicQuery = `
  query ($owner: String!, $name: String!, $number: Int!, $after: String) {
    repository(owner: $owner, name: $name) {
      issue(number: $number) {
        title
        state
        subIssues(first: ${subIssuePageSize}, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes {
            number
            repository { name owner { login } }
            title
            state
            body
            updatedAt
            labels(first: 100) { nodes { name } }
            blockedBy(first: ${blockerPageSize}) {
              pageInfo { hasNextPage endCursor }
              nodes { number repository { name owner { login } } }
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
          nodes { number repository { name owner { login } } }
        }
      }
    }
  }
`;

/**
 * One ticket of an epic as GitHub reports it: the issue fields ticket mapping
 * reads, and the ids of the tickets blocking it.
 */
export interface EpicProgressTicket {
  id: string;
  issue: {
    number: number;
    owner: string;
    repo: string;
    title: string;
    state: string;
    body: string;
    labels: Array<{ name: string }>;
    updatedAt: string;
  };
  blockedBy: string[];
}

export interface EpicProgressSnapshot {
  title: string;
  state: string;
  tickets: EpicProgressTicket[];
}

export interface EpicProgressReader {
  read(epic: GitHubIssueRef): Promise<EpicProgressSnapshot>;
}

/**
 * Reads an epic's title, every ticket under it and what blocks each ticket
 * with one GraphQL request per 100 tickets. A finished ticket keeps only the
 * first page of its blockers, which arrives with that request. An unfinished
 * ticket with more blockers than one page holds costs one further request per
 * extra page.
 */
export class GraphqlEpicProgressReader implements EpicProgressReader {
  private readonly gql: GraphqlClient;
  private readonly refs: IssueRefCodec;
  private readonly isDone: (issue: DoneCandidate) => boolean;

  constructor(props: z.input<typeof ReaderPropsSchema>) {
    const valid = ReaderPropsSchema.parse(props);
    this.gql = valid.gql;
    this.refs = valid.refs;
    this.isDone = valid.isDone;
  }

  async read(epic: GitHubIssueRef): Promise<EpicProgressSnapshot> {
    const tickets: EpicProgressTicket[] = [];
    let after: string | null = null;

    for (;;) {
      const raw: unknown = await this.gql(epicQuery, {
        owner: epic.owner,
        name: epic.repo,
        number: epic.number,
        after,
      });
      const { issue } = EpicPageSchema.parse(raw).repository;

      for (const node of issue.subIssues.nodes) {
        if (node === null) continue;
        const done = this.isDone({
          state: node.issue.state,
          labels: node.issue.labels.map((label) => label.name),
        });
        const ref = { owner: node.issue.owner, repo: node.issue.repo, number: node.issue.number };
        const blockedBy = done
          ? this.blockerIds(node.blockers)
          : await this.allBlockers(ref, node.blockers);
        tickets.push({
          id: this.refs.format(ref),
          issue: { ...node.issue, body: node.issue.body ?? "" },
          blockedBy,
        });
      }

      const { hasNextPage, endCursor } = issue.subIssues.pageInfo;
      if (!hasNextPage || endCursor === null)
        return { title: issue.title, state: issue.state, tickets };
      after = endCursor;
    }
  }

  private async allBlockers(
    ticket: GitHubIssueRef,
    first: z.output<typeof BlockerPageSchema>,
  ): Promise<string[]> {
    const ids = this.blockerIds(first);
    let page = first;

    while (page.pageInfo.hasNextPage && page.pageInfo.endCursor !== null) {
      const raw: unknown = await this.gql(blockerQuery, {
        owner: ticket.owner,
        name: ticket.repo,
        number: ticket.number,
        after: page.pageInfo.endCursor,
      });
      page = BlockerPageResponseSchema.parse(raw).repository.issue.blockedBy;
      ids.push(...this.blockerIds(page));
    }

    return ids;
  }

  private blockerIds(page: z.output<typeof BlockerPageSchema>): string[] {
    return page.nodes.flatMap((node) =>
      node === null
        ? []
        : [
            this.refs.format({
              owner: node.repository.owner.login,
              repo: node.repository.name,
              number: node.number,
            }),
          ],
    );
  }
}
