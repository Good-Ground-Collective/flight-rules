import { describe, expect, it, vi } from "vitest";
import { InstallationTokenRequestHook } from "../installation-token-request-hook.js";

describe("InstallationTokenRequestHook", () => {
  it("signs each request with the token from the callback, asked for only when a request is made", async () => {
    const token = vi.fn(async () => "ghs_install");
    const hook = new InstallationTokenRequestHook({ token });
    const request = vi.fn(async () => "ok");
    expect(token).not.toHaveBeenCalled();

    await expect(hook.send(request, { headers: { accept: "json" } })).resolves.toBe("ok");

    expect(request).toHaveBeenCalledWith({ headers: { accept: "json", authorization: "token ghs_install" } });
  });

  it("writes the authorization header onto the options object it was given", async () => {
    const hook = new InstallationTokenRequestHook({ token: async () => "ghs_install" });
    const request = vi.fn(async (options: unknown) => (options === undefined ? "none" : "ok"));
    const options = { headers: { accept: "json" } as Record<string, unknown> };

    await hook.send(request, options);

    expect(request.mock.calls[0]?.[0]).toBe(options);
    expect(options.headers.authorization).toBe("token ghs_install");
  });

  it("evicts the token and repeats the request once after a 401", async () => {
    const tokens = ["stale", "fresh"];
    const token = vi.fn(async () => tokens.shift() ?? "none");
    const evictToken = vi.fn();
    const hook = new InstallationTokenRequestHook({ token, evictToken });
    const seen: unknown[] = [];
    const request = vi
      .fn()
      .mockImplementationOnce(async (o: { headers: Record<string, unknown> }) => {
        seen.push(o.headers.authorization);
        throw Object.assign(new Error("Bad credentials"), { status: 401 });
      })
      .mockImplementationOnce(async (o: { headers: Record<string, unknown> }) => {
        seen.push(o.headers.authorization);
        return "ok";
      });

    await expect(hook.send(request, {})).resolves.toBe("ok");

    expect(evictToken).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(["token stale", "token fresh"]);
  });

  it("surfaces a second 401 and other failures without retrying again", async () => {
    const hook = new InstallationTokenRequestHook({ token: async () => "t", evictToken: vi.fn() });
    const unauthorized = Object.assign(new Error("nope"), { status: 401 });
    const request = vi.fn().mockRejectedValue(unauthorized);
    await expect(hook.send(request, {})).rejects.toBe(unauthorized);
    expect(request).toHaveBeenCalledTimes(2);

    const failing = vi.fn().mockRejectedValue(Object.assign(new Error("boom"), { status: 500 }));
    await expect(hook.send(failing, {})).rejects.toThrow("boom");
    expect(failing).toHaveBeenCalledTimes(1);
  });
});
