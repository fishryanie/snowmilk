import { describe, expect, test } from "bun:test";
import { nextFixedExpenseDate } from "./fixed-expenses";

describe("monthly fixed expenses", () => {
  test("uses the end of a shorter month and restores the original day", () => {
    const february = nextFixedExpenseDate("2027-01-31", 31);
    expect(february).toBe("2027-02-28");
    expect(nextFixedExpenseDate(february, 31)).toBe("2027-03-31");
    expect(nextFixedExpenseDate("2028-01-31", 31)).toBe("2028-02-29");
  });

  test("moves to January of the next year", () => {
    expect(nextFixedExpenseDate("2026-12-14", 14)).toBe("2027-01-14");
  });
});
