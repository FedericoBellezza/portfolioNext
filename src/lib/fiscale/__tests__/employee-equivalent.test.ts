import { describe, expect, it } from "vitest";
import {
  businessYear,
  contributionOutlook,
  employeeEquivalent,
  employeePay,
  etfPlan,
  irpefGross,
  matchingInvestment,
  monthsSinceStart,
  pensionGaps,
  retirementPlan,
  withoutBenefits,
} from "../employee-equivalent";
import { toCents } from "../money";
import { DEFAULT_PROFILE } from "../tax-config";

const profile = { ...DEFAULT_PROFILE, inpsReduction50NewEnrollmentActive: true };
const business = businessYear({ year: 2026, revenue: toCents(31_990), profile, otherCosts: toCents(97.26) });

describe("employee equivalent", () => {
  it("applies the 2026 IRPEF brackets", () => {
    expect(irpefGross(toCents(28_000))).toBe(toCents(6_440));
    expect(irpefGross(toCents(60_000))).toBe(toCents(6_440 + 22_000 * 0.33 + 10_000 * 0.43));
  });

  it("computes a 30.000 € salary", () => {
    const e = employeePay(toCents(30_000), 0.02);
    expect(e.inps).toBe(toCents(2_757));
    // 6.265,89 of IRPEF − 1.979,32 − 65 of work credit − 1.000 of cuneo.
    expect(e.irpef).toBeCloseTo(toCents(3_221.57), -2);
    expect(e.net).toBeGreaterThan(toCents(23_400));
    expect(e.net).toBeLessThan(toCents(23_550));
    expect(e.tfrGross).toBe(toCents(2_072.22));
    expect(e.pension).toBe(toCents(9_900));
  });

  it("counts fewer pension months with the 50% reduction", () => {
    expect(business.creditedMonths).toBe(6);
    const full = businessYear({ year: 2026, revenue: toCents(31_990), profile: withoutBenefits(profile), otherCosts: 0 });
    expect(full.creditedMonths).toBe(12);
    expect(full.net).toBeLessThan(business.net);
  });

  it("finds the salary worth the same, with and without matching the pension", () => {
    const spend = employeeEquivalent(business, 0, 0.02);
    expect(Math.abs(spend.employee.net + spend.employee.tfrNet - business.net)).toBeLessThan(toCents(5));

    const matched = employeeEquivalent(business, "pension", 0.02);
    expect(matched.invest).toBe(matched.employee.pension - business.pension);
    expect(Math.abs(matched.employee.net + matched.employee.tfrNet - matched.spendable)).toBeLessThan(toCents(5));
    expect(matched.employee.gross).toBeLessThan(spend.employee.gross);
  });

  it("works out the gap year by year until 67", () => {
    const gaps = pensionGaps(27, toCents(8_549), { year: 2026, revenue: toCents(31_990), profile, otherCosts: 0 });
    expect(gaps).toHaveLength(40);
    // 2027 has the 50% reduction, 2030 has not: less is missing then.
    expect(gaps[0]).toBeGreaterThan(gaps[3]);
    expect(pensionGaps(70, toCents(8_549), { year: 2026, revenue: toCents(31_990), profile, otherCosts: 0 })).toEqual([]);
  });

  it("asks for less each month with more years or a higher return", () => {
    const gaps = (years: number) => Array.from({ length: years }, () => toCents(3_400));
    expect(etfPlan(gaps(40)).monthly).toBeLessThan(etfPlan(gaps(30)).monthly);
    expect(etfPlan(gaps(40), 0.0464).monthly).toBeGreaterThan(etfPlan(gaps(40)).monthly);
    expect(etfPlan([])).toEqual({ years: 0, missingPension: 0, monthly: 0, capital: 0 });
  });

  it("matches the pension with the ETF when the age is known", () => {
    const input = { year: 2026, revenue: toCents(31_990), profile, otherCosts: toCents(97.26) };
    const sameEuros = employeeEquivalent(business, "pension", 0.02);
    const etf = employeeEquivalent(business, matchingInvestment(27, input), 0.02);
    expect(etf.invest).toBe(12 * etfPlan(pensionGaps(27, etf.employee.pension, input)).monthly);
    expect(etf.invest).toBeLessThan(sameEuros.invest);
    expect(etf.employee.gross).toBeGreaterThan(sameEuros.employee.gross);
    expect(matchingInvestment(null, input)).toBe("pension");
    expect(matchingInvestment(70, input)).toBe("pension");
  });

  it("adds up the credited months until 67", () => {
    const input = { year: 2026, revenue: toCents(31_990), profile, otherCosts: 0 };
    const reduced = contributionOutlook(27, input);
    expect(reduced.possible).toBe(40 * 12);
    expect(reduced.months).toBeLessThan(reduced.possible);
    const full = contributionOutlook(27, { ...input, profile: withoutBenefits(profile) });
    expect(full.months).toBe(full.possible);
    expect(contributionOutlook(70, input)).toEqual({ months: 0, possible: 0 });
  });

  it("ends up with the employee's pension at retirement", () => {
    const input = { year: 2026, revenue: toCents(31_990), profile, otherCosts: 0 };
    const r = retirementPlan(27, toCents(8_549), input);
    expect(r.calendarYear).toBe(2066);
    expect(Math.abs(r.inps + r.etfIncome - r.employeeInps)).toBeLessThan(toCents(2));
    expect(r.etf.capital).toBeGreaterThan(r.paid);
  });

  it("counts the whole months since the opening", () => {
    expect(monthsSinceStart("2025-11-06", "2026-12-04")).toBe(12);
    expect(monthsSinceStart("2025-11-06", "2026-12-06")).toBe(13);
    expect(monthsSinceStart("2026-12-06", "2026-01-01")).toBe(0);
  });

  it("takes the unpaid days off the revenue", () => {
    const off = businessYear({ year: 2026, revenue: toCents(25_200), profile, otherCosts: 0, unpaidDaysOff: 25 });
    expect(off.revenue).toBe(toCents(22_700));
  });
});
