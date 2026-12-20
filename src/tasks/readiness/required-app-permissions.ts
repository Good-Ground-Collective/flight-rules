/** The installation permissions the app needs, by the names GitHub reports them under, with the lowest level that suffices. */
export const requiredAppPermissions: Readonly<Record<string, "read" | "write">> = {
  contents: "write",
  pull_requests: "write",
  issues: "write",
  actions: "write",
  workflows: "write",
  discussions: "write",
  checks: "read",
  statuses: "read",
  metadata: "read",
  organization_projects: "write",
  members: "read",
};
