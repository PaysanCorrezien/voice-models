import { formatPrice, totalPrice } from "../price.ts";
import type { AddOn } from "../schema.ts";

interface SearchEntry { title: string; subtitle: string; kind: string; href: string }

const dialog = (id: string) => document.getElementById(id) as HTMLDialogElement;

function sortBy(header: HTMLTableCellElement, direction: string) {
  const table = header.closest("table")!;
  const column = header.cellIndex;
  const numeric = header.dataset.type === "number";
  const sign = direction === "ascending" ? 1 : -1;
  for (const other of table.querySelectorAll<HTMLTableCellElement>("th.sortable")) {
    const active = other === header;
    if (active) other.setAttribute("aria-sort", direction);
    else other.removeAttribute("aria-sort");
    other.querySelector(".sort-indicator")!.textContent = active ? (sign > 0 ? "↑" : "↓") : "";
  }
  const key = (row: HTMLTableRowElement) => row.cells[column]!.dataset.sort ?? row.cells[column]!.textContent ?? "";
  const body = table.tBodies[0]!;
  const unknown = (row: HTMLTableRowElement) => Number(key(row) === "");
  body.append(...[...body.rows].sort((a, b) =>
    unknown(a) - unknown(b)
    || sign * (numeric ? Number(key(a)) - Number(key(b)) : key(a).localeCompare(key(b), "en", { numeric: true }))));
}

function applyFilters(form: HTMLFormElement) {
  const section = form.closest<HTMLElement>("[data-model-table]")!;
  for (const label of form.querySelectorAll<HTMLLabelElement>(".active-filter")) label.hidden = !(label.control as HTMLInputElement).checked;
  const choices = new FormData(form);
  const needed = choices.getAll("with").map(String);
  const mode = String(choices.get("mode") ?? "");
  const provider = choices.get("provider");
  const words = String(choices.get("q")).toLowerCase().split(/\s+/).filter(Boolean);
  for (const cell of section.querySelectorAll<HTMLElement>("[data-extra]")) cell.hidden = !needed.includes(cell.dataset.extra!);
  const language = String(choices.get("language") ?? "");
  let shown = 0;
  let unlisted = 0;
  for (const row of section.querySelectorAll<HTMLTableRowElement>("tbody tr")) {
    const costs: Record<string, AddOn | null> = JSON.parse(row.dataset.costs!);
    const others = (
      needed.every((id) => id in costs) &&
      (!mode || row.dataset.modes!.split(" ").includes(mode)) &&
      (!provider || row.dataset.provider === provider) &&
      (!choices.has("open") || "open" in row.dataset) &&
      (!choices.has("device") || "device" in row.dataset) &&
      words.every((word) => row.cells[0]!.textContent.toLowerCase().includes(word) || row.dataset.provider!.includes(word)) &&
      (choices.has("deprecated") || row.dataset.status !== "deprecated")
    );
    const spoken = row.dataset.languages?.split(" ");
    row.hidden = !others || (!!language && !spoken?.includes(language));
    if (others && !spoken) unlisted++;
    if (!row.hidden) shown++;
    if (row.dataset.base === undefined) continue;
    const total = totalPrice(Number(row.dataset.base), needed.flatMap((id) => costs[id] ?? []));
    const cell = row.querySelector<HTMLTableCellElement>("[data-price]")!;
    cell.textContent = formatPrice(total, "estimated" in row.dataset);
    cell.dataset.sort = String(total);
  }
  section.querySelector("[data-count]")!.textContent = String(shown);
  const note = section.querySelector<HTMLElement>("[data-unlisted]")!;
  note.hidden = !language || unlisted === 0;
  note.textContent = `${unlisted} more ${unlisted === 1 ? "model has" : "models have"} no published language list`;
  section.toggleAttribute("data-empty", shown === 0);
  const sorted = section.querySelector<HTMLTableCellElement>("th[aria-sort]");
  if (sorted) sortBy(sorted, sorted.getAttribute("aria-sort")!);
  const query = new URLSearchParams([...choices].flatMap(([key, value]) => (value ? [[key, String(value)]] : [])));
  history.replaceState(null, "", query.size ? `?${query}` : location.pathname);
}

