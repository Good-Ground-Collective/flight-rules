import { z } from "zod";
export declare const IssueRepositorySchema: z.ZodObject<{
    name: z.ZodString;
    owner: z.ZodObject<{
        login: z.ZodString;
    }, z.core.$strip>;
}, z.core.$strip>;
export declare const BlockerPageSchema: z.ZodObject<{
    pageInfo: z.ZodObject<{
        hasNextPage: z.ZodBoolean;
        endCursor: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>;
    nodes: z.ZodArray<z.ZodNullable<z.ZodObject<{
        number: z.ZodNumber;
        repository: z.ZodObject<{
            name: z.ZodString;
            owner: z.ZodObject<{
                login: z.ZodString;
            }, z.core.$strip>;
        }, z.core.$strip>;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export declare const EpicPageSchema: z.ZodObject<{
    repository: z.ZodObject<{
        issue: z.ZodObject<{
            title: z.ZodString;
            state: z.ZodPipe<z.ZodString, z.ZodTransform<string, string>>;
            subIssues: z.ZodObject<{
                pageInfo: z.ZodObject<{
                    hasNextPage: z.ZodBoolean;
                    endCursor: z.ZodNullable<z.ZodString>;
                }, z.core.$strip>;
                nodes: z.ZodArray<z.ZodNullable<z.ZodPipe<z.ZodObject<{
                    number: z.ZodNumber;
                    repository: z.ZodObject<{
                        name: z.ZodString;
                        owner: z.ZodObject<{
                            login: z.ZodString;
                        }, z.core.$strip>;
                    }, z.core.$strip>;
                    title: z.ZodString;
                    state: z.ZodString;
                    body: z.ZodNullable<z.ZodString>;
                    updatedAt: z.ZodString;
                    labels: z.ZodObject<{
                        nodes: z.ZodArray<z.ZodNullable<z.ZodObject<{
                            name: z.ZodString;
                        }, z.core.$strip>>>;
                    }, z.core.$strip>;
                    blockedBy: z.ZodObject<{
                        pageInfo: z.ZodObject<{
                            hasNextPage: z.ZodBoolean;
                            endCursor: z.ZodNullable<z.ZodString>;
                        }, z.core.$strip>;
                        nodes: z.ZodArray<z.ZodNullable<z.ZodObject<{
                            number: z.ZodNumber;
                            repository: z.ZodObject<{
                                name: z.ZodString;
                                owner: z.ZodObject<{
                                    login: z.ZodString;
                                }, z.core.$strip>;
                            }, z.core.$strip>;
                        }, z.core.$strip>>>;
                    }, z.core.$strip>;
                }, z.core.$strip>, z.ZodTransform<{
                    issue: {
                        number: number;
                        owner: string;
                        repo: string;
                        title: string;
                        state: string;
                        body: string | null;
                        labels: {
                            name: string;
                        }[];
                        updatedAt: string;
                    };
                    blockers: {
                        pageInfo: {
                            hasNextPage: boolean;
                            endCursor: string | null;
                        };
                        nodes: ({
                            number: number;
                            repository: {
                                name: string;
                                owner: {
                                    login: string;
                                };
                            };
                        } | null)[];
                    };
                }, {
                    number: number;
                    repository: {
                        name: string;
                        owner: {
                            login: string;
                        };
                    };
                    title: string;
                    state: string;
                    body: string | null;
                    updatedAt: string;
                    labels: {
                        nodes: ({
                            name: string;
                        } | null)[];
                    };
                    blockedBy: {
                        pageInfo: {
                            hasNextPage: boolean;
                            endCursor: string | null;
                        };
                        nodes: ({
                            number: number;
                            repository: {
                                name: string;
                                owner: {
                                    login: string;
                                };
                            };
                        } | null)[];
                    };
                }>>>>;
            }, z.core.$strip>;
        }, z.core.$strip>;
    }, z.core.$strip>;
}, z.core.$strip>;
export declare const BlockerPageResponseSchema: z.ZodObject<{
    repository: z.ZodObject<{
        issue: z.ZodObject<{
            blockedBy: z.ZodObject<{
                pageInfo: z.ZodObject<{
                    hasNextPage: z.ZodBoolean;
                    endCursor: z.ZodNullable<z.ZodString>;
                }, z.core.$strip>;
                nodes: z.ZodArray<z.ZodNullable<z.ZodObject<{
                    number: z.ZodNumber;
                    repository: z.ZodObject<{
                        name: z.ZodString;
                        owner: z.ZodObject<{
                            login: z.ZodString;
                        }, z.core.$strip>;
                    }, z.core.$strip>;
                }, z.core.$strip>>>;
            }, z.core.$strip>;
        }, z.core.$strip>;
    }, z.core.$strip>;
}, z.core.$strip>;
