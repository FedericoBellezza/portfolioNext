/**
 * "Se fossi dipendente": which gross salary (RAL) leaves an employee with the
 * same value as this forfettario business. Pure, no I/O, integer cents.
 *
 *   Employee value = net pay + net TFR set aside
 *   Business value = net of the year − what has to be invested apart
 *
 * An estimate for a private-sector white-collar, full time, full year, with no
 * dependants or other income. Paid holidays and leave are part of the RAL.
 */

import { applyRate, roundCents, type Cents } from "./money";
import { computeTaxYear } from "./tax-calculator";
import { CHAMBER_OF_COMMERCE_FEE, getInpsParams, type FiscalProfile } from "./tax-config";

/** Employee parameters of 2026 (IRPEF art. 11 and 13 TUIR, L. 207/2024, L. di bilancio 2026). */
export const EMPLOYEE = {
  year: 2026,
  /** [up to, rate] */
  irpefBrackets: [
    [2_800_000, 0.23],
    [5_000_000, 0.33],
    [Infinity, 0.43],
  ] as const,
  /** Employee share of INPS, plus 1% above the first pensionable band. */
  inpsRate: 0.0919,
  inpsExtraRate: 0.01,
  inpsExtraAbove: 5_622_400,
  /** Whole IVS contribution credited to the pension (employee + employer). */
  pensionRate: 0.33,
  maximumIncome: 12_229_500,
  /** TFR: gross salary / 13.5, less 0.5% of the salary withheld by law. */
  tfrDivisor: 13.5,
  tfrWithholding: 0.005,
  /** Four weeks of holidays and about 104 hours of paid leave, on 40 hours a week. */
  holidayHours: 160,
  leaveHours: 104,
  yearlyHours: 2_080,
  /** Working days of a year, to price the days a business stops without invoicing. */
  workingDays: 252,
} as const;

export function irpefGross(taxable: Cents): Cents {
  let tax = 0;
  let from = 0;
  for (const [upTo, rate] of EMPLOYEE.irpefBrackets) {
    if (taxable <= from) break;
    tax += (Math.min(taxable, upTo) - from) * rate;
    from = upTo;
  }
  return roundCents(tax);
}

/** Employment tax credit (art. 13 c. 1 TUIR), with the 65 € add-on. */
function workCredit(x: Cents): Cents {
  let credit = 0;
  if (x <= 1_500_000) credit = 195_500;
  else if (x <= 2_800_000) credit = 191_000 + 119_000 * ((2_800_000 - x) / 1_300_000);
  else if (x <= 5_000_000) credit = 191_000 * ((5_000_000 - x) / 2_200_000);
  if (x > 2_500_000 && x <= 3_500_000) credit += 6_500;
  return roundCents(credit);
}

/** "Cuneo fiscale" of L. 207/2024: a tax-free sum up to 20k, a further credit from 20k to 40k. */
function wedgeRelief(x: Cents): { bonus: Cents; credit: Cents } {
  if (x <= 2_000_000) {
    const rate = x <= 850_000 ? 0.071 : x <= 1_500_000 ? 0.053 : 0.048;
    return { bonus: applyRate(x, rate), credit: 0 };
  }
  if (x <= 3_200_000) return { bonus: 0, credit: 100_000 };
  if (x <= 4_000_000) return { bonus: 0, credit: roundCents(100_000 * ((4_000_000 - x) / 800_000)) };
  return { bonus: 0, credit: 0 };
}

export interface EmployeePay {
  gross: Cents;
  inps: Cents;
  irpef: Cents;
  surtaxes: Cents;
  /** Tax-free sums paid in the payslip (cuneo, trattamento integrativo). */
  bonus: Cents;
  /** Net paid in the payslips of the year. */
  net: Cents;
  tfrGross: Cents;
  tfrNet: Cents;
  /** Contributions credited to the pension in the year. */
  pension: Cents;
  /** Part of the gross that pays holidays and leave. */
  paidTimeOff: Cents;
}

