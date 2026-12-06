const php2 = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const php0 = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  maximumFractionDigits: 0,
});

const int = new Intl.NumberFormat("en-PH");

/** ₱412,860.00 — for document amounts. */
export function formatPHP(amount: number): string {
  return php2.format(amount);
}

/** ₱412,860 — for KPIs, charts and compact figures. */
export function formatPHP0(amount: number): string {
  return php0.format(amount);
}

/** 1,240 */
export function formatInt(value: number): string {
  return int.format(value);
}
