"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import {
  ArrowDownLeft, CreditCard, Info, Landmark, RotateCcw, ShoppingBag, Smartphone, type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Shell } from "@/components/Shell";
import { Stagger } from "@/components/Stagger";
import { PageTitle } from "@/components/ui";
import { motionOk } from "@/lib/motion";
import { useShop } from "@/lib/shop";
import {
  SAMPLE_TRANSACTIONS, STATES, USUAL_DAILY_SPEND, type StateKey, type Tx, type TxKind,
} from "@/lib/wallet-mock";

const money = (n: number) =>
  `₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const LOW_BALANCE = 150;
const AMOUNTS = [200, 500, 1000, 2000];
const MIN_ADD = 50;
const MAX_ADD = 10000;

const METHODS: { id: string; label: string; hint: string; Icon: LucideIcon }[] = [
  { id: "UPI", label: "UPI", hint: "GPay, PhonePe, Paytm", Icon: Smartphone },
  { id: "Card", label: "Card", hint: "Debit or credit", Icon: CreditCard },
  { id: "Netbanking", label: "Netbanking", hint: "All major banks", Icon: Landmark },
];

const KIND_ICON: Record<TxKind, LucideIcon> = { recharge: ArrowDownLeft, order: ShoppingBag, refund: RotateCcw };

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

export default function WalletPage() {
  const { notify } = useShop();
  const [preview, setPreview] = useState<StateKey>("healthy");
  const [balance, setBalance] = useState<number>(STATES.healthy.balance);
  const [txs, setTxs] = useState<Tx[]>(SAMPLE_TRANSACTIONS);
  const [filter, setFilter] = useState<"all" | "in" | "out">("all");
  const [amount, setAmount] = useState<number>(500);
  const [custom, setCustom] = useState("");
  const [method, setMethod] = useState("UPI");
  const [paying, setPaying] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const choosePreview = (key: StateKey) => {
    setPreview(key);
    setBalance(STATES[key].balance);
  };

  const level = balance <= 0 ? "empty" : balance < LOW_BALANCE ? "low" : "ok";
  const days = Math.floor(balance / USUAL_DAILY_SPEND);
  const valid = amount >= MIN_ADD && amount <= MAX_ADD;

  const pickAmount = (n: number) => {
    setAmount(n);
    setCustom("");
  };

  const pay = () => {
    if (!valid || paying) return;
    setPaying(true);
    // Sample only: the real payment gateway comes with the wallet module.
    timer.current = setTimeout(() => {
      setBalance((b) => b + amount);
      setTxs((t) => [
        { id: Date.now(), kind: "recharge", title: "Money added", detail: method, when: "Just now", group: "Today", amount },
        ...t,
      ]);
      setPaying(false);
      notify(`${money(amount)} added to your wallet`);
    }, 900);
  };

  const shown = useMemo(
    () => txs.filter((t) => (filter === "all" ? true : filter === "in" ? t.amount > 0 : t.amount < 0)),
    [txs, filter],
  );
  const groups = useMemo(() => {
    const out: { name: string; items: Tx[] }[] = [];
    for (const t of shown) {
      const g = out.find((x) => x.name === t.group);
      if (g) g.items.push(t);
      else out.push({ name: t.group, items: [t] });
    }
    return out;
  }, [shown]);

  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle sub="Add money once and your orders are paid from it.">Wallet</PageTitle>
        <span className="rounded-full border border-ink px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em]">
          Preview · sample data
        </span>
      </div>

      <div className="mt-4 inline-flex items-center gap-1 rounded-full bg-mist p-1" role="group" aria-label="Preview a wallet state">
        <span className="px-3 text-xs font-semibold text-slate">Preview state</span>
        {(Object.keys(STATES) as StateKey[]).map((key) => (
          <button key={key} type="button" aria-pressed={preview === key} onClick={() => choosePreview(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
              preview === key ? "bg-ink text-white" : "text-ink hover:bg-line"}`}>
            {STATES[key].label}
          </button>
        ))}
      </div>

      <Stagger className="mt-5 grid items-start gap-5 lg:grid-cols-[1fr_1.1fr]" y={16} duration={0.5} stagger={0.07}>
        <div className="space-y-5">
          <section className="rounded-sheet bg-ink p-6 text-white md:p-8" aria-label="Wallet balance">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/60">Wallet balance</p>
            <Amount value={balance} className="mt-2 block font-display text-5xl font-semibold tracking-tight tabular-nums md:text-6xl" />
            <p className="mt-3 flex items-start gap-2 text-sm text-white/75">
              {level !== "ok" && <Info className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>
                {level === "ok" && `About ${days} days of your usual order (${money(USUAL_DAILY_SPEND)} a day).`}
                {level === "low" && "Your balance is low. Add money to keep ordering."}
                {level === "empty" && "Your wallet is empty. Add money to place your next order."}
              </span>
            </p>
            <div className="mt-5 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-white/10 px-3 py-1.5">Paid from here: your orders</span>
              <span className="rounded-full bg-white/10 px-3 py-1.5">₹0.50 platform fee per order</span>
            </div>
          </section>

          <section className="rounded-card border border-line p-5 md:p-6" aria-label="Add money">
            <h2 className="font-display text-2xl font-semibold tracking-tight">Add money</h2>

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
              <span className="mt-1 block text-xs text-slate">From ₹{MIN_ADD} to ₹{MAX_ADD.toLocaleString("en-IN")}.</span>
            </label>

            <div className="mt-5 space-y-2" role="radiogroup" aria-label="Pay with">
              {METHODS.map(({ id, label, hint, Icon }) => (
                <button key={id} type="button" role="radio" aria-checked={method === id} onClick={() => setMethod(id)}
                  className={`flex w-full items-center gap-3 rounded-[14px] border-2 px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                    method === id ? "border-ink" : "border-line hover:border-ink"}`}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-mist"><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{label}</span>
                    <span className="block text-xs text-slate">{hint}</span>
                  </span>
                  <span className={`grid h-5 w-5 place-items-center rounded-full border-2 ${method === id ? "border-ink" : "border-line"}`}>
                    {method === id && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
                  </span>
                </button>
              ))}
            </div>

            <button type="button" onClick={pay} disabled={!valid || paying} className="btn btn-primary mt-5 w-full py-3.5 text-sm">
              {paying ? "Processing…" : valid ? `Add ${money(amount)}` : "Enter an amount"}
            </button>
            <p className="mt-3 text-center text-xs text-slate">Sample only. No real payment is made.</p>
          </section>
        </div>

        <section className="rounded-card border border-line p-5 md:p-6" aria-label="Wallet activity">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-semibold tracking-tight">Activity</h2>
            <div className="flex gap-1.5" role="group" aria-label="Filter activity">
              {([["all", "All"], ["in", "Added"], ["out", "Spent"]] as const).map(([key, label]) => (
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
                      const incoming = t.amount > 0;
                      return (
                        <li key={t.id} className="flex items-center gap-3 py-3.5">
                          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${incoming ? "bg-ink text-white" : "bg-mist"}`}>
                            <Icon className="h-[18px] w-[18px]" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold">{t.title}</p>
                            <p className="line-clamp-2 text-xs text-slate">{t.detail}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className={`text-sm tabular-nums ${incoming ? "font-extrabold" : "font-semibold"}`}>
                              {incoming ? "+" : "−"}{money(t.amount)}
                            </p>
                            <p className="text-xs text-slate">{t.when}</p>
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
    </Shell>
  );
}
