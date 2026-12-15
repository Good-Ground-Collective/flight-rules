/** Raised when an evidence manifest cannot be located, read, parsed, or does not follow the contract. */
export class EvidenceManifestInvalidError extends Error {
  override name = "EvidenceManifestInvalidError";
}
