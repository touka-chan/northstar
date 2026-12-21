/**
 * throttleLimit parsing: the production default is 120 and a bad
 * THROTTLE_LIMIT value can never disable the limit.
 */
import { DEFAULT_THROTTLE_LIMIT, throttleLimit } from "../src/common/throttle";

describe("throttleLimit", () => {
  it("defaults to 120", () => {
    expect(DEFAULT_THROTTLE_LIMIT).toBe(120);
    for (const value of [undefined, "", "   ", "abc", "0", "-5", "NaN", "Infinity"]) {
      expect(throttleLimit(value)).toBe(120);
    }
  });

  it("accepts positive numbers, floored", () => {
    expect(throttleLimit("2000")).toBe(2000);
    expect(throttleLimit("120")).toBe(120);
    expect(throttleLimit("7.9")).toBe(7);
  });
});

export {};
