import type { ModelInput, ModelType } from "../src/schema.ts";

export interface Listing {
  provider: string;
  name: string;
  id?: string;
  type: ModelType;
  modes: ModelInput["modes"];
  released?: string;
  openWeights?: boolean;
  weights?: string;
  languages?: ModelInput["languages"];
  price?: ModelInput["price"];
  source: string;
}

export interface SyncSource {
  id: string;
  urls: string[];
  translate(pages: string[]): Listing[];
}

export const isDate = (value?: string | null) => (value ? value.slice(0, 10) : undefined);
export const round = (value: number) => Number(value.toPrecision(6));
