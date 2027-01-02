import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpSignInService } from "../http-sign-in-service.js";
import { UntrustedSignInServiceError } from "../renewal-errors.js";
import { send, startFakeSignInService, type FakeSignInService } from "./fake-sign-in-service.js";
import { verifier } from "./saved-jira-login.js";

const request = { login: "sealed-1", verifier };

describe("HttpSignInService", () => {
  let service: FakeSignInService;

  beforeEach(async () => {
    service = await startFakeSignInService();
  });
  afterEach(async () => {
    vi.useRealTimers();
    await service.close();
  });

  it.each(["https://dash.doublel.studio/mc/oauth", "http://127.0.0.1:4100"])("accepts %s", (address) => {
    expect(() => new HttpSignInService({ address })).not.toThrow();
  });

  it.each(["http://dash.doublel.studio", "http://localhost:4100", "http://127.0.0.1.example.invalid", "file:///tmp/x", "not an address"])(
    "refuses %s",
    (address) => {
      expect(() => new HttpSignInService({ address })).toThrow(UntrustedSignInServiceError);
    },
  );

  it("asks under the address, whatever slashes end it", async () => {
    await new HttpSignInService({ address: `${service.address}/oauth//` }).renew(request);

    expect(service.requests[0]?.path).toBe("/oauth/refresh");
  });

  it("does not follow a redirect with the login", async () => {
    service.answer((response) => send(response, 307, {}, { Location: `${service.address}/elsewhere` }));

    await expect(new HttpSignInService({ address: service.address }).renew(request)).resolves.toEqual({
      outcome: "retry-later",
      afterSeconds: 30,
    });
    expect(service.requests).toHaveLength(1);
  });

  it("gives up on a service that has not answered in 8 seconds", async () => {
    service.answer(() => undefined);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let answered = false;

    const answer = new HttpSignInService({ address: service.address }).renew(request).finally(() => {
      answered = true;
    });
    await service.received(1);
    await vi.advanceTimersByTimeAsync(7999);
    expect(answered).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(answer).resolves.toEqual({ outcome: "retry-later", afterSeconds: 30 });
  });
});
