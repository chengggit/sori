import { afterEach, beforeEach, expect, it, vi } from "vitest";

const invoke = vi.fn();

beforeEach(() => {
  vi.resetModules();
  invoke.mockReset();
  vi.stubGlobal("window", {
    sori: { invoke, onEvent: () => () => {} },
  });
});

afterEach(() => vi.unstubAllGlobals());

it("turns rejected envelope commands into failures", async () => {
  invoke.mockRejectedValue(new Error("Unauthorized IPC caller."));
  const { platform } = await import("./platform");

  for (const command of [
    "app:ping",
    "dictionary:view",
    "dev:emit",
    "analyzeText",
    "library:state",
  ] as const) {
    await expect(platform.invoke(command, {})).resolves.toEqual({
      ok: false,
      data: null,
      error: "Unauthorized IPC caller.",
    });
  }
});

it("turns rejected raw native commands into failures", async () => {
  invoke.mockRejectedValue(new Error("Native bridge unavailable."));
  const { platform } = await import("./platform");

  await expect(platform.invoke("dialog:openVideo")).resolves.toEqual({
    ok: false,
    data: null,
    error: "Native bridge unavailable.",
  });
});
