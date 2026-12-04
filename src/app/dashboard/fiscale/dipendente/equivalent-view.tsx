"use client";

import { useState } from "react";
import {
  businessYear,
  contributionOutlook,
  DEFAULT_SURTAX_RATE,
  EMPLOYEE,
  employeeEquivalent,
  ETF_PLAN,
  matchingInvestment,
  OLD_AGE_MIN_YEARS,
  withoutBenefits,
  withoutInpsReductions,
  type comparisonDefaults,
  type Equivalent,
} from "@/lib/fiscale/employee-equivalent";
import { toCents, type Cents } from "@/lib/fiscale/money";
import type { FiscalProfile } from "@/lib/fiscale/tax-config";
import { euro, monthYear, pct } from "../components/format";
import { card, cx, Panel } from "../components/ui";

const label = "mb-1 block text-xs font-medium text-[var(--fi-ink-2)]";
const hint = "mt-1 text-xs text-[var(--fi-muted)]";

/** Empty or invalid fields count as zero. */
const num = (s: string) => Math.max(0, Number(s.replace(",", ".")) || 0);
const asInput = (c: Cents) => String(Math.round(c / 100));

/** 332 → "27 anni e 8 mesi". */
function yearsAndMonths(months: number) {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const years = y === 1 ? "1 anno" : `${y} anni`;
  return m === 0 ? years : `${years} e ${m === 1 ? "1 mese" : `${m} mesi`}`;
}

function Field({ id, title, note, value, onChange, step = 1 }: {
  id: string;
  title: string;
  note?: React.ReactNode;
  value: string;
  onChange: (v: string) => void;
  step?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className={label}>{title}</label>
      <input id={id} type="number" inputMode="decimal" min={0} step={step} value={value} onChange={(e) => onChange(e.target.value)} />
      {note && <div className={hint}>{note}</div>}
    </div>
  );
}