export function employeePay(gross: Cents, surtaxRate: number): EmployeePay {
  const capped = Math.min(gross, EMPLOYEE.maximumIncome);
  const inps = roundCents(
    capped * EMPLOYEE.inpsRate + Math.max(0, capped - EMPLOYEE.inpsExtraAbove) * EMPLOYEE.inpsExtraRate,
  );
  const taxable = Math.max(0, gross - inps);
  const grossTax = irpefGross(taxable);
  const relief = wedgeRelief(taxable);
  const work = workCredit(taxable);
  const irpef = Math.max(0, grossTax - work - relief.credit);
  const surtaxes = irpef > 0 ? applyRate(taxable, surtaxRate) : 0;
  // Trattamento integrativo, up to 15k.
  const supplement = taxable <= 1_500_000 && grossTax > work - 7_500 ? 120_000 : 0;
  const bonus = relief.bonus + supplement;

  const tfrGross = roundCents(gross / EMPLOYEE.tfrDivisor - gross * EMPLOYEE.tfrWithholding);
  // Taxed apart, at the average IRPEF rate of the "reference income" (yearly accrual × 12).
  const reference = tfrGross * 12;
  const tfrRate = reference > 0 ? irpefGross(reference) / reference : 0;

  return {
    gross,
    inps,
    irpef,
    surtaxes,
    bonus,
    net: gross - inps - irpef - surtaxes + bonus,
    tfrGross,
    tfrNet: tfrGross - applyRate(tfrGross, tfrRate),
    pension: applyRate(capped, EMPLOYEE.pensionRate),
    paidTimeOff: roundCents((gross * (EMPLOYEE.holidayHours + EMPLOYEE.leaveHours)) / EMPLOYEE.yearlyHours),
  };
}

export interface BusinessYear {
  revenue: Cents;
  inps: Cents;
  tax: Cents;
  otherCosts: Cents;
  net: Cents;
  /** Contributions credited to the pension (IVS only: maternity does not count). */
  pension: Cents;
  /** Months of contributions credited, out of 12: fewer when less than the full minimum is paid. */
  creditedMonths: number;
}

export interface BusinessInput {
  year: number;
  revenue: Cents;
  profile: FiscalProfile;
  /** INAIL, accountant, software, equipment. The chamber fee is added here. */
  otherCosts: Cents;
  /** Working days a year of holidays or leave that are not invoiced. */
  unpaidDaysOff?: number;
}

/** One steady year of the business: the contributions of the year are the ones deducted. */
export function businessYear(input: BusinessInput): BusinessYear {
  const { year, profile } = input;
  const days = Math.min(Math.max(input.unpaidDaysOff ?? 0, 0), EMPLOYEE.workingDays);
  const revenue = roundCents(input.revenue * (1 - days / EMPLOYEE.workingDays));
  const first = computeTaxYear({ year, grossRevenue: revenue, inpsDeducted: 0, profile });
  const r = computeTaxYear({ year, grossRevenue: revenue, inpsDeducted: first.inpsDue.total, profile });

  const { params, activeMonths, total } = r.inpsDue;
  const pension = Math.max(0, total - params.maternityMonthly * activeMonths);
  const fullMinimum = (params.minimumIncome * params.rate * activeMonths) / 12;
  const otherCosts = input.otherCosts + CHAMBER_OF_COMMERCE_FEE;
  return {
    revenue,
    inps: total,
    tax: r.substituteTax,
    otherCosts,
    net: r.netAccrual - otherCosts,
    pension,
    // Art. 2 c. 29 L. 335/1995 (INPS circ. 83/2025 for the 50% reduction).
    creditedMonths: fullMinimum > 0 ? Math.min(activeMonths, Math.floor((activeMonths * pension) / fullMinimum)) : 0,
  };
}

export interface Equivalent {
  employee: EmployeePay;
  /** What the business has to invest apart in a year. */
  invest: Cents;
  /** What is left of the business net after investing. */
  spendable: Cents;
}

/**
 * What the business invests a year: `"pension"` the same euros the employee gets
 * more in contributions, a number that much, or a function of the employee
 * compared with (see `matchingInvestment`).
 */
export type InvestGoal = "pension" | Cents | ((employee: EmployeePay) => Cents);

