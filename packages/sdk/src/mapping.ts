import type { FieldMapping, ModelType, RequestOptions, Support } from "./generated.ts";

export interface MappableModel<T extends ModelType = ModelType> {
  readonly type: T;
  readonly request?: Record<string, unknown>;
  readonly features: { readonly [id: string]: Support | undefined };
}

export interface MappedRequest {
  request: Record<string, unknown>;
  inText: string[];
  alwaysOn: string[];
  unmapped: string[];
  unsupported: string[];
}

function assign(target: Record<string, unknown>, path: string, value: unknown, join?: "list" | "text") {
  const keys = path.split(".");
  let node: any = target;
  keys.forEach((key, index) => {
    const next = keys[index + 1];
    if (next !== undefined) node = node[key] ??= /^\d+$/.test(next) ? [] : {};
    else if (join && Array.isArray(node[key]) && Array.isArray(value)) node[key] = [...new Set([...node[key], ...value])];
    else if (join === "text" && typeof node[key] === "string" && typeof value === "string") node[key] = `${node[key]}\n${value}`;
    else node[key] = value;
  });
}

function assignAll(target: Record<string, unknown>, values: Record<string, unknown> = {}) {
  for (const [path, value] of Object.entries(values)) assign(target, path, value);
}

function encode(value: unknown, field: Extract<FieldMapping, { path: string }>): unknown {
  const { item, pair, separator } = field;
  let result = value;
  if (field.as === "inverted") result = !value;
  if (field.as === "list") result = [value].flat();
  if (field.as === "first") result = [value].flat()[0];
  if (pair) result = Object.entries(value as Record<string, string>).map(([key, entry]) => ({ [pair.key]: key, [pair.value]: entry }));
  if (item) result = (result as unknown[]).map((entry) => ({ [item]: entry }));
  if (separator !== undefined) result = [result].flat().join(separator);
  return field.json ? JSON.stringify(result) : result;
}

export function mapRequest<T extends ModelType>(model: MappableModel<T>, options: RequestOptions[T]): MappedRequest {
  const result: MappedRequest = { request: {}, inText: [], alwaysOn: [], unmapped: [], unsupported: [] };
  const written = new Map<string, "list" | "text">();
  assignAll(result.request, model.request);
  for (const [id, support] of Object.entries(model.features)) {
    if (!(id in options) && support?.field && "path" in support.field) {
      assignAll(result.request, support.field.whenUnset);
    }
  }
  for (const [id, value] of Object.entries(options)) {
    if (value === undefined) continue;
    const support = model.features[id];
    const accepted = support?.values;
    if (!support?.supported || (accepted && [value].flat().some((item) => !accepted.includes(String(item))))) {
      result.unsupported.push(id);
      continue;
    }
    if (!support.field) {
      result[support.always ? "alwaysOn" : "unmapped"].push(id);
      continue;
    }
    const { field } = support;
    if ("syntax" in field) {
      result.inText.push(field.syntax);
      continue;
    }
    if (field.whenTrue !== undefined) {
      if (!value) continue;
      assign(result.request, field.path, field.whenTrue);
    } else {
      const before = written.get(field.path);
      const kind = before === "text" || field.separator !== undefined ? "text" : "list";
      assign(result.request, field.path, encode(value, field), before && kind);
      written.set(field.path, kind);
    }
    assignAll(result.request, field.also);
  }
  return result;
}
