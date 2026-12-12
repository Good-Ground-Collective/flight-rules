import { describe, expect, it } from "vitest";
import { MissionSweepTargets } from "../mission-sweep-targets.js";

describe("MissionSweepTargets", () => {
  it("lists recorded repositories in the order the lists give them, then the launch root", () => {
    const targets = MissionSweepTargets.of(
      "/launch",
      [{ repository: "acme/a", mainCheckout: "/a" }],
      [
        { repository: "acme/b", mainCheckout: "/b" },
        { repository: "acme/c", mainCheckout: "/c" },
      ],
    );

    expect(targets).toEqual([{ mainCheckout: "/a", repository: "acme/a" }, { mainCheckout: "/b", repository: "acme/b" }, { mainCheckout: "/c", repository: "acme/c" }, { mainCheckout: "/launch" }]);
  });

  it("names a checkout once, under the first entry that records it, even when it is the launch root", () => {
    const targets = MissionSweepTargets.of(
      "/a",
      [{ repository: "acme/a", mainCheckout: "/a" }],
      undefined,
      [
        { repository: "acme/renamed", mainCheckout: "/a" },
        { repository: "acme/b", mainCheckout: "/b" },
      ],
    );

    expect(targets).toEqual([{ mainCheckout: "/a", repository: "acme/a" }, { mainCheckout: "/b", repository: "acme/b" }]);
  });

  it("is only the launch root when nothing is recorded, and empty with neither", () => {
    expect(MissionSweepTargets.of("/launch")).toEqual([{ mainCheckout: "/launch" }]);
    expect(MissionSweepTargets.of(undefined, undefined)).toEqual([]);
  });
});
