"use client";

import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errorText, fetchBlobUrl } from "@/lib/api";
import { fmtDateTime, rupees } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { ErrorNote, inputCls } from "./ui";

type Payment = {
  id: number; customer_id: number; customer: string; phone: string; amount: number;
  status: "pending" | "approved" | "rejected"; note: string | null; created_at: string;
};

/** A payment screenshot, fetched with the sign-in token because it is private to the customer and the milkman. */
function Screenshot({ id }: { id: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [big, setBig] = useState(false);

  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    fetchBlobUrl(`/milkman/payments/${id}/image`)
      .then((u) => (gone ? URL.revokeObjectURL(u) : setUrl((made = u))))
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);

  if (failed) return <p className="grid h-28 w-24 place-items-center rounded-xl bg-mist p-2 text-center text-xs text-slate">No picture</p>;
  if (!url) return <div className="h-28 w-24 animate-pulse rounded-xl bg-mist" aria-label="Loading the screenshot" />;
  return (
    <>
      <button type="button" onClick={() => setBig(true)} aria-label="Open the screenshot full size"
        className="block overflow-hidden rounded-xl border border-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="Payment screenshot" className="h-28 w-24 object-cover object-top" />
      </button>
      {big && (
        <div role="dialog" aria-modal="true" aria-label="Payment screenshot"
          className="fixed inset-0 z-[70] grid place-items-center bg-black/80 p-4" onClick={() => setBig(false)}>
          <button type="button" aria-label="Close" onClick={() => setBig(false)}
            className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white">
            <X className="h-5 w-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Payment screenshot, full size" className="max-h-[90vh] max-w-full rounded-xl bg-white object-contain" />
        </div>
      )}
    </>
  );
}

function Row({ p, onChanged }: { p: Payment; onChanged: (p: Payment) => void }) {
  const [amount, setAmount] = useState(String(p.amount));
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountOk = Number(amount) > 0 && Number(amount) <= 50000;

  const decide = async (kind: "approve" | "reject") => {
    setBusy(true);
    setError(null);
    try {
      const body = kind === "approve" ? { amount: Number(amount) !== p.amount ? Number(amount) : null } : { reason };
      onChanged(await api<Payment>(`/milkman/payments/${p.id}/${kind}`, { body }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex gap-3 rounded-card border border-line p-3">
      <Screenshot id={p.id} />
      <div className="min-w-0 flex-1">
        <p className="font-extrabold">{p.customer}</p>
        <p className="text-xs text-slate">+91 {p.phone} · {fmtDateTime(p.created_at)}</p>
        <p className="mt-1 text-sm">Says they paid <span className="font-extrabold">{rupees(p.amount)}</span></p>

        {rejecting ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input aria-label="Why are you rejecting it?" className={`${inputCls} !w-full !py-2 sm:!w-64`} maxLength={200}
              placeholder="Reason, e.g. money not received" value={reason} onChange={(e) => setReason(e.target.value)} />
            <button type="button" disabled={busy || reason.trim().length < 2} onClick={() => decide("reject")}
              className="btn btn-primary px-4 py-2 text-xs">Reject</button>
            <button type="button" onClick={() => setRejecting(false)} className="text-xs font-bold text-slate">Back</button>
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold">₹</span>
            <input aria-label="Amount to add" className={`${inputCls} !w-24 !py-2`} inputMode="decimal" value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
            <button type="button" disabled={busy || !amountOk} onClick={() => decide("approve")}
              className="btn btn-primary inline-flex items-center gap-1 px-4 py-2 text-xs">
              <Check className="h-3.5 w-3.5" /> Approve
            </button>
            <button type="button" disabled={busy} onClick={() => setRejecting(true)}
              className="rounded-lg border-2 border-ink px-3 py-2 text-xs font-bold">Reject</button>
          </div>
        )}
        {!rejecting && <p className="mt-1 text-xs text-slate">Check the money reached you, then approve. Change the amount if it differs.</p>}
        {error && <p className="mt-1 text-xs font-bold">{error}</p>}
      </div>
    </li>
  );
}

/** Payments customers say they made. Approving adds the tokens; nothing is added before that. */
export function PaymentsToCheck({ onApproved }: { onApproved?: () => void }) {
  const list = useApi<Payment[]>("/milkman/payments", { live: true });
  const pending = list.data?.filter((p) => p.status === "pending") ?? [];
  const recent = list.data?.filter((p) => p.status !== "pending").slice(0, 5) ?? [];

  const changed = (saved: Payment) => {
    list.setData((rows) => rows && rows.map((r) => (r.id === saved.id ? saved : r)));
    if (saved.status === "approved") onApproved?.();
  };

  if (list.error) return <div className="mt-4"><ErrorNote message={list.error} onRetry={list.reload} /></div>;
  if (!list.data || (pending.length === 0 && recent.length === 0)) return null;

  return (
    <section className="mt-5" aria-label="Payments to check">
      <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate">
        Payments to check{pending.length > 0 && ` (${pending.length})`}
      </h2>
      {pending.length === 0 ? (
        <p className="mt-2 text-sm text-slate">Nothing waiting. You are all caught up.</p>
      ) : (
        <ul className="mt-2 grid gap-3 lg:grid-cols-2">
          {pending.map((p) => <Row key={p.id} p={p} onChanged={changed} />)}
        </ul>
      )}
      {recent.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-slate">
          {recent.map((p) => (
            <li key={p.id}>
              {p.status === "approved" ? "Approved" : "Rejected"} · {p.customer} · {rupees(p.amount)}
              {p.note && <> · {p.note}</>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
