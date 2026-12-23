import { z } from "zod";

const Id = z.string().regex(/^[a-z0-9][a-z0-9.-]*$/);
const DateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Json = z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.record(z.string(), z.string())]);

export const ModelType = z.enum(["stt", "tts", "s2s"]).meta({ id: "ModelType" });
export const Mode = z.enum(["batch", "realtime"]).meta({ id: "Mode" });
export const Status = z.enum(["ga", "preview", "deprecated"]).meta({ id: "Status" });

const RequestField = z.strictObject({
  path: z.string().min(1),
  as: z.enum(["value", "inverted", "list", "first"]).default("value"),
  item: z.string().optional(),
  pair: z.strictObject({ key: z.string(), value: z.string() }).optional(),
  separator: z.string().optional(),
  json: z.boolean().optional(),
  whenTrue: Json.optional(),
  also: z.record(z.string(), Json).optional(),
  whenUnset: z.record(z.string(), Json).optional(),
});
const TextSyntax = z.strictObject({ syntax: z.string().min(1) });
export const FieldMapping = z.union([RequestField, TextSyntax]).meta({ id: "FieldMapping" });

export const Feature = z.strictObject({
  id: z.string().regex(/^[a-z][a-zA-Z]*$/),
  name: z.string(),
  type: ModelType,
  group: z.string(),
  description: z.string(),
  value: z.enum(["boolean", "string", "number", "list", "pairs", "capability"]),
  example: Json.optional(),
  filter: z.strictObject({ label: z.string(), value: z.string().optional() }).optional(),
});

export const AddOn = z.union([
  z.strictObject({ perHour: z.number().positive() }),
  z.strictObject({ percent: z.number().positive() }),
]).meta({ id: "AddOn" });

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
}).meta({ id: "Support" });

export const OtherFeature = Support.omit({ supported: true }).extend({
  name: z.string(),
  description: z.string(),
}).strict().meta({ id: "OtherFeature" });

const TokensPerMinute = z.strictObject({ input: z.number().positive(), output: z.number().positive() });

const Price = z.strictObject({
  amount: z.number().nonnegative(),
  outputAmount: z.number().nonnegative().optional(),
  unit: z.enum(["minute", "hour", "million_characters", "million_tokens"]),
  tokensPerMinute: TokensPerMinute.optional(),
  estimated: z.boolean().default(false),
  official: z.string().optional(),
  note: z.string().optional(),
  source: z.string(),
}).meta({ id: "Price" });

const Languages = z.strictObject({
  count: z.number().int().positive(),
  atLeast: z.boolean().default(false),
  codes: z.array(z.string()).min(1).optional(),
  source: z.string(),
}).meta({ id: "Languages" });

export const Model = z.strictObject({
  name: z.string(),
  type: ModelType,
  modelId: z.string().optional(),
  request: z.record(z.string(), Json).optional(),
  modes: z.array(Mode).min(1),
  status: Status,
  description: z.string(),
  released: DateString.optional(),
  openWeights: z.boolean().optional(),
  weights: z.url().optional(),
  onDevice: z.strictObject({ source: z.string(), note: z.string().optional() }).optional(),
  shutdown: DateString.optional(),
  checked: DateString,
  source: z.string(),
  synced: z.array(z.string()).optional(),
  languages: z.union([
    Languages.omit({ count: true }).required({ codes: true }),
    Languages.omit({ codes: true }),
  ]).optional(),
  price: Price.optional(),
  limits: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
  formats: z.array(z.string()).optional(),
  conflicts: z
    .array(z.strictObject({ features: z.array(z.string()).min(1), note: z.string(), source: z.string() }))
    .default([]),
  undocumented: z.record(z.string(), z.string()).default({}),
  features: z.record(z.string(), Support).default({}),
  other: z.record(z.string().regex(/^[a-z][a-zA-Z]*$/), OtherFeature).default({}),
});

export const Provider = z.strictObject({
  name: z.string(),
  website: z.url(),
  docs: z.url(),
  tokensPerMinute: TokensPerMinute.optional(),
  sources: z.record(Id, z.url()).default({}),
  fields: z
    .strictObject({
      stt: z.record(z.string(), FieldMapping).default({}),
      tts: z.record(z.string(), FieldMapping).default({}),
      s2s: z.record(z.string(), FieldMapping).default({}),
    })
    .default({ stt: {}, tts: {}, s2s: {} }),
});

export type ModelType = z.infer<typeof ModelType>;
export type Feature = z.infer<typeof Feature>;
export type FieldMapping = z.infer<typeof FieldMapping>;
export type AddOn = z.infer<typeof AddOn>;
export type Support = z.infer<typeof Support>;
export type Price = z.infer<typeof Price>;
export type ModelData = z.infer<typeof Model>;
export type ModelInput = z.input<typeof Model>;
export type ProviderInput = z.input<typeof Provider>;
export type ProviderData = z.infer<typeof Provider>;

export const CatalogModel = Model.extend({ id: z.string(), provider: z.string(), languages: Languages.optional() });
export const CatalogProvider = Provider.omit({ fields: true, sources: true, tokensPerMinute: true }).extend({
  id: z.string(),
  models: z.record(z.string(), CatalogModel),
});
export const Catalog = z.strictObject({
  features: z.array(Feature),
  languages: z.record(z.string(), z.string()),
  providers: z.record(z.string(), CatalogProvider),
});

export type CatalogModel = z.infer<typeof CatalogModel>;
export type CatalogProvider = z.infer<typeof CatalogProvider>;
export type Catalog = z.infer<typeof Catalog>;
