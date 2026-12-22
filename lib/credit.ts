import { ServiceError } from "./services-search";
export function creditEnabled() {
  return !!(
    process.env.MONID_LEDGER_TOKEN &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
// Reserve the whole provider-enforced call maximum, even after a timeout.
// No automatic refunds or reset. The same row covers every Render instance.
export async function reserveCredit(op: string, amount: number) {
  const reject = () =>
    new ServiceError(
      "Paid search unavailable. Check the shared credit limit or use free web search.",
    );
  if (
    !creditEnabled() ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 0.02
  )
    throw reject();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const request = {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  } as const;
  try {
    const wallet = await fetch("https://api.monid.ai/v1/wallet/balance", {
      ...request,
      headers: { Authorization: "Bearer " + process.env.MONID_API_KEY?.trim() },
    });
    if (!wallet.ok) throw reject();
    const { balance } = await wallet.json();
    if (
      balance?.currency !== "USD" ||
      typeof balance.value !== "number" ||
      balance.value < 10.02 ||
      balance.value > 11
    )
      throw reject();
    const r = await fetch(
      process.env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/rpc/reserve_omni_credit",
      {
        ...request,
        method: "POST",
        headers: { apikey: anon, "Content-Type": "application/json" },
        body: JSON.stringify({
          credential_input: process.env.MONID_LEDGER_TOKEN,
          operation_id: op,
          quote_micros: Math.ceil(amount * 1e6),
        }),
      },
    );
    if (!r.ok || (await r.json()) !== true) throw reject();
  } catch {
    throw reject();
  }
}
