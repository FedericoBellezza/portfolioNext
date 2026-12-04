import { describe, expect, it } from "vitest";
import { ageOn, birthDateFromTaxCode } from "../profile";

describe("birth date from the codice fiscale", () => {
  const today = "2026-12-04";

  it("reads year, month and day, for men and women", () => {
    expect(birthDateFromTaxCode("RSSMRA85T10A562S", today)).toBe("1985-12-10");
    expect(birthDateFromTaxCode("rssmra85t50a562s", today)).toBe("1985-12-10");
    expect(birthDateFromTaxCode("RSSMRA01A01A562S", today)).toBe("2001-01-01");
  });

  it("reads the omocodia letters and rejects what is not a date", () => {
    expect(birthDateFromTaxCode("RSSMRAURTMLA562S", today)).toBe("1985-12-10");
    expect(birthDateFromTaxCode("RSSMRA85B30A562S", today)).toBeNull();
    expect(birthDateFromTaxCode("", today)).toBeNull();
  });

  it("counts completed years", () => {
    expect(ageOn("1985-12-10", today)).toBe(40);
    expect(ageOn("1985-12-04", today)).toBe(41);
  });
});
