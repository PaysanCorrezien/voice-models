type Table = Record<string, unknown>;

const isTable = (value: unknown): value is Table => typeof value === "object" && value !== null && !Array.isArray(value);
const key = (name: string) => (/^[\w-]+$/.test(name) ? name : JSON.stringify(name));

function inline(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inline).join(", ")}]`;
  if (isTable(value)) return `{ ${Object.entries(value).map(([name, item]) => `${key(name)} = ${inline(item)}`).join(", ")} }`;
  return JSON.stringify(value);
}

function section(path: string[], table: Table, nested: (path: string[]) => boolean): string[] {
  const own: string[] = [];
  const children: string[] = [];
  for (const [name, value] of Object.entries(table)) {
    if (value === undefined) continue;
    const at = [...path, name];
    if (isTable(value) && nested(at)) children.push(...section(at, value, nested));
    else if (Array.isArray(value) && value.length > 0 && value.every(isTable)) {
      children.push(...value.map((item) => [`[[${at.map(key).join(".")}]]`, ...section([], item, () => false)].join("\n")));
    } else own.push(`${key(name)} = ${inline(value)}`);
  }
  if (path.length > 0 && own.length > 0) own.unshift(`[${path.map(key).join(".")}]`);
  return [...(own.length > 0 ? [own.join("\n")] : []), ...children];
}

export function modelToml(model: Table): string {
  return `${section([], model, (path) => (path.length === 1 && path[0] !== "request") || (["features", "other"].includes(path[0]!) && path.length === 2)).join("\n\n")}\n`;
}
