import type { AddOn, ModelType, Price } from "./schema.ts";

export const CHARACTERS_PER_MINUTE = 1000;
const HOUR_IN_MILLION_CHARACTERS = (CHARACTERS_PER_MINUTE * 60) / 1_000_000;

export type PriceBasis = Pick<Price, "amount" | "unit">;

export function comparablePrice(type: ModelType, price: PriceBasis): number {
  const perHour = price.unit === "minute" ? price.amount * 60 : price.amount;
  if (type === "stt") return perHour;
  return price.unit === "million_characters" ? price.amount : perHour / HOUR_IN_MILLION_CHARACTERS;
}

export function priceOn(price: Price, date: string): Price {
  return price.next && date >= price.next.from ? { ...price, amount: price.next.amount } : price;
}

export function isEstimate(type: ModelType, price: PriceBasis & { estimated: boolean }): boolean {
  return price.estimated || (type === "tts" && price.unit !== "million_characters");
}

export function totalPrice(base: number, addOns: AddOn[]): number {
  return addOns.reduce(
    (total, addOn) => total + ("perHour" in addOn ? addOn.perHour : (base * addOn.percent) / 100),
    base,
  );
}

export function formatPrice(amount: number, estimated = false): string {
  const text = amount.toFixed(amount < 1 ? 3 : 2).replace(/(\.\d\d)0$/, "$1");
  return `${estimated ? "≈" : ""}$${text}`;
}