export function employeeEquivalent(business: BusinessYear, goal: InvestGoal, surtaxRate: number): Equivalent {
  const investFor = (e: EmployeePay) => {
    if (typeof goal === "function") return goal(e);
    return goal === "pension" ? Math.max(0, e.pension - business.pension) : goal;
  };
  // Smallest salary worth as much as the business, by bisection to the euro.
  let low = 0;
  let high = 50_000_000;
  while (high - low > 100) {
    const mid = Math.round((low + high) / 2);
    const e = employeePay(mid, surtaxRate);
    if (e.net + e.tfrNet + investFor(e) < business.net) low = mid;
    else high = mid;
  }
  const employee = employeePay(Math.round(high / 100) * 100, surtaxRate);
  const invest = investFor(employee);
  return { employee, invest, spendable: business.net - invest };
}

/** The profile once the start-up rate and the INPS reductions are over. */
export function withoutBenefits(profile: FiscalProfile): FiscalProfile {
  return { ...profile, startupYears: 0, inpsReduction35Active: false, inpsReduction50NewEnrollmentActive: false };
}

/** Assumptions of the ETF plan. Money in today's euros unless said otherwise. */
export const ETF_PLAN = {
  retirementAge: 67,
  /** Coefficiente di trasformazione at 67, biennium 2025-2026. */
  conversion: 0.05608,
  /** INPS revaluation of the contributions above inflation (follows GDP). */
  inpsRealGrowth: 0.01,
  pensionTax: 0.23,
  inflation: 0.02,
  /** MSCI World in EUR, net dividends, yearly from 29/12/2000 (MSCI factsheet, November 2026). */
  historicalReturn: 0.0664,
  /** ETF running costs plus the 0.2% stamp duty on securities. */
  costs: 0.004,
  gainsTax: 0.26,
  /** Share of the capital drawn each year once retired. */
  withdrawal: 0.04,
} as const;

export interface EtfPlan {
  years: number;
  /** Net monthly pension the employee would have on top of the business owner's. */
  missingPension: Cents;
  /** To invest each month, raised with inflation, to get that same income from the ETF. */
  monthly: Cents;
  /** What those payments are worth at retirement, after the tax on the gains. */
  capital: Cents;
}

/** Net monthly pension (over 12 months) from one contribution per year up to retirement. */
export function netMonthlyPension(contributions: Cents[]): Cents {
  const montante = contributions.reduce((m, c) => m * (1 + ETF_PLAN.inpsRealGrowth) + c, 0);
  return roundCents((montante * ETF_PLAN.conversion * (1 - ETF_PLAN.pensionTax)) / 12);
}

/**
 * `gaps`: contributions the employee gets more, one per year left to retirement.
 * `nominalReturn`: yearly return of the ETF before costs, taxes and inflation.
 */
export function etfPlan(gaps: Cents[], nominalReturn: number = ETF_PLAN.historicalReturn): EtfPlan {
  const years = gaps.length;
  if (years === 0) return { years, missingPension: 0, monthly: 0, capital: 0 };
  const missingPension = netMonthlyPension(gaps);

  // What 100 € a month become: gains taxed on the way out, then back to today's euros.
  const unit = 10_000;
  const r = nominalReturn - ETF_PLAN.costs;
  let value = 0;
  let paid = 0;
  for (let t = 0; t < years; t++) {
    const yearly = unit * 12 * (1 + ETF_PLAN.inflation) ** t;
    value = value * (1 + r) + yearly * (1 + r / 2);
    paid += yearly;
  }
  const net = value - Math.max(0, value - paid) * ETF_PLAN.gainsTax;
  const capital = net / (1 + ETF_PLAN.inflation) ** years;
  const monthly = (unit * missingPension) / ((capital * ETF_PLAN.withdrawal) / 12);
  return { years, missingPension, monthly: roundCents(monthly), capital: roundCents((capital * monthly) / unit) };
}

/**
 * Contributions missing each year from next year to retirement, against an
 * employee with `employeePension` a year: the business pays more once its
 * reductions are over, so the gap is worked out year by year.
 */
