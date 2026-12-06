import { Command } from "commander";
import { PreBashHook } from "../../pre-bash/pre-bash.js";
import { MissionMarkerHook } from "../../mission-marker/mission-marker-hook.js";
import { SubagentStatusRecorder } from "../../subagent-status/subagent-status.js";
export declare function createHookCommand(getHandler?: () => PreBashHook, readStdin?: () => Promise<string>, getStatusRecorder?: () => SubagentStatusRecorder, getMarkerHook?: () => MissionMarkerHook): Command;
