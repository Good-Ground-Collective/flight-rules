import { CommitMessageInputSchema, type CommitMessageBuilderProps, type CommitMessageInput } from './commit-message.schema.js';
export { CommitMessageInputSchema };
export interface CommitMessageBuilder {
    build(input: CommitMessageInput): string;
}
export declare class DefaultCommitMessageBuilder implements CommitMessageBuilder {
    private readonly pluginVersion;
    private readonly harnessVersion;
    private readonly stripper;
    constructor(props: CommitMessageBuilderProps);
    build(input: CommitMessageInput): string;
    /**
     * The version built into the bundle, since an installed plugin ships no package.json beside its binary; a run
     * from source has only the dev placeholder, so it falls back to the package.json above the binary.
     */
    private static readPluginVersion;
    private static parseHarnessVersion;
}
