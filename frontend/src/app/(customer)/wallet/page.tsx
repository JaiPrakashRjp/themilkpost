"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ArrowDownLeft, Check, Copy, ImageUp, Info, RotateCcw, ShoppingBag, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useMemo, useRef, useState } from "react";
import { Shell } from "@/components/Shell";
import { Stagger } from "@/components/Stagger";
import { ErrorNote, Loading, PageTitle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDate, istDate } from "@/lib/format";
import { motionOk } from "@/lib/motion";
import { useShop } from "@/lib/shop";
import { useApi } from "@/lib/useApi";
import { useDraft } from "@/lib/useDraft";

type Line = { id: number; kind: "topup" | "order" | "refund" | "adjustment"; title: string; note: string | null; tokens: number; created_at: string };
type Payment = { id: number; amount: number; status: "pending" | "approved" | "rejected"; note: string | null; created_at: string };
type Wallet = {
  balance: number; shop_name: string; upi_id: string | null; low_at: number; entries: Line[]; payments: Payment[];
};

const money = (n: number) =>
  `₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const LOW_BALANCE = 150;
const AMOUNTS = [200, 500, 1000, 2000];

/** Copies text. The clipboard API only exists on https pages, so on plain http it falls back to a hidden text box. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the old way */
  }
  const box = document.createElement("textarea");
  box.value = text;
  box.setAttribute("readonly", "");
  box.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px"; // 16px stops iPhone zooming in
  document.body.appendChild(box);
  box.focus();
  box.setSelectionRange(0, text.length);
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(box);
  }
}

type UpiApp = { name: string; open: string; oneTap: string; logo: string };

/**
 * The popular UPI apps. `open` only starts the app. `oneTap` also fills in who to pay and how much, but Google Pay,
 * PhonePe and Paytm refuse that for a personal UPI ID ("You can't send money to this person using this method");
 * they accept it only for a business ID. So opening the app is the default, and one-tap is offered separately.
 */
function upiApps(upiId: string, shop: string, amount: number): UpiApp[] {
  const q = upiQuery(upiId, shop, amount);
  return [
    { name: "Google Pay", open: "gpay://", oneTap: `gpay://upi/pay?${q}`, logo: "/pay/googlepay.svg" },
    { name: "PhonePe", open: "phonepe://", oneTap: `phonepe://pay?${q}`, logo: "/pay/phonepe.svg" },
    { name: "Paytm", open: "paytmmp://", oneTap: `paytmmp://pay?${q}`, logo: "/pay/paytm.svg" },
  ];
}

const upiQuery = (upiId: string, shop: string, amount: number) =>
  `pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(shop)}&am=${amount}&cu=INR`;

const KIND_ICON: Record<Line["kind"], LucideIcon> = {
  topup: ArrowDownLeft, order: ShoppingBag, refund: RotateCcw, adjustment: SlidersHorizontal,
};

/** The balance counts up or down to its new value (0.7s). With reduced motion on, it just changes. */
function Amount({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);

  useGSAP(() => {
    const el = ref.current;
    if (!el) return;
    if (!motionOk()) {
      shown.current = value;
      el.textContent = money(value);
      return;
    }
    const counter = { v: shown.current };
    el.textContent = money(counter.v);
    gsap.to(counter, {
      v: value, duration: 0.7, ease: "power2.out", overwrite: true,
      onUpdate: () => {
        shown.current = counter.v;
        el.textContent = money(counter.v);
      },
    });
  }, { dependencies: [value] });

  return <span ref={ref} className={className} />;
}

