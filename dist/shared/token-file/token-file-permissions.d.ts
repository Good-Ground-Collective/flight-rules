/** Who can reach a token file: only its owner, other users too, or unknown because the file cannot be found or inspected. */
export type TokenFilePermissions = {
    access: "unknown";
} | {
    access: "owner-only";
} | {
    access: "shared";
    mode: number;
};
