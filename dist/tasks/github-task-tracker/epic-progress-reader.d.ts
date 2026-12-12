import type { graphql } from "@octokit/graphql";
import { z } from "zod";
export type GraphqlClient = ReturnType<typeof graphql.defaults>;
declare const ReaderPropsSchema: z.ZodObject<{
    gql: z.ZodCustom<import("@octokit/graphql/types").graphql, import("@octokit/graphql/types").graphql>;
    owner: z.ZodString;
    repo: z.ZodString;
    isDone: z.ZodCustom<(issue: DoneCandidate) => boolean, (issue: DoneCandidate) => boolean>;
}, z.core.$strip>;
/** What decides whether a ticket is finished: its issue state and label names. */
export interface DoneCandidate {
    state: string;
    labels: string[];
}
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
        labels: Array<{
            name: string;
        }>;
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
    read(issueNumber: number): Promise<EpicProgressSnapshot>;
}
/**
 * Reads an epic's title, every ticket under it and what blocks each ticket
 * with one GraphQL request per 100 tickets. A finished ticket has no blockers.
 * An unfinished ticket with more blockers than one page holds costs one
 * further request per extra page.
 */
export declare class GraphqlEpicProgressReader implements EpicProgressReader {
    private readonly gql;
    private readonly owner;
    private readonly repo;
    private readonly isDone;
    constructor(props: z.input<typeof ReaderPropsSchema>);
    read(issueNumber: number): Promise<EpicProgressSnapshot>;
    private allBlockers;
    private blockerNumbers;
}
export {};
