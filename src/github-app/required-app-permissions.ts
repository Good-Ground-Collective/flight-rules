/** An installation permission the app needs, by the name GitHub reports it under, with the lowest level that suffices. */
export interface RequiredAppPermission {
  permission: string;
  level: "read" | "write";
}

/** The installation permissions the app needs, in the order they are reported. */
export const requiredAppPermissions: readonly RequiredAppPermission[] = [
  { permission: "contents", level: "write" },
  { permission: "pull_requests", level: "write" },
  { permission: "issues", level: "write" },
  { permission: "actions", level: "write" },
  { permission: "workflows", level: "write" },
  { permission: "discussions", level: "write" },
  { permission: "checks", level: "read" },
  { permission: "statuses", level: "read" },
  { permission: "metadata", level: "read" },
  { permission: "organization_projects", level: "write" },
  { permission: "members", level: "read" },
];
