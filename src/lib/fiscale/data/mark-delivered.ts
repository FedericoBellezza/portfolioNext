import type { fiscaleDb } from "./load";

/**
 * A collected invoice has reached the client: "da inviare" and "inviata" become
 * "consegnata". Rejected and not delivered are real SdI outcomes and stay as they are.
 */
export async function markCollectedAsDelivered(db: Awaited<ReturnType<typeof fiscaleDb>>, ids: string[]) {
  const { error } = await db
    .from("invoices")
    .update({ sdi_status: "delivered", sdi_updated_at: new Date().toISOString() })
    .in("id", ids)
    .eq("status", "issued")
    .in("sdi_status", ["not_sent", "sent"]);
  // The collection is already saved: a failure here must not make the user enter it twice.
  if (error) console.error("[fiscale] mark delivered:", error.message);
}
