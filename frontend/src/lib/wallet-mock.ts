// SAMPLE DATA for the wallet preview. The real balance and payments come with the wallet module.

export type TxKind = "recharge" | "order" | "refund";

export type Tx = {
  id: number;
  kind: TxKind;
  title: string;
  detail: string;
  when: string; // time or short date
  group: string; // the heading it is listed under
  amount: number; // plus when money comes in, minus when it goes out
};

export const SAMPLE_TRANSACTIONS: Tx[] = [
  { id: 6, kind: "order", title: "Order #2", detail: "Double Toned Milk, Pasteurised Toned Milk · ₹48 + ₹0.50 platform fee", when: "9:41 PM", group: "Today", amount: -48.5 },
  { id: 5, kind: "recharge", title: "Money added", detail: "UPI", when: "9:12 AM", group: "Today", amount: 1000 },
  { id: 4, kind: "order", title: "Order #1", detail: "Sweet Lassi, Toned Milk · ₹68 + ₹0.50 platform fee", when: "8:02 PM", group: "Yesterday", amount: -68.5 },
  { id: 3, kind: "refund", title: "Refund", detail: "Missed delivery · Order #38", when: "7:15 AM", group: "28 Nov", amount: 25.5 },
  { id: 2, kind: "order", title: "Order #37", detail: "Special Toned Milk × 2 · ₹24 + ₹0.50 platform fee", when: "9:20 PM", group: "27 Nov", amount: -24.5 },
  { id: 1, kind: "recharge", title: "Money added", detail: "Card", when: "6:48 PM", group: "27 Nov", amount: 500 },
];

// What a customer spends on a usual day, to show "about N days of milk".
export const USUAL_DAILY_SPEND = 68;

export const STATES = {
  healthy: { label: "Healthy", balance: 842.5 },
  low: { label: "Low", balance: 38 },
  empty: { label: "Empty", balance: 0 },
} as const;

export type StateKey = keyof typeof STATES;
