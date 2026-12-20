import { type GitIdentityEnvProps } from "./git-identity-env.schema.js";
/** The variables that make one git call author and commit as an identity; they beat `-c user.*` and git config. */
export declare class GitIdentityEnv {
    private readonly identity;
    constructor(props: GitIdentityEnvProps);
    variables(): Record<string, string>;
}