/** The heading an entry is listed under, by Indian date. */
function groupOf(iso: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));
  if (day === istDate(0)) return "Today";
  if (day === istDate(-1)) return "Yesterday";
  return fmtDate(day);
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** "I have paid": the screenshot goes to the milkman, and the tokens are added only when he approves it. */
function ProofForm({ shop, amount, pending, onSent }: {
  shop: string; amount: number; pending: number; onSent: (wallet: Wallet) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const tooBig = !!file && file.size > 5 * 1024 * 1024;
  const ready = !!file && !tooBig && amount >= 1 && amount <= 50000 && pending < 3;

  const send = async () => {
    if (!file || !ready) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("amount", String(amount));
      form.append("file", file);
      await api("/customer/payments", { form });
      setFile(null);
      if (input.current) input.current.value = "";
      onSent(await api<Wallet>("/customer/wallet"));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 border-t border-line pt-5">
      <p className="text-sm font-bold">Paid ₹{amount.toLocaleString("en-IN")}? Send the screenshot to {shop}.</p>
      <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-[14px] border-2 border-dashed border-line px-4 py-3 text-sm transition-colors hover:border-ink focus-within:border-ink">
        <ImageUp className="h-5 w-5 shrink-0" />
        <span className="min-w-0 flex-1 truncate font-semibold">{file ? file.name : "Choose the payment screenshot"}</span>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only"
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); }} />
      </label>
      {tooBig && <p className="mt-1 text-xs font-bold">That picture is over 5 MB. Please choose a smaller one.</p>}
      {pending >= 3 && <p className="mt-1 text-xs font-bold">You already have 3 payments waiting. Please wait for {shop} to check them.</p>}
      {error && <p role="alert" className="mt-1 text-xs font-bold">{error}</p>}
      <button type="button" onClick={send} disabled={!ready || busy} className="btn btn-primary mt-3 w-full py-3.5 text-sm">
        {busy ? "Sending…" : `Send ₹${amount.toLocaleString("en-IN")} payment for approval`}
      </button>
    </div>
  );
}

