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
    ["flight-rules mission start epic 1 # start the mission", { kind: "start", scope: "epic", id: "1" }],
    ["flight-rules mission start \\\nepic 1", { kind: "start", scope: "epic", id: "1" }],
    ["flight-rules mission start epic 1 &&\nprintf ok", { kind: "start", scope: "epic", id: "1" }],
    ["flight-rules mission stop>/dev/null", { kind: "stop" }],
    ['flight-rules mission start epic "352">/dev/null 2>&1', { kind: "start", scope: "epic", id: "352" }],
    ["flight-rules mission start epic 1 && cat <<EOF\nbody; flight-rules mission stop\nEOF", { kind: "start", scope: "epic", id: "1" }],
    ["printf '%s\\n' '<<EOF'\nflight-rules mission stop", { kind: "stop" }],
    ["echo hi # <<EOF\nflight-rules mission stop", { kind: "stop" }],
    ["cat <<-'EOF'\n\tflight-rules mission stop\n\tEOF\nflight-rules mission start epic 4", { kind: "start", scope: "epic", id: "4" }],
    ["flight-rules mission start epic 352 --trust reviewer --trust 'bot[bot]' --base main --subset 353,354", { kind: "start", scope: "epic", id: "352" }],
    ["flight-rules mission start initiative 9 --resume", { kind: "start", scope: "initiative", id: "9" }],
    ["flight-rules mission stop initiative 11", { kind: "stop", target: { scope: "initiative", id: "11" } }],
    ["flight-rules mission stop --session abc", { kind: "stop", session: "abc" }],
    ["flight-rules mission stop --session=abc", { kind: "stop", session: "abc" }],
    ["flight-rules mission stop epic 5 --session abc", { kind: "stop", target: { scope: "epic", id: "5" }, session: "abc" }],
    ["flight-rules mission stop epic 5 --session=abc", { kind: "stop", target: { scope: "epic", id: "5" }, session: "abc" }],
    ["flight-rules mission stop --session abc epic 5", { kind: "stop", target: { scope: "epic", id: "5" }, session: "abc" }],
    ["flight-rules mission stop --session 'abc' && echo ok", { kind: "stop", session: "abc" }],
  ])("detects %s", (line, expected) => {
    expect(detector.detect(line)).toEqual([expected]);
  });

  it.each([
    "flight-rules mission status epic 1",
    "flight-rules mission start sprint 1",
    "flight-rules mission start epic",
    "flight-rules mission start epic 1 extra",
    "flight-rules mission stop now",
    "flight-rules mission stop sprint 1",
    "flight-rules mission stop epic 1 extra",
    "flight-rules mission stop --session",
    "flight-rules mission stop --session=",
    "flight-rules mission stop --session --other",
    "flight-rules mission stop --session a --session b",
    "flight-rules mission stop --session abc extra",
    "flight-rules mission stop epic --session abc",
    "flight-rules mission stop --session abc | cat",
    'echo "flight-rules mission stop"',
    "echo 'x; flight-rules mission stop'",
    "cat <<'EOF'\nflight-rules mission stop\nEOF",
    "grep flight-rules mission stop",
    "echo ok # ; flight-rules mission stop",
    "echo ok #&& flight-rules mission stop",
  ])("ignores %s", (line) => {
    expect(detector.detect(line)).toEqual([]);
  });

  it("detects a command that follows a heredoc", () => {
    expect(detector.detect("cat <<EOF\nflight-rules mission stop\nEOF\nflight-rules mission start epic 3")).toEqual([
      { kind: "start", scope: "epic", id: "3" },
    ]);
  });

  it.each([
    "true || flight-rules mission stop",
    "false && flight-rules mission start epic 1; true",
    "flight-rules mission stop || true",
    "flight-rules mission stop | cat",
    "cat | flight-rules mission stop",
    "cat |& flight-rules mission stop",
    "flight-rules mission stop &",
    "flight-rules mission stop; true",
    "flight-rules mission stop\ntrue",
    "flight-rules mission stop && true; true",
  ])("does not trust %s", (line) => {
    expect(detector.detect(line)).toEqual([]);
  });

  it.each([
    ["flight-rules mission start epic 1 && echo ok", [{ kind: "start", scope: "epic", id: "1" }]],
    ["cd x && flight-rules mission start epic 1", [{ kind: "start", scope: "epic", id: "1" }]],
    ["flight-rules mission start epic 1 && flight-rules mission stop", [{ kind: "start", scope: "epic", id: "1" }, { kind: "stop" }]],
    ["flight-rules mission stop && flight-rules mission start epic 2", [{ kind: "stop" }, { kind: "start", scope: "epic", id: "2" }]],
    ['flight-rules mission start "epic" "352"', [{ kind: "start", scope: "epic", id: "352" }]],
    ['flight-rules mission start epic "352" > /dev/null', [{ kind: "start", scope: "epic", id: "352" }]],
  ])("accepts %s", (line, expected) => {
    expect(detector.detect(line)).toEqual(expected);
  });
});
