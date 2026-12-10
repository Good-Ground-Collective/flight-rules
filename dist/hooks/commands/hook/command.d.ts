import { Command } from "commander";
import { PreBashHook } from "../../pre-bash/pre-bash.js";
import { MissionMarkerHook } from "../../mission-marker/mission-marker-hook.js";
import { MissionStopHook } from "../../mission-stop/mission-stop-hook.js";
import { SubagentStatusRecorder } from "../../subagent-status/subagent-status.js";
import { SessionPresenceStore } from "../../session-presence/session-presence-store.js";
import { MissionLeaseHeartbeat } from "../../mission-lease/mission-lease-heartbeat.js";
export declare function createHookCommand(getHandler?: () => PreBashHook, readStdin?: () => Promise<string>, getStatusRecorder?: () => SubagentStatusRecorder, getMarkerHook?: () => MissionMarkerHook, getStopHook?: (deadlineMs: number) => MissionStopHook, endProcess?: (exitCode: number) => void, getHeartbeat?: () => MissionLeaseHeartbeat, getPresence?: () => SessionPresenceStore): Command;
