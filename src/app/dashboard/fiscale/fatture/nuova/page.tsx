import { connection } from "next/server";
import { todayInRome } from "@/lib/fiscale/data/dashboard";
import { fiscaleDb, loadDataset } from "@/lib/fiscale/data/load";
import { DemoNotice, PageTitle } from "../../components/ui";
import { InvoiceForm, type InvoiceFormInitial } from "./invoice-form";

export const metadata = { title: "Nuova fattura | Fiscale" };

const UUID = /^[0-9a-f-]{36}$/;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const plain = (v: unknown) => String(Number(v)).replace(".", ",");

/**
 * Copies client, lines, payment terms and notes of an existing invoice into a new draft.
 * Bollo lines are left out (also the ones in imported invoices, not flagged as recharge):
 * the form adds the recharge again from the totals.
 */
async function loadCopy(id: string): Promise<InvoiceFormInitial | null> {
  const db = await fiscaleDb();
  const [{ data: invoice }, { data: items }] = await Promise.all([
    db.from("invoices").select("client_id, issue_date, due_date, notes").eq("id", id).maybeSingle(),
    db
      .from("invoice_items")
      .select("description, quantity, unit_price, is_stamp_duty_recharge")
      .eq("invoice_id", id)
      .order("position"),
  ]);
  if (!invoice) return null;
  const terms =
    invoice.issue_date && invoice.due_date
      ? Math.max(0, daysBetween(String(invoice.issue_date), String(invoice.due_date)))
      : 30;
  return {
    clientId: String(invoice.client_id ?? ""),
    termsDays: String(terms),
    notes: invoice.notes ? String(invoice.notes) : "",
    lines: (items ?? [])
      .filter((it) => !it.is_stamp_duty_recharge && !/\bbollo\b/i.test(String(it.description)))
      .map((it) => ({ description: String(it.description), quantity: plain(it.quantity), unitPrice: plain(it.unit_price) })),
  };
}

export default async function NuovaFatturaPage({ searchParams }: { searchParams: Promise<{ da?: string }> }) {
  await connection();
  const { da } = await searchParams;
  const data = await loadDataset();
  const demo = data.source === "demo";
  const initial = !demo && da && UUID.test(da) ? await loadCopy(da) : null;
  return (
    <>
      <PageTitle
        title={initial ? "Duplica fattura" : "Nuova fattura"}
        description={
          initial
            ? "Nuova bozza con cliente, righe e note della fattura copiata. Data di oggi, numero assegnato all'emissione."
            : "Il numero viene assegnato all'emissione. Clausola forfettario e bollo sono automatici."
        }
      />
      <DemoNotice show={demo} />
      <InvoiceForm
        key={initial ? da : "new"}
        clients={data.clients}
        profile={data.profile}
        today={todayInRome()}
        demo={demo}
        initial={initial ?? undefined}
      />
    </>
  );
}
