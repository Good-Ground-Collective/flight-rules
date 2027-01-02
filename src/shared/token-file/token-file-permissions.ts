/** Who can reach a token file: only its owner, other users too, or unknown because the file cannot be read. */
export type TokenFilePermissions =
  | { access: "unreadable" }
  | { access: "owner-only" }
  | { access: "shared"; mode: number };
