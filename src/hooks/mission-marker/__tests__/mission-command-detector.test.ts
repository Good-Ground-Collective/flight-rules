import { describe, expect, it } from "vitest";
import { MissionCommandDetector } from "../mission-command-detector.js";

const detector = new MissionCommandDetector();

describe("MissionCommandDetector", () => {
  it.each([
    ["flight-rules mission start epic 352", { kind: "start", scope: "epic", id: "352" }],
    ["flight-rules mission start initiative FRT-9", { kind: "start", scope: "initiative", id: "FRT-9" }],
    ["cd repo && flight-rules mission start epic 7 2>&1", { kind: "start", scope: "epic", id: "7" }],
    ["FR_X=1 flight-rules mission start epic 7 > /dev/null", { kind: "start", scope: "epic", id: "7" }],
    ["/usr/local/bin/flight-rules mission stop", { kind: "stop" }],
    ["echo done; flight-rules mission stop", { kind: "stop" }],
  ])("detects %s", (line, expected) => {
    expect(detector.detect(line)).toEqual(expected);
  });

  it.each([
    "flight-rules mission status epic 1",
    "flight-rules mission start sprint 1",
    "flight-rules mission start epic",
    "flight-rules mission start epic 1 extra",
    "flight-rules mission stop now",
    'echo "flight-rules mission stop"',
    "echo 'x; flight-rules mission stop'",
    "cat <<'EOF'\nflight-rules mission stop\nEOF",
    "grep flight-rules mission stop",
  ])("ignores %s", (line) => {
    expect(detector.detect(line)).toBeUndefined();
  });

  it("detects a command that follows a heredoc", () => {
    expect(detector.detect("cat <<EOF\nflight-rules mission stop\nEOF\nflight-rules mission start epic 3")).toEqual({
      kind: "start",
      scope: "epic",
      id: "3",
    });
  });
});
