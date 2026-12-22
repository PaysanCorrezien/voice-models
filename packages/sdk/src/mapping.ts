import type { ModelType, RequestOptions, Support } from "./generated.ts";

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

function assign(target: Record<string, unknown>, path: string, value: unknown, append = false) {
  const keys = path.split(".");
  let node: any = target;
  keys.forEach((key, index) => {
    const next = keys[index + 1];
    if (next !== undefined) node = node[key] ??= /^\d+$/.test(next) ? [] : {};
    else if (append && Array.isArray(node[key])) node[key].push(...(value as unknown[]));
    else node[key] = value;
  });
}

function assignAll(target: Record<string, unknown>, values: Record<string, unknown> = {}) {
  for (const [path, value] of Object.entries(values)) assign(target, path, value);
}

export function mapRequest<T extends ModelType>(model: MappableModel<T>, options: RequestOptions[T]): MappedRequest {
  const result: MappedRequest = { request: {}, inText: [], alwaysOn: [], unmapped: [], unsupported: [] };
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
      const mapped = {
        value: () => value,
        inverted: () => !value,
        list: () => [value].flat(),
        first: () => [value].flat()[0],
      }[field.as]();
      assign(result.request, field.path, mapped, field.as === "list");
    }
    assignAll(result.request, field.also);
  }
  return result;
}
