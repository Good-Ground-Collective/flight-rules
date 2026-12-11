/** Names a merge decision by repository and pull request number, since two repositories can both have a pull request #5. */
export declare class MergeDecisionKey {
    static of(repository: string | null, number: number): string;
}