const form = document.querySelector<HTMLFormElement>("form.filters");
if (form) {
  const query = new URLSearchParams(location.search);
  for (const field of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")) {
    const values = query.getAll(field.name);
    if (!values.length) continue;
    if (field.type === "checkbox" || field.type === "radio") (field as HTMLInputElement).checked = values.includes(field.value);
    else field.value = values[0]!;
  }
  form.addEventListener("input", () => applyFilters(form));
  form.addEventListener("submit", (event) => event.preventDefault());
  applyFilters(form);
}

let entries: Promise<SearchEntry[]> | undefined;
const input = document.getElementById("search-input") as HTMLInputElement;
const results = document.getElementById("search-results")!;

function titleRank(entry: SearchEntry, terms: string[]): number {
  const words = entry.title.toLowerCase().split(/\s+/);
  return terms.filter((term) => words.some((word) => word.startsWith(term))).length;
}

async function search() {
  entries ??= fetch(new URL("search.json", import.meta.url)).then((response) => response.json());
  const all = await entries;
  const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((entry) => {
    const text = `${entry.title} ${entry.subtitle} ${entry.kind}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  }).sort((a, b) => titleRank(b, terms) - titleRank(a, terms));
  results.replaceChildren(...found.map((entry, index) => {
    const link = document.createElement("a");
    link.className = "search-result";
    link.href = entry.href;
    link.setAttribute("role", "option");
    const body = document.createElement("span");
    body.className = "search-result-body";
    const top = document.createElement("span");
    top.className = "search-result-top";
    for (const [parent, className, text] of [[top, "search-result-title", entry.title], [top, "search-result-kind", entry.kind], [body, "search-result-subtitle", entry.subtitle]] as const) {
      const span = document.createElement("span");
      span.className = className;
      span.textContent = text;
      parent.append(span);
    }
    body.prepend(top);
    link.append(body);
    if (index === 0) link.classList.add("is-active");
    return link;
  }));
  document.getElementById("search-count")!.textContent = `${found.length} ${found.length === 1 ? "result" : "results"}`;
  document.getElementById("search-empty")!.hidden = found.length > 0;
}

function moveSelection(step: number) {
  const links = [...results.querySelectorAll<HTMLAnchorElement>(".search-result")];
  const current = links.findIndex((link) => link.classList.contains("is-active"));
  const next = links[(current + step + links.length) % links.length];
  links[current]?.classList.remove("is-active");
  next?.classList.add("is-active");
  next?.scrollIntoView({ block: "nearest" });
}

function open(id: string) {
  for (const other of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) other.close();
  dialog(id).showModal();
  if (id === "search-modal") {
    input.select();
    void search();
  }
}

input.addEventListener("input", search);
input.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    moveSelection(event.key === "ArrowDown" ? 1 : -1);
  } else if (event.key === "Enter") {
    results.querySelector<HTMLAnchorElement>(".is-active")?.click();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") document.querySelector(".feature-menu")?.removeAttribute("open");
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    open("search-modal");
  }
});

document.addEventListener("click", async (event) => {
  const target = event.target as HTMLElement;
  if (!target.closest(".feature-menu, .active-filter")) document.querySelector(".feature-menu")?.removeAttribute("open");
  const opener = target.closest<HTMLElement>("[data-open]");
  if (opener) return open(opener.dataset.open!);
  if (target instanceof HTMLDialogElement || target.closest("[data-close], .search-result")) {
    target.closest("dialog")!.close();
    return;
  }
  const header = target.closest<HTMLTableCellElement>("th.sortable");
  if (header) return sortBy(header, header.getAttribute("aria-sort") === "ascending" ? "descending" : "ascending");
  const copy = target.closest<HTMLElement>("[data-copy-value]");
  if (copy) {
    const copied = await navigator.clipboard.writeText(copy.dataset.copyValue!).then(() => true, () => false);
    copy.classList.toggle("copied", copied);
    copy.classList.toggle("copy-failed", !copied);
  }
});

for (const link of document.querySelectorAll<HTMLAnchorElement>("a[data-absolute]")) link.textContent = link.href;