export default function WalletPage() {
  const { notify, view, setView } = useShop();
  const wallet = useApi<Wallet>("/customer/wallet", { live: true });
  const w = wallet.data;
  const filter = view.walletFilter;
  const setFilter = (f: "all" | "in" | "out") => setView({ walletFilter: f });
  const [amount, setAmount] = useDraft<number>("wallet.amount", 500);
  const [custom, setCustom] = useDraft<string>("wallet.custom", "");
  const [copied, setCopied] = useState(false);
  const [picking, setPicking] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [oneTap, setOneTap] = useState(false);

  const balance = w?.balance ?? 0;
  const level = balance <= 0 ? "empty" : balance < LOW_BALANCE ? "low" : "ok";

  const pickAmount = (n: number) => {
    setAmount(n);
    setCustom("");
  };

  const copyUpi = async () => {
    if (!w?.upi_id) return;
    if (await copyText(w.upi_id)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      notify("Copy did not work. Please type the UPI ID.");
    }
  };

  // Each button opens one UPI app with the milkman and the amount filled in (works on phones).
  const apps = w?.upi_id && amount > 0 ? upiApps(w.upi_id, w.shop_name, amount) : null;

  const shown = useMemo(
    () => (w?.entries ?? []).filter((t) => (filter === "all" ? true : filter === "in" ? t.tokens > 0 : t.tokens < 0)),
    [w, filter],
  );
  const groups = useMemo(() => {
    const out: { name: string; items: Line[] }[] = [];
    for (const t of shown) {
      const name = groupOf(t.created_at);
      const g = out.find((x) => x.name === name);
      if (g) g.items.push(t);
      else out.push({ name, items: [t] });
    }
    return out;
  }, [shown]);

  return (
    <Shell>
      <PageTitle sub="Pay your milkman once and get tokens. Each order uses them, so nothing is paid at the door.">Wallet</PageTitle>
      {wallet.loading && !w && <Loading />}
      {wallet.error && <div className="mt-4"><ErrorNote message={wallet.error} onRetry={wallet.reload} /></div>}

      {w && (
        <Stagger className="mt-5 grid items-start gap-5 lg:grid-cols-[1fr_1.1fr]" y={16} duration={0.5} stagger={0.07}>
          <div className="space-y-5">
            <section className="rounded-sheet bg-ink p-6 text-white md:p-8" aria-label="Token balance">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/60">Your tokens with {w.shop_name}</p>
              <Amount value={balance} className="mt-2 block font-display text-5xl font-semibold tracking-tight tabular-nums md:text-6xl" />
              <p className="mt-3 flex items-start gap-2 text-sm text-white/75">
                {level !== "ok" && <Info className="mt-0.5 h-4 w-4 shrink-0" />}
                <span>
                  {level === "ok" && "Each order you place uses tokens from this balance."}
                  {level === "low" && "Your tokens are running low. Pay your milkman to keep ordering."}
                  {level === "empty" && "You have no tokens. Pay your milkman to place your next order."}
                </span>
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-xs font-semibold">
                <span className="rounded-full bg-white/10 px-3 py-1.5">Held with {w.shop_name}</span>
                <span className="rounded-full bg-white/10 px-3 py-1.5">No fee</span>
              </div>
            </section>

            <section className="rounded-card border border-line p-5 md:p-6" aria-label="Add money">
              <h2 className="font-display text-2xl font-semibold tracking-tight">Add money</h2>
              <ol className="mt-3 space-y-1 text-sm text-slate">
                <li>1. Pay {w.shop_name} on UPI.</li>
                <li>2. Upload a screenshot of the payment below.</li>
                <li>3. Your tokens are added when {w.shop_name} approves it.</li>
              </ol>

              <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="Amount">
                {AMOUNTS.map((n) => (
                  <button key={n} type="button" aria-pressed={amount === n && custom === ""} onClick={() => pickAmount(n)}
                    className={`rounded-full border-2 py-2.5 text-sm font-bold tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                      amount === n && custom === "" ? "border-ink bg-ink text-white" : "border-line hover:border-ink"}`}>
                    ₹{n.toLocaleString("en-IN")}
                  </button>
                ))}
              </div>

              <label className="mt-3 block">
                <span className="sr-only">Other amount</span>
                <span className="flex items-center gap-2 rounded-[12px] border-2 border-line px-4 py-3 transition-colors focus-within:border-ink">
                  <span className="font-bold">₹</span>
                  <input inputMode="numeric" value={custom} placeholder="Other amount" maxLength={5}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      setCustom(digits);
                      setAmount(Number(digits || 0));
                    }}
                    className="w-full bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:text-slate" />
                </span>
              </label>

              {w.upi_id ? (
                <>
                  <div className="mt-5 flex items-center justify-between gap-3 rounded-[14px] bg-mist p-4">
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate">{w.shop_name} UPI ID</p>
                      <p className="truncate text-sm font-extrabold">{w.upi_id}</p>
                    </div>
                    <button type="button" onClick={copyUpi} aria-label="Copy UPI ID"
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white transition-colors hover:bg-line">
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                  {apps && w.upi_id && (
                    <>
                      <button type="button" onClick={() => setPicking((v) => !v)} aria-expanded={picking}
                        className="btn btn-primary mt-4 block w-full py-3.5 text-center text-sm">
                        Pay ₹{amount.toLocaleString("en-IN")} with your UPI app
                      </button>
                      {picking && (
                        <div className="mt-3 rounded-[14px] border-2 border-line p-3">
                          <ol className="space-y-1 px-1 text-sm">
                            <li><b>1.</b> Tap your app. We copy the UPI ID for you and open the app.</li>
                            <li><b>2.</b> In the app choose <b>Pay to UPI ID</b>, paste it and send <b>₹{amount.toLocaleString("en-IN")}</b>.</li>
                            <li><b>3.</b> Come back here and upload the screenshot.</li>
                          </ol>
                          <div className="mt-3 grid grid-cols-3 gap-2">
                            {apps.map((a) => (
                              <a key={a.name} href={a.open} onClick={() => { void copyUpi(); }}
                                className="flex flex-col items-center gap-1.5 rounded-[14px] border-2 border-line px-2 py-3 text-center text-xs font-bold transition-colors hover:border-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
                                <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-mist p-2">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={a.logo} alt="" className="h-full w-full object-contain" />
                                </span>
                                {a.name}
                              </a>
                            ))}
                          </div>
                          <p className="mt-3 px-1 text-xs text-slate">
                            Another UPI app works the same way: open it and pay to the ID above.
                          </p>

                          <button type="button" onClick={() => setShowQr((v) => !v)} aria-expanded={showQr}
                            className="mt-2 px-1 text-xs font-bold underline underline-offset-4">
                            {showQr ? "Hide the QR code" : "Show a QR code to scan"}
                          </button>
                          {showQr && (
                            <div className="mt-3 grid place-items-center rounded-[14px] bg-white p-3">
                              <QRCodeSVG value={`upi://pay?${upiQuery(w.upi_id, w.shop_name, amount)}`} size={176} level="M"
                                title={`Pay ${w.shop_name}`} />
                              <p className="mt-2 text-center text-xs text-slate">
                                On another phone, open any UPI app and scan this. On this phone, take a screenshot and
                                choose it from your gallery inside the app.
                              </p>
                            </div>
                          )}

                          <div className="mt-2 px-1">
                            <button type="button" onClick={() => setOneTap((v) => !v)} aria-expanded={oneTap}
                              className="text-xs font-bold underline underline-offset-4">
                              {oneTap ? "Hide one-tap pay" : "Try one-tap pay instead"}
                            </button>
                            {oneTap && (
                              <>
                                <p className="mt-2 text-xs text-slate">
                                  This fills in the shop and amount for you, but the apps refuse it when the shop&apos;s UPI ID
                                  is a personal one. If you see &quot;You can&apos;t send money to this person&quot;, use the steps above.
                                </p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {apps.map((a) => (
                                    <a key={a.name} href={a.oneTap}
                                      className="rounded-full border-2 border-line px-3 py-1.5 text-xs font-bold hover:border-ink">
                                      {a.name}
                                    </a>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                  <p className="mt-3 text-center text-xs text-slate">
                    Pay from your UPI app, then upload the screenshot. On a computer, copy the ID or scan the QR code.
                  </p>
                </>
              ) : (
                <p className="mt-5 rounded-[14px] bg-mist p-4 text-sm">
                  {w.shop_name} has not added a UPI ID yet. Ask them how to pay, then upload your screenshot below.
                </p>
              )}

              <ProofForm shop={w.shop_name} amount={amount} pending={w.payments.filter((p) => p.status === "pending").length}
                onSent={(fresh) => { wallet.setData(fresh); notify(`Sent to ${w.shop_name}. Your tokens are added when they approve.`); }} />
            </section>

            {w.payments.length > 0 && (
              <section className="rounded-card border border-line p-5 md:p-6" aria-label="Payments you sent">
                <h2 className="font-display text-2xl font-semibold tracking-tight">Your payments</h2>
                <ul className="mt-2 divide-y divide-line">
                  {w.payments.map((p) => (
                    <li key={p.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold tabular-nums">{money(p.amount)}</p>
                        <p className="text-xs text-slate">{fmtDate(p.created_at)}</p>
                        {p.status === "rejected" && p.note && <p className="mt-0.5 text-xs">Reason: {p.note}</p>}
                        {p.status === "approved" && p.note && <p className="mt-0.5 text-xs text-slate">{p.note}</p>}
                      </div>
                      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                        p.status === "approved" ? "bg-ink text-white" : p.status === "rejected" ? "border-2 border-ink" : "bg-mist"}`}>
                        {p.status === "approved" ? "Tokens added" : p.status === "rejected" ? "Not approved" : `Waiting for ${w.shop_name}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <section className="rounded-card border border-line p-5 md:p-6" aria-label="Token activity">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-semibold tracking-tight">Activity</h2>
              <div className="flex gap-1.5" role="group" aria-label="Filter activity">
                {([["all", "All"], ["in", "Added"], ["out", "Used"]] as const).map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                      filter === key ? "bg-ink text-white" : "bg-mist hover:bg-line"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {groups.length === 0 ? (
              <p className="py-14 text-center text-sm text-slate">Nothing here yet.</p>
            ) : (
              <div className="mt-2">
                {groups.map((g) => (
                  <div key={g.name}>
                    <p className="pb-1 pt-4 text-xs font-bold uppercase tracking-[0.14em] text-slate">{g.name}</p>
                    <ul className="divide-y divide-line">
                      {g.items.map((t) => {
                        const Icon = KIND_ICON[t.kind];
                        const incoming = t.tokens > 0;
                        return (
                          <li key={t.id} className="flex items-center gap-3 py-3.5">
                            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${incoming ? "bg-ink text-white" : "bg-mist"}`}>
                              <Icon className="h-[18px] w-[18px]" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-bold">{t.title}</p>
                              {t.note && <p className="line-clamp-2 text-xs text-slate">{t.note}</p>}
                            </div>
                            <div className="shrink-0 text-right">
                              <p className={`text-sm tabular-nums ${incoming ? "font-extrabold" : "font-semibold"}`}>
                                {incoming ? "+" : "−"}{money(t.tokens)}
                              </p>
                              <p className="text-xs text-slate">{timeOf(t.created_at)}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        </Stagger>
      )}
    </Shell>
  );
}
