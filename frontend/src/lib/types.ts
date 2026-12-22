// Shapes returned by the backend (backend/app/api/v1 and services/shop.py).

export type Role = "admin" | "milkman" | "customer";

export type User = { id: number; name: string; phone: string; role: Role; email: string | null };

/** What the server says after it emails a code: the masked address, and how long to wait before asking again. */
export type CodeSent = { email: string; expires_minutes: number; resend_after_seconds: number };

export type MilkmanInfo = {
  id: number;
  shop_name: string;
  name: string;
  phone: string;
  cutoff: string; // "23:30"
  cutoff_label: string; // "11:30 PM"
  open: boolean;
};

export type Product = {
  id: number;
  brand: string;
  name: string;
  size: string;
  category: string;
  price: number;
  image_url: string | null;
};

export type CartLine = {
  product_id: number;
  brand: string;
  name: string;
  size: string;
  price: number;
  quantity: number;
  line_total: number;
  image_url: string | null;
  available: boolean;
};

export type Cart = { lines: CartLine[]; item_count: number; total: number; balance: number }; // balance: tokens held

export type OrderLine = {
  product_id: number;
  brand: string;
  name: string;
  size: string;
  quantity: number;
  unit_price: number;
  current_price: number | null;
  image_url: string | null;
};

export type OrderStatus = "placed" | "delivered" | "missed" | "cancelled";

export type Order = {
  id: number;
  delivery_date: string;
  status: OrderStatus;
  total: number; // tokens the order used
  daily: boolean; // placed automatically by the daily supply
  created_at: string;
  current_total: number | null; // what the packets still sold would cost today
  unavailable: number; // packets in it the milkman no longer sells
  can_cancel: boolean; // still placed and the milkman's cutoff has not passed
  lines: OrderLine[];
};

export type Home = {
  milkman: MilkmanInfo;
  categories: string[];
  products: Product[];
  last_order: Order | null;
};

export type MilkmanChoice = { id: number; shop_name: string; name: string; phone: string };

export type DailyLine = {
  product_id: number; brand: string; name: string; size: string; quantity: number; price: number;
  line_total: number; image_url: string | null; available: boolean;
};

export type Daily = {
  exists: boolean;
  status: "active" | "paused" | null;
  items: DailyLine[];
  per_day: number;
  pause_reason: string | null;
  next_date: string | null; // the next day an edit or a pause still changes
  skipped_on: string | null;
  skip_note: string | null;
};
