import { describe, expect, it } from "vitest";
import { last12Months } from "../data/dashboard";
import type { InvoiceRow } from "../data/types";

const invoice = (issueDate: string, total: number, status: InvoiceRow["status"] = "issued") =>
  ({ issueDate, total, status }) as InvoiceRow;

describe("last 12 months of invoices", () => {
  const history = [invoice("2025-11-28", 100), invoice("2025-12-31", 200), invoice("2026-11-30", 300), invoice("2026-12-02", 400)];

  it("counts the 12 closed months before the running one", () => {
    expect(last12Months(history, "2026-12-04")).toEqual({ revenue: 500, from: "2025-12", to: "2026-11" });
  });

  it("ignores drafts and cancelled invoices", () => {
    const more = [...history, invoice("2026-05-01", 999, "draft"), invoice("2026-05-02", 999, "cancelled")];
    expect(last12Months(more, "2026-12-04")?.revenue).toBe(500);
  });

  it("is null while the history does not cover the window", () => {
    expect(last12Months(history, "2026-10-15")).toBeNull();
    expect(last12Months([], "2026-12-04")).toBeNull();
  });
});
