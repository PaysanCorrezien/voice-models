import type { CatalogModel } from "./schema.ts";

export interface MappedRequest {
  request: Record<string, unknown>;
  inText: string[];
  alwaysOn: string[];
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

export function mapRequest(model: CatalogModel, options: Record<string, unknown>): MappedRequest {
  const result: MappedRequest = { request: {}, inText: [], alwaysOn: [], unsupported: [] };
  assignAll(result.request, model.request);
  for (const [id, support] of Object.entries(model.features)) {
    if (!(id in options) && support.field && "path" in support.field) {
      assignAll(result.request, support.field.whenUnset);
    }
  }
  for (const [id, value] of Object.entries(options)) {
    const support = model.features[id];
    const accepted = support?.values;
    if (!support?.supported || (accepted && [value].flat().some((item) => !accepted.includes(String(item))))) {
      result.unsupported.push(id);
      continue;
    }
    if (!support.field) {
      result.alwaysOn.push(id);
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
