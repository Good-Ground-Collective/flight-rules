export class MissionLeaseRepositoryError extends Error {
  override name = "MissionLeaseRepositoryError";
}

export class MissionLeaseBusyError extends Error {
  override name = "MissionLeaseBusyError";
}
