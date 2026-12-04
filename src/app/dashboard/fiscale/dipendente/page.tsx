import { connection } from "next/server";
import { buildDashboard, todayInRome } from "@/lib/fiscale/data/dashboard";
import { loadDataset } from "@/lib/fiscale/data/load";
import { comparisonDefaults, comparisonYear } from "@/lib/fiscale/employee-equivalent";
import { ageOn } from "@/lib/fiscale/profile";
import { DemoNotice, PageTitle } from "../components/ui";
import { EquivalentView } from "./equivalent-view";

export const metadata = { title: "Da dipendente | Fiscale" };

export default async function DipendentePage() {
  await connection(); // "oggi" va calcolato a ogni richiesta
  const data = await loadDataset();
  const today = todayInRome();
  const model = buildDashboard(data, today);
  return (
    <>
      <PageTitle
        title="Se fossi dipendente"
        description="Lo stipendio che vale quanto la tua partita IVA, contando tredicesima, TFR, ferie, permessi e pensione. È una stima."
      />
      <DemoNotice show={data.source === "demo"} />
      <EquivalentView
        profile={data.profile}
        year={comparisonYear(model.year, data.profile)}
        defaults={comparisonDefaults(model)}
        today={today}
        age={data.owner.birthDate ? ageOn(data.owner.birthDate, today) : null}
      />
    </>
  );
}
