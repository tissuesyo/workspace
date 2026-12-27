import { expect, it } from "vitest";
import { requireComplete, summarize } from "../tools/statistics.mjs";

it("OPS-04 gives nearest-rank percentiles", () => {
  const times = Array.from({ length: 100 }, (_, i) => 100 - i);
  expect(summarize(times)).toEqual({ samples: 100, p50: 50, p95: 95, p99: 99, max: 100 });
});

it("OPS-04 refuses an incomplete measurement", () => {
  expect(() => requireComplete("steady", 100, 0, 100)).not.toThrow();
  expect(() => requireComplete("steady", 100, 1, 100)).toThrow("not valid");
  expect(() => requireComplete("steady", 99, 0, 100)).toThrow("not valid");
});
