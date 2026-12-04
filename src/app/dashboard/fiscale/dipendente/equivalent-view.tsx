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
  monthsSinceStart,
  retirementPlan,
  withoutBenefits,
  type comparisonDefaults,
  type Equivalent,
} from "@/lib/fiscale/employee-equivalent";
import { roundCents, toCents, type Cents } from "@/lib/fiscale/money";
import type { FiscalProfile } from "@/lib/fiscale/tax-config";
import { date, euro, monthYear, pct } from "../components/format";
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

function Scenario({ title, note, result, payslips, accent = false, children }: {
  title: string;
  note: string;
  result: Equivalent;
  payslips: number;
  accent?: boolean;
  children?: React.ReactNode;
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
      {children}
    </section>
  );
}

export function EquivalentView({ profile, year, defaults, today, age: profileAge = null }: {
  profile: FiscalProfile;
  year: number;
  defaults: ReturnType<typeof comparisonDefaults>;
  today: string;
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

  const outlook = userAge === null ? null : contributionOutlook(userAge, { ...input, profile });
  /** What the same money and pension do not give back. [what, you, employee] */
  const stillMissing = [
    ...(business.creditedMonths < 12 ? [["Mesi di contributi quest'anno", `${business.creditedMonths}`, "12"]] : []),
    ...(outlook && outlook.months < outlook.possible
      ? [[`Contributi da ${year + 1} ai ${ETF_PLAN.retirementAge} anni`, yearsAndMonths(outlook.months), `${outlook.possible / 12} anni`]]
      : []),
    ["Malattia pagata (mutua)", "no", "sì"],
    ["Disoccupazione (NASpI)", "no", "sì"],
    ["Ferie e permessi come tempo libero", "dipende dal cliente", `circa ${(EMPLOYEE.holidayHours + EMPLOYEE.leaveHours) / 8} giorni`],
    ["Buoni pasto e premi", "no", "se previsti"],
  ];

  const e = matched.employee;
  const retirement = userAge === null ? null : retirementPlan(userAge, e.pension, { ...input, profile });
  const monthsOpen = monthsSinceStart(profile.activityStartDate, today);
  // The same plan paying in every euro of contributions the employee gets more: it scales with the payment.
  const allIn = retirement && retirement.etf.monthly > 0 ? sameEuros.invest / 12 / retirement.etf.monthly : null;
  const all = retirement && allIn !== null
    ? {
        monthly: roundCents(retirement.etf.monthly * allIn),
        paid: roundCents(retirement.paid * allIn),
        capital: roundCents(retirement.etf.capital * allIn),
        income: roundCents(retirement.etfIncome * allIn),
      }
    : null;
  /** [what, you with the same pension, you investing it all, employee] */
  const retirementRows = retirement && [
    ["Investi al mese", euro(retirement.etf.monthly), all && euro(all.monthly), "—"],
    ["Ti restano da spendere oggi, al mese", euro(matched.spendable / 12), all && euro((business.net - all.monthly * 12) / 12), euro((e.net + e.tfrNet) / 12)],
    ["Età", `${ETF_PLAN.retirementAge} anni (${retirement.calendarYear})`, all && `${ETF_PLAN.retirementAge} anni`, `${ETF_PLAN.retirementAge} anni`],
    ["Pensione INPS netta, al mese", euro(retirement.inps), all && euro(retirement.inps), euro(retirement.employeeInps)],
    ["Versato nell'ETF in tutto", euro(retirement.paid), all && euro(all.paid), "—"],
    [`Capitale ETF netto a ${ETF_PLAN.retirementAge} anni`, euro(retirement.etf.capital), all && euro(all.capital), "—"],
    ["di cui generato dal rendimento", euro(retirement.etf.capital - retirement.paid), all && euro(all.capital - all.paid), "—"],
    ["Rendita dall'ETF, al mese", euro(retirement.etfIncome), all && euro(all.income), "—"],
    ["Totale al mese in pensione", euro(retirement.inps + retirement.etfIncome), all && euro(retirement.inps + all.income), euro(retirement.employeeInps)],
  ];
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
        >
          <div className="mt-5 border-t border-white/25 pt-4">
            <h3 className="text-sm font-semibold">Cosa resta diverso dal dipendente</h3>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="text-xs text-white/80">
                  <td />
                  <th scope="col" className="pb-1 pl-3 text-right font-medium">Tu</th>
                  <th scope="col" className="pb-1 pl-3 text-right font-medium">Dipendente</th>
                </tr>
              </thead>
              <tbody>
                {stillMissing.map(([what, mine, theirs]) => (
                  <tr key={what} className="align-top">
                    <th scope="row" className="py-1 text-left font-normal text-white/80">{what}</th>
                    <td className="fi-num py-1 pl-3 text-right font-medium">{mine}</td>
                    <td className="fi-num py-1 pl-3 text-right font-medium">{theirs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Scenario>
        <Scenario
          title="Senza integrare la pensione"
          note="Spendi tutto il netto e accetti una pensione più bassa"
          result={spend}
          payslips={payslips}
        />
      </div>

      {userAge !== null && (
        <p className="max-w-[80ch] text-sm text-[var(--fi-ink-2)]">
          Caso prudente: se il tuo investimento rendesse solo quanto l&apos;INPS, dovresti mettere da parte{" "}
          <b className="fi-num font-medium text-[var(--fi-ink)]">{euro(sameEuros.invest / 12)}</b> al mese finché versi come
          oggi, e lo stipendio equivalente sarebbe{" "}
          <b className="fi-num font-medium text-[var(--fi-ink)]">{euro(sameEuros.employee.net / payslips)}</b>.
        </p>
      )}

      {retirementRows && (
        <Panel title="Come andresti in pensione" description="In euro di oggi: investendo quanto basta, o tutti i contributi che non versi rispetto al dipendente">
          {retirement && (
            <div className="mb-4 rounded-xl border border-[var(--fi-rule)] p-4">
              <h3 className="text-sm font-medium">Quanto dovresti avere già investito</h3>
              <p className="fi-num mt-1 text-2xl font-semibold">{euro(retirement.etf.monthly * monthsOpen)}</p>
              <p className="mt-1 max-w-[70ch] text-xs text-[var(--fi-muted)]">
                {euro(retirement.etf.monthly)} per {monthsOpen} mesi, dall&apos;apertura della partita IVA il{" "}
                {date(profile.activityStartDate)}. Sono i soldi versati, senza rendimenti, alla cifra di oggi: la tabella
                qui sotto non li conta.
              </p>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-[var(--fi-ink-2)]">
                  <th className="py-2 font-medium">Voce</th>
                  <th className="py-2 pl-4 text-right font-medium">Stessa pensione</th>
                  {all && <th className="py-2 pl-4 text-right font-medium">Investi tutto</th>}
                  <th className="py-2 pl-4 text-right font-medium">Dipendente</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fi-rule)] border-t border-[var(--fi-rule)]">
                {retirementRows.map(([k, mine, more, theirs]) => (
                  <tr key={k}>
                    <th scope="row" className="py-2 text-left font-normal text-[var(--fi-ink-2)]">{k}</th>
                    <td className="fi-num py-2 pl-4 text-right">{mine}</td>
                    {all && <td className="fi-num py-2 pl-4 text-right">{more}</td>}
                    <td className="fi-num py-2 pl-4 text-right">{theirs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 max-w-[70ch] text-xs text-[var(--fi-muted)]">
            Pensione di vecchiaia con le regole di oggi: l&apos;età tende a salire. Importi su 12 mesi, dai contributi dal{" "}
            {year + 1} in poi. L&apos;ETF non è garantito; senza investire ti resta solo la pensione INPS.
          </p>
        </Panel>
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
          {outlook && (
            <li>
              Anni di contributi: stima con lo stesso fatturato ogni anno e le riduzioni del Profilo finché valgono, senza
              quelli già versati.
            </li>
          )}
        </ul>
      </Panel>
    </div>
  );
}