function Scenario({ title, note, result, payslips, accent = false }: {
  title: string;
  note: string;
  result: Equivalent;
  payslips: number;
  accent?: boolean;
}) {
  const { employee, invest, spendable } = result;
  const soft = accent ? "text-white/80" : "text-[var(--fi-ink-2)]";
  return (
    <section className={cx("rounded-xl p-5", accent ? "bg-[var(--fi-action)] text-white" : card)}>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className={cx("mt-0.5 text-xs", soft)}>{note}</p>
      <p className="fi-num mt-4 text-[30px] font-semibold leading-none tracking-[-0.02em]">{euro(employee.net / payslips)}</p>
      <p className={cx("mt-1.5 text-sm", soft)}>netti in busta, per {payslips} mensilità</p>
      <dl className={cx("mt-4 space-y-1.5 text-sm", soft)}>
        {[
          ["RAL (lordo annuo)", euro(employee.gross)],
          ["TFR netto messo da parte, all'anno", euro(employee.tfrNet)],
          ["Tu investi a parte, al mese", euro(invest / 12)],
          ["Ti restano da spendere, al mese", euro(spendable / 12)],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt>{k}</dt>
            <dd className={cx("fi-num shrink-0 font-medium", accent ? "text-white" : "text-[var(--fi-ink)]")}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function EquivalentView({ profile, year, defaults, age: profileAge = null }: {
  profile: FiscalProfile;
  year: number;
  defaults: ReturnType<typeof comparisonDefaults>;
  /** From the codice fiscale of the profile; null when unknown. */
  age?: number | null;
}) {
  const [revenue, setRevenue] = useState(asInput(defaults.yearRevenue));
  const [costs, setCosts] = useState(asInput(defaults.otherCosts));
  const [daysOff, setDaysOff] = useState("0");
  const [surtax, setSurtax] = useState(String(DEFAULT_SURTAX_RATE * 100));
  const [payslips, setPayslips] = useState(13);
  const [own, setOwn] = useState("");

  const input = {
    year,
    revenue: toCents(num(revenue)),
    otherCosts: toCents(num(costs)),
    unpaidDaysOff: num(daysOff),
  };
  const rate = num(surtax) / 100;
  const business = businessYear({ ...input, profile });
  // With an age, the pension is matched through the ETF; without, with the same euros.
  const userAge = profileAge !== null && profileAge >= 16 && profileAge < ETF_PLAN.retirementAge ? profileAge : null;
  const matched = employeeEquivalent(business, matchingInvestment(userAge, { ...input, profile }), rate);
  const sameEuros = employeeEquivalent(business, "pension", rate);
  const spend = employeeEquivalent(business, 0, rate);
  const custom = num(own) > 0 ? employeeEquivalent(business, toCents(num(own) * 12), rate) : null;

  const laterInput = { ...input, profile: withoutBenefits(profile) };
  const later = businessYear(laterInput);
  const laterMatched = employeeEquivalent(later, matchingInvestment(userAge, laterInput), rate);

  const reduced = profile.inpsReduction35Active || profile.inpsReduction50NewEnrollmentActive;
  const fullInput = { ...input, profile: withoutInpsReductions(profile) };
  const full = businessYear(fullInput);
  const outlook = userAge === null ? null : contributionOutlook(userAge, { ...input, profile });
  const fullOutlook = userAge === null || !reduced ? null : contributionOutlook(userAge, fullInput);

  const e = matched.employee;
  const rows: [string, string, string][] = [
    ["Lordo annuo (ricavi / RAL)", euro(business.revenue), euro(e.gross)],
    ["Contributi INPS a tuo carico", euro(business.inps), euro(e.inps)],
    ["Imposte (sostitutiva / IRPEF e addizionali)", euro(business.tax), euro(e.irpef + e.surtaxes)],
    ["Bonus in busta (taglio del cuneo)", "—", e.bonus > 0 ? euro(e.bonus) : "—"],
    ["INAIL, diritto camerale e altri costi", euro(business.otherCosts), "—"],
    ["Netto dell'anno", euro(business.net), euro(e.net)],
    ["TFR netto", "—", euro(e.tfrNet)],
    ["Da investire a parte", `− ${euro(matched.invest)}`, "—"],
    ["Valore a confronto", euro(matched.spendable), euro(e.net + e.tfrNet)],
    ["Contributi accreditati per la pensione", euro(business.pension), euro(e.pension)],
    ["Mesi di contributi accreditati", String(business.creditedMonths), "12"],
    ["Ferie e permessi pagati", "—", euro(e.paidTimeOff)],
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Scenario
          accent
          title="Con la stessa pensione"
          note={
            userAge === null
              ? "Manca l'età (codice fiscale nel Profilo): investi gli stessi euro che il dipendente ha in più di contributi"
              : `Investi in un ETF MSCI World, al rendimento storico del ${pct(ETF_PLAN.historicalReturn, 2)}`
          }
          result={matched}
          payslips={payslips}
        />
        <Scenario
          title="Senza integrare la pensione"
          note="Spendi tutto il netto e accetti una pensione più bassa"
          result={spend}
          payslips={payslips}
        />
      </div>

      <Panel title="I tuoi mesi di contributi" description="Non entrano nelle cifre qui sopra: investire non li recupera">
        <dl className="max-w-[70ch] divide-y divide-[var(--fi-rule)] text-sm">
          {[
            ["Accreditati quest'anno", `${business.creditedMonths} mesi su 12`],
            ...(reduced ? [["Quest'anno senza riduzioni INPS", `${full.creditedMonths} mesi su 12`]] : []),
            ...(outlook ? [[`Da ${year + 1} ai ${ETF_PLAN.retirementAge} anni`, `${yearsAndMonths(outlook.months)} su ${outlook.possible / 12}`]] : []),
            ...(fullOutlook ? [["Nello stesso periodo senza riduzioni INPS", `${yearsAndMonths(fullOutlook.months)} su ${fullOutlook.possible / 12}`]] : []),
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2">
              <dt className="text-[var(--fi-ink-2)]">{k}</dt>
              <dd className="fi-num shrink-0 font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        {business.creditedMonths < 12 && (
          <p className="mt-3 rounded-xl bg-[var(--fi-warning-soft)] px-4 py-3 text-sm text-[var(--fi-warning-text)]">
            <b className="font-semibold">Quest&apos;anno non matura intero.</b> Per la pensione a {ETF_PLAN.retirementAge} anni servono in genere
            almeno {OLD_AGE_MIN_YEARS} anni di contributi; l&apos;anticipata ordinaria più di 40.
          </p>
        )}
        {outlook && (
          <p className="mt-3 max-w-[70ch] text-xs text-[var(--fi-muted)]">
            Stima con lo stesso fatturato ogni anno e le riduzioni del Profilo sempre attive finché valgono. Non conta i
            contributi già versati, anche da altri lavori. Regole di oggi.
          </p>
        )}
      </Panel>

      {userAge !== null && (
        <p className="max-w-[80ch] text-sm text-[var(--fi-ink-2)]">
          Caso prudente: se il tuo investimento rendesse solo quanto l&apos;INPS, dovresti mettere da parte{" "}
          <b className="fi-num font-medium text-[var(--fi-ink)]">{euro(sameEuros.invest / 12)}</b> al mese finché versi come
          oggi, e lo stipendio equivalente sarebbe{" "}
          <b className="fi-num font-medium text-[var(--fi-ink)]">{euro(sameEuros.employee.net / payslips)}</b>.
        </p>
      )}

      <Panel title="I tuoi numeri" description={`Un anno intero con le regole ${year}. Cambiali per fare le tue prove.`}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field
            id="revenue"
            title="Fatturato dell'anno (€)"
            note={
              defaults.period
                ? `Parte dagli ultimi 12 mesi: ${monthYear(defaults.period.from)} – ${monthYear(defaults.period.to)}.`
                : "Non ci sono ancora 12 mesi di fatture: parte dalla proiezione a fine anno."
            }
            value={revenue}
            onChange={setRevenue}
            step={500}
          />
          <Field
            id="costs"
            title="Costi annui: INAIL, commercialista, attrezzatura (€)"
            note="Parte da INAIL e spese registrate quest'anno. Il diritto camerale è già contato."
            value={costs}
            onChange={setCosts}
            step={50}
          />
          <Field
            id="days-off"
            title="Giorni di stop che non fatturi, all'anno"
            note="Lascia 0 se il fatturato qui sopra comprende già le tue pause."
            value={daysOff}
            onChange={setDaysOff}
          />
          <div>
            <label htmlFor="payslips" className={label}>Mensilità del dipendente</label>
            <select id="payslips" value={payslips} onChange={(ev) => setPayslips(Number(ev.target.value))}>
              <option value={13}>13 (con tredicesima)</option>
              <option value={14}>14 (con quattordicesima)</option>
            </select>
          </div>
          <Field
            id="surtax"
            title="Addizionali regionale e comunale (%)"
            note="Valore indicativo: dipende da dove abiti."
            value={surtax}
            onChange={setSurtax}
            step={0.1}
          />
          <Field
            id="own"
            title="Oppure investi una cifra tua, al mese (€)"
            note="Per vedere un terzo scenario, per esempio una pensione più alta."
            value={own}
            onChange={setOwn}
            step={50}
          />
        </div>
      </Panel>

      {custom && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Scenario title="Con la cifra che hai scelto" note={`Investi ${euro(custom.invest / 12)} al mese`} result={custom} payslips={payslips} />
        </div>
      )}

      <Panel title="Il confronto nel dettaglio" description="Colonna dipendente: lo scenario con la stessa pensione">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[26rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-[var(--fi-ink-2)]">
                <th className="py-2 font-medium">Voce, all&apos;anno</th>
                <th className="py-2 pl-4 text-right font-medium">Tu, partita IVA</th>
                <th className="py-2 pl-4 text-right font-medium">Dipendente</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--fi-rule)] border-t border-[var(--fi-rule)]">
              {rows.map(([k, mine, theirs]) => (
                <tr key={k}>
                  <th scope="row" className="py-2 text-left font-normal text-[var(--fi-ink-2)]">{k}</th>
                  <td className="fi-num py-2 pl-4 text-right">{mine}</td>
                  <td className="fi-num py-2 pl-4 text-right">{theirs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 max-w-[70ch] text-xs text-[var(--fi-muted)]">
          Ferie e permessi (circa {EMPLOYEE.holidayHours / 8} giorni di ferie e {EMPLOYEE.leaveHours} ore di permessi,
          secondo il contratto) sono già dentro la RAL: non sono soldi in più, sono tempo pagato in cui non lavori.
        </p>
      </Panel>

      <Panel title="Quando finiscono le agevolazioni" description="Imposta al 15% e INPS senza riduzioni, stessi numeri">
        <p className="max-w-[70ch] text-sm text-[var(--fi-ink-2)]">
          Il tuo netto scende a <b className="fi-num font-medium text-[var(--fi-ink)]">{euro(later.net)}</b> all&apos;anno. Con la
          stessa pensione equivale a{" "}
          <b className="fi-num font-medium text-[var(--fi-ink)]">{euro(laterMatched.employee.net / payslips)}</b> netti per{" "}
          {payslips} mensilità (RAL {euro(laterMatched.employee.gross)}), investendo {euro(laterMatched.invest / 12)} al mese.
        </p>
      </Panel>

      <Panel title="Cosa presume questo calcolo">
        <ul className="max-w-[70ch] list-disc space-y-1.5 pl-4 text-sm text-[var(--fi-ink-2)]">
          <li>Impiegato del settore privato, tempo pieno, tutto l&apos;anno, senza familiari a carico né altri redditi. IRPEF {EMPLOYEE.year}.</li>
          <li>Il TFR conta nel confronto, anche se lo ricevi quando lasci il lavoro.</li>
          <li>
            &quot;Stessa pensione&quot; vuol dire ottenere da un ETF la pensione che ti manca rispetto al dipendente, se il
            mercato rende come in passato: non è garantito.
          </li>
          {userAge !== null && (
            <li>
              ETF: {userAge} anni oggi (dal codice fiscale), pensione a {ETF_PLAN.retirementAge}; MSCI World in euro con
              dividendi netti, {pct(ETF_PLAN.historicalReturn, 2)} l&apos;anno dal 2000; costi e bollo {pct(ETF_PLAN.costs)};
              tasse {pct(ETF_PLAN.gainsTax)} sui guadagni; inflazione {pct(ETF_PLAN.inflation)}, con cui aumenti il versamento;
              in pensione prelevi il {pct(ETF_PLAN.withdrawal)} l&apos;anno.
            </li>
          )}
          <li>Non contano malattia, disoccupazione (NASpI), buoni pasto e premi: valgono a favore del dipendente.</li>
        </ul>
      </Panel>
    </div>
  );
}
