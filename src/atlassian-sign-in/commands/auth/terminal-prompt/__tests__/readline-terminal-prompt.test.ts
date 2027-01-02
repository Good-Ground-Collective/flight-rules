import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { ReadlineTerminalPrompt } from "../readline-terminal-prompt.js";

const terminal = () => {
  const setRawMode = vi.fn();
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode });
  const output = new PassThrough();
  let shown = "";
  output.on("data", (chunk) => (shown += String(chunk)));

  return { input, setRawMode, shown: () => shown, prompt: new ReadlineTerminalPrompt({ input, output }) };
};

describe("the terminal prompt", () => {
  it("reads a pasted line longer than a terminal's line mode holds, in raw mode and without showing it", async () => {
    const { input, setRawMode, shown, prompt } = terminal();
    const pasted = `http://127.0.0.1:5000/callback?ticket=${"t".repeat(5000)}`;
    const lines: string[] = [];
    const reading = prompt.readHiddenLines({ onLine: (line) => lines.push(line), onInterrupt: () => undefined });

    input.write(`${pasted}\r`);

    await expect.poll(() => lines).toEqual([pasted]);
    expect(setRawMode).toHaveBeenLastCalledWith(true);
    expect(shown()).toBe("");
    reading.close();
    expect(setRawMode).toHaveBeenLastCalledWith(false);
  });

  it("reports Ctrl-C", async () => {
    const { input, prompt } = terminal();
    const onInterrupt = vi.fn();
    const reading = prompt.readHiddenLines({ onLine: () => undefined, onInterrupt });

    input.write("\u0003");

    await expect.poll(() => onInterrupt.mock.calls.length).toBe(1);
    reading.close();
  });

  it("gives the answer to a question", async () => {
    const { input, shown, prompt } = terminal();

    const answer = prompt.ask("Which one? ");
    input.write("2\r");

    await expect(answer).resolves.toBe("2");
    expect(shown()).toContain("Which one? ");
  });

  it.each([
    ["Ctrl-C", "\u0003"],
    ["Ctrl-D", "\u0004"],
  ])("gives no answer after %s", async (_key, typed) => {
    const { input, prompt } = terminal();

    const answer = prompt.ask("Which one? ");
    input.write(typed);

    await expect(answer).resolves.toBeUndefined();
  });
});