export function pensionGaps(age: number, employeePension: Cents, input: BusinessInput): Cents[] {
  const years = Math.max(0, ETF_PLAN.retirementAge - Math.floor(age));
  return Array.from({ length: years }, (_, t) =>
    Math.max(0, employeePension - businessYear({ ...input, year: input.year + 1 + t }).pension),
  );
}

/**
 * Months credited from next year to retirement if the revenue stays the same:
 * the same years as `pensionGaps`. `possible` is 12 for each of those years.
 */
export function contributionOutlook(age: number, input: BusinessInput): { months: number; possible: number } {
  const years = Math.max(0, ETF_PLAN.retirementAge - Math.floor(age));
  let months = 0;
  for (let t = 0; t < years; t++) months += businessYear({ ...input, year: input.year + 1 + t }).creditedMonths;
  return { months, possible: years * 12 };
}

/**
 * Investment that gives the same pension as the employee, from an ETF at its
 * historical return. Without a usable age the years to retirement are unknown:
 * falls back to investing the same euros (`"pension"`).
 */
export function matchingInvestment(age: number | null, input: BusinessInput): InvestGoal {
  if (age === null || age < 16 || age >= ETF_PLAN.retirementAge) return "pension";
  return (employee) => 12 * etfPlan(pensionGaps(age, employee.pension, input)).monthly;
}

export interface Retirement {
  /** Calendar year the retirement age is reached. */
  calendarYear: number;
  /** Net monthly pension from the business contributions. */
  inps: Cents;
  /** The same for the employee compared with. */
  employeeInps: Cents;
  etf: EtfPlan;
  /** Put into the ETF over the years, in today's euros. */
  paid: Cents;
  /** Net monthly income drawn from the ETF capital. */
  etfIncome: Cents;
}

/** Where the ETF plan that matches the employee's pension ends up. Contributions from next year on. */
export function retirementPlan(age: number, employeePension: Cents, input: BusinessInput): Retirement {
  const gaps = pensionGaps(age, employeePension, input);
  const own = gaps.map((_, t) => businessYear({ ...input, year: input.year + 1 + t }).pension);
  const etf = etfPlan(gaps);
  return {
    calendarYear: input.year + etf.years,
    inps: netMonthlyPension(own),
    employeeInps: netMonthlyPension(gaps.map(() => employeePension)),
    etf,
    paid: etf.monthly * 12 * etf.years,
    etfIncome: roundCents((etf.capital * ETF_PLAN.withdrawal) / 12),
  };
}

/** Whole months from the opening of the activity to today (ISO dates). */
export function monthsSinceStart(startDate: string, today: string): number {
  const [y0, m0, d0] = startDate.split("-").map(Number);
  const [y, m, d] = today.split("-").map(Number);
  return Math.max(0, (y - y0) * 12 + (m - m0) - (d < d0 ? 1 : 0));
}

/** Year compared: a full one, so the one after the start when the activity is new. */
export function comparisonYear(current: number, profile: FiscalProfile): number {
  return Math.max(current, Number(profile.activityStartDate.slice(0, 4)) + 1);
}

/** Starting figures of the comparison, from the dashboard: the overview and the page use the same. */
export function comparisonDefaults(model: {
  invoicedYtd: Cents;
  monthlyNet: { yearRevenue: Cents; basis: "last12" | "pace" } | null;
  last12: { from: string; to: string } | null;
  inail: { amount: Cents };
  expensesYtd: Cents;
}) {
  return {
    /** Last 12 months, or the current pace while the history is shorter. */
    yearRevenue: model.monthlyNet?.yearRevenue ?? model.invoicedYtd,
    /** Months counted; null when the projection is used. */
    period: model.last12 ? { from: model.last12.from, to: model.last12.to } : null,
    otherCosts: model.inail.amount + model.expensesYtd,
  };
}

/** Regional plus municipal IRPEF surtaxes: an indicative figure, editable in the page. */
export const DEFAULT_SURTAX_RATE = 0.02;

export function inpsYearIsVerified(year: number): boolean {
  return getInpsParams(year).verified;
}
