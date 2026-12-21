/** `asOwner` runs the command with the owner's own gh login: no installation token is overlaid, and the injected environment, including any GH_TOKEN or GITHUB_TOKEN the owner supplied, reaches the child unchanged. */
export interface ExecFileOptions {
    asOwner?: boolean;
}
export type ExecFileFn = (file: string, args: readonly string[], options?: ExecFileOptions) => Promise<{
    stdout: string;
    stderr: string;
}>;
