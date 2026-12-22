import { z } from "zod";

const Id = z.string().regex(/^[a-z0-9][a-z0-9.-]*$/);
const DateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Json: z.ZodType<unknown> = z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]);

export const ModelType = z.enum(["stt", "tts"]);
export const Mode = z.enum(["batch", "realtime"]);
export const Status = z.enum(["ga", "preview", "deprecated"]);

const RequestField = z.strictObject({
  path: z.string().min(1),
  as: z.enum(["value", "inverted", "list", "first"]).default("value"),
  whenTrue: Json.optional(),
  also: z.record(z.string(), Json).optional(),
  whenUnset: z.record(z.string(), Json).optional(),
});
const TextSyntax = z.strictObject({ syntax: z.string().min(1) });
export const FieldMapping = z.union([RequestField, TextSyntax]);

export const Feature = z.strictObject({
  id: z.string().regex(/^[a-z][a-zA-Z]*$/),
  name: z.string(),
  type: ModelType,
  description: z.string(),
  value: z.enum(["boolean", "string", "number", "list", "capability"]),
  example: Json.optional(),
  filter: z.strictObject({ label: z.string(), value: z.string().optional() }).optional(),
});

export const AddOn = z.union([
  z.strictObject({ perHour: z.number().positive() }),
  z.strictObject({ percent: z.number().positive() }),
]);

export const Support = z.strictObject({
  supported: z.boolean().default(true),
  always: z.boolean().default(false),
  evidence: z.enum(["documented", "tested"]).default("documented"),
  source: z.string(),
  values: z.array(z.string()).optional(),
  limits: z.record(z.string(), z.number().positive()).optional(),
  addOn: AddOn.optional(),
  note: z.string().optional(),
  example: Json.optional(),
  field: FieldMapping.optional(),
});

const Price = z.strictObject({
  amount: z.number().positive(),
  unit: z.enum(["minute", "hour", "million_characters"]),
  estimated: z.boolean().default(false),
  official: z.string().optional(),
  note: z.string().optional(),
  source: z.string(),
  next: z.strictObject({ from: DateString, amount: z.number().positive() }).optional(),
});

export const Model = z.strictObject({
  name: z.string(),
  type: ModelType,
  modelId: z.string().optional(),
  request: z.record(z.string(), Json).optional(),
  modes: z.array(Mode).min(1),
  status: Status,
  description: z.string(),
  released: DateString.optional(),
  shutdown: DateString.optional(),
  checked: DateString,
  source: z.string(),
  languages: z.strictObject({
    count: z.number().int().positive(),
    atLeast: z.boolean().default(false),
    codes: z.array(z.string()).optional(),
    source: z.string(),
  }).optional(),
  price: Price,
  limits: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
  formats: z.array(z.string()).optional(),
  conflicts: z
    .array(z.strictObject({ features: z.array(z.string()).min(1), note: z.string(), source: z.string() }))
    .default([]),
  features: z.record(z.string(), Support),
});

export const Provider = z.strictObject({
  name: z.string(),
  website: z.url(),
  docs: z.url(),
  sources: z.record(Id, z.url()),
  fields: z
    .strictObject({
      stt: z.record(z.string(), FieldMapping).default({}),
      tts: z.record(z.string(), FieldMapping).default({}),
    })
    .default({ stt: {}, tts: {} }),
});

export type ModelType = z.infer<typeof ModelType>;
export type Feature = z.infer<typeof Feature>;
export type FieldMapping = z.infer<typeof FieldMapping>;
export type AddOn = z.infer<typeof AddOn>;
export type Support = z.infer<typeof Support>;
export type Price = z.infer<typeof Price>;
export type ModelData = z.infer<typeof Model>;
export type ProviderData = z.infer<typeof Provider>;

export interface CatalogModel extends ModelData {
  id: string;
  provider: string;
}
export interface CatalogProvider extends Omit<ProviderData, "fields" | "sources"> {
  id: string;
  models: Record<string, CatalogModel>;
}
export interface Catalog {
  features: Feature[];
  providers: Record<string, CatalogProvider>;
}
