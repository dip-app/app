/** Dollars typed by a person to integer cents; NaN when the text is not a valid amount. */
export function dollarsToCents(text: string): number {
  const trimmed = text.trim();
  if (trimmed === "") return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return Number.NaN;
  return Math.round(Number(trimmed) * 100);
}

export function centsToDollars(cents: number): string {
  return cents === 0 ? "" : (cents / 100).toFixed(2);
}
