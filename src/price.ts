import type { AddOn, ModelType, Price } from "./schema.ts";

export const CHARACTERS_PER_MINUTE = 1000;
const MINUTES_PER_MILLION_CHARACTERS = 1_000_000 / CHARACTERS_PER_MINUTE;

export type PriceBasis = Pick<Price, "amount" | "outputAmount" | "unit" | "tokensPerMinute">;

function perMinute(price: PriceBasis, amount: number, side: "input" | "output"): number | undefined {
  switch (price.unit) {
    case "minute": return amount;
    case "hour": return amount / 60;
    case "million_characters": return amount / MINUTES_PER_MILLION_CHARACTERS;
    case "million_tokens": return price.tokensPerMinute && (amount * price.tokensPerMinute[side]) / 1_000_000;
  }
}

export function comparablePrice(type: ModelType, price?: PriceBasis): number | undefined {
  if (!price) return undefined;
  if (type === "tts" && price.unit === "million_characters") return price.amount;
  const input = perMinute(price, price.amount, "input");
  const output = perMinute(price, price.outputAmount ?? 0, "output");
  if (input === undefined || output === undefined) return undefined;
  const conversation = type === "s2s" && price.outputAmount !== undefined;
  const minute = (input + output) / (conversation ? 2 : 1);
  return minute * (type === "tts" ? MINUTES_PER_MILLION_CHARACTERS : 60);
}

export function priceOn(price: Price, date: string): Price {
  return price.next && date >= price.next.from ? { ...price, amount: price.next.amount } : price;
}

export function isEstimate(type: ModelType, price: PriceBasis & { estimated: boolean }): boolean {
  return price.estimated
    || price.unit === "million_tokens"
    || (type === "tts" && price.unit !== "million_characters")
    || (type === "s2s" && price.outputAmount !== undefined);
}

export function totalPrice(base: number, addOns: AddOn[]): number {
  return addOns.reduce(
    (total, addOn) => total + ("perHour" in addOn ? addOn.perHour : (base * addOn.percent) / 100),
    base,
  );
}

export function formatPrice(amount: number | undefined, estimated = false): string {
  if (amount === undefined) return "—";
  const text = amount.toFixed(amount > 0 && amount < 1 ? 3 : 2).replace(/(\.\d\d)0$/, "$1");
  return `${estimated ? "≈" : ""}$${text}`;
}
