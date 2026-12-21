/** `asOwner` runs the command with the owner's own gh login: no installation token and no token variables from the environment. */
export interface ExecFileOptions {
  asOwner?: boolean
}

export type ExecFileFn = (
  file: string,
  args: readonly string[],
  options?: ExecFileOptions,
) => Promise<{ stdout: string; stderr: string }>
