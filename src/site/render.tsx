import type { Child } from "hono/jsx";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../load.ts";
import type { RequestOptions } from "../../packages/sdk/src/generated.ts";
import { mapRequest } from "../../packages/sdk/src/mapping.ts";
import { CHARACTERS_PER_MINUTE, comparablePrice, formatPrice, isEstimate } from "../price.ts";
import { type AddOn, type Catalog, type CatalogModel, type CatalogProvider, type Feature, type FieldMapping, ModelType, type Price, type Support } from "../schema.ts";

type Section = ModelType | "features" | "providers";

export const TYPES = ModelType.options;
export const typeHref = { stt: "/", tts: "/tts/", s2s: "/s2s/" } as const;
const TYPE_NAME = { stt: "Speech to text", tts: "Text to speech", s2s: "Speech to speech" } as const;
const UNIT = { stt: "hour", tts: "1M characters", s2s: "hour" } as const;
const PRICE_UNIT = { minute: "minute", hour: "hour", million_characters: "1M characters", million_tokens: "1M tokens" } as const;
const MODE_NAME = { batch: "Batch", realtime: "Streaming" } as const;
const DEFAULT_COLUMNS = 7;
const COMMON_LANGUAGE = 10;
const NAV: [Section, string, string][] = [
  ...TYPES.map((type): [Section, string, string] => [type, typeHref[type], TYPE_NAME[type]]),
  ["features", "/features/", "Features"],
  ["providers", "/providers/", "Providers"],
];

export const modelHref = (model: CatalogModel) => `/models/${model.provider}/${model.id}/`;
export const providerHref = (id: string) => `/providers/${id}/`;

const LOGO_DIR = path.join(DATA_DIR, "logos");
const logoFiles = new Map(readdirSync(LOGO_DIR).map((file) => [path.parse(file).name, file]));
const logos = new Map<string, string>();
function logo(provider: Pick<CatalogProvider, "id" | "name">): string {
  let html = logos.get(provider.id);
  if (!html) {
    const file = logoFiles.get(provider.id);
    const svg = file?.endsWith(".svg") ? readFileSync(path.join(LOGO_DIR, file), "utf8") : "";
    html = svg.includes("currentColor") ? svg
      : file ? `<img src="/logos/${file}" width="16" height="16" alt="" loading="lazy">`
      : `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="22" height="22" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="12" y="16.5" text-anchor="middle" font-size="13" font-weight="600" fill="currentColor">${provider.name[0]}</text></svg>`;
    logos.set(provider.id, html);
  }
  return html;
}

function Icon(props: { size?: number; children: Child }) {
  const size = props.size ?? 14;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {props.children}
    </svg>
  );
}
const SearchIcon = (props: { size?: number }) => (
  <Icon size={props.size}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></Icon>
);
const CloseIcon = () => <Icon size={18}><path d="M18 6 6 18M6 6l12 12" /></Icon>;

function Layout(props: { title: string; description: string; active: Section; children: Child }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title}</title>
        <meta name="description" content={props.description} />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=Rubik:wght@300..900&display=swap" />
        <link rel="stylesheet" href="/style.css" />
        <script type="module" src="/client.js" />
      </head>
      <body>
        <header>
          <div class="left">
            <a class="brand" href="/"><h1>Voice models</h1></a>
            <span class="slash" />
            <p>An open-source database of voice models</p>
          </div>
          <div class="right">
            <nav class="top-nav" aria-label="Primary">
              {NAV.map(([id, href, label]) => <a class={props.active === id ? "active" : ""} href={href}>{label}</a>)}
            </nav>
            <div class="search-container">
              <button type="button" class="search-trigger" data-open="search-modal" aria-label="Search" aria-keyshortcuts="Control+K Meta+K">
                <span class="search-trigger-label"><SearchIcon /><span>Search</span></span>
                <span class="search-shortcut">Ctrl K</span>
              </button>
            </div>
            <button type="button" id="help" data-open="modal">How to use</button>
            <button type="button" class="mobile-menu-trigger" data-open="mobile-menu" aria-label="Open menu">
              <Icon size={18}><path d="M4 6h16M4 12h16M4 18h16" /></Icon>
            </button>
          </div>
        </header>
        <main class="page-scroll">{props.children}</main>
        <MobileMenu active={props.active} />
        <SearchDialog />
        <HelpDialog />
      </body>
    </html>
  );
}

function DialogHeader(props: { title: string }) {
  return (
    <div class="header">
      <h2>{props.title}</h2>
      <button type="button" data-close aria-label="Close"><CloseIcon /></button>
    </div>
  );
}

function MobileMenu(props: { active: Section }) {
  return (
    <dialog id="mobile-menu" class="mobile-menu" aria-label="Menu">
      <DialogHeader title="Menu" />
      <nav class="mobile-menu-list" aria-label="Mobile">
        {NAV.map(([id, href, label]) => <a class={props.active === id ? "active" : ""} href={href}>{label}</a>)}
        <button type="button" data-open="search-modal">Search</button>
        <button type="button" data-open="modal">How to use</button>
      </nav>
    </dialog>
  );
}

function SearchDialog() {
  return (
    <dialog id="search-modal" class="search-modal" aria-label="Search">
      <div class="search-field">
        <span class="search-field-icon"><SearchIcon size={18} /></span>
        <input id="search-input" type="text" placeholder="Search models, providers and features" autocomplete="off" spellcheck={false} role="combobox" aria-expanded="true" aria-controls="search-results" aria-autocomplete="list" />
        <span class="search-escape">Esc</span>
      </div>
      <div id="search-count" class="search-count" />
      <div id="search-results" class="search-results" role="listbox" />
      <p id="search-empty" class="search-empty" hidden>No matching results.</p>
    </dialog>
  );
}

function HelpDialog() {
  const endpoints = ["/api.json", ...TYPES.map((type) => `/${type}.json`), "/features.json", "/languages.json"];
  return (
    <dialog id="modal" aria-label="How to use">
      <DialogHeader title="How to use" />
      <div class="body">
        <p>Pick the features you need above a table. Models without them disappear, and each price becomes the total with those features switched on.</p>
        <h2>Languages</h2>
        <p>Choosing a language keeps the models whose maker names it. Dialects and scripts count as one language, so our number can be lower than the maker’s. Models without a published list are left out, and the table says how many.</p>
        <h2>Prices</h2>
        <p>Speech to text is compared per hour of audio, and text to speech per million characters. ≈ marks a converted price. Voices billed by audio length are converted at {CHARACTERS_PER_MINUTE.toLocaleString("en")} characters per minute.</p>
        <p>Speech to speech is compared per hour of conversation, with each side speaking half the time. Real cost can be higher, because many providers bill earlier turns again.</p>
        <h2>Marks</h2>
        <p>✓ means the provider documents the feature. ✕ means the provider documents that it is missing. – means the provider’s docs don’t mention it, and links to the page we read. An empty cell is not researched yet.</p>
        <h2>API</h2>
        <p>The whole catalogue, one type of model, or the shared feature and language names, as JSON:</p>
        {endpoints.map((url) => <div class="code-block"><code>curl <a href={url} data-absolute>{url}</a></code></div>)}
        <h2>Feature names</h2>
        <p>Each feature has one name here. A model’s <code>field</code> says where that value goes in its provider’s request.</p>
      </div>
    </dialog>
  );
}

function ProviderLink(props: { provider: CatalogProvider }) {
  return (
    <a class="provider-link" href={providerHref(props.provider.id)}>
      <span class="provider-logo" dangerouslySetInnerHTML={{ __html: logo(props.provider) }} />
      <span>{props.provider.name}</span>
    </a>
  );
}

function CopyButton(props: { value: string }) {
  const label = `Copy ${props.value}`;
  return (
    <button type="button" class="copy-button" data-copy-value={props.value} aria-label={label} title={label}>
      <Icon><rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="m4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></Icon>
    </button>
  );
}

function Source(props: { url: string }) {
  return <a href={props.url} target="_blank" rel="noopener noreferrer">{new URL(props.url).hostname.replace(/^www\./, "")}</a>;
}

function SortableTh(props: { class?: string; extra?: string; type?: "text" | "number"; sort?: "ascending" | "descending"; children: Child }) {
  const type = props.type ?? "text";
  const indicator = <span class="sort-indicator" aria-hidden="true">{props.sort === "ascending" ? "↑" : ""}</span>;
  return (
    <th class={`sortable ${props.class ?? ""}`} data-type={type} data-extra={props.extra} hidden={!!props.extra} scope="col" aria-sort={props.sort}>
      <button type="button" class="sort-button">
        {type === "number" && indicator}
        {props.children}
        {type === "text" && indicator}
      </button>
    </th>
  );
}

function StatusBadge(props: { model: CatalogModel }) {
  return props.model.status === "ga" ? null : <span class="deprecated-badge">{props.model.status}</span>;
}

function addOnText(addOn: AddOn): string {
  return "perHour" in addOn ? `+${formatPrice(addOn.perHour)}` : `+${addOn.percent}%`;
}

function meetsFilter(feature: Feature, support?: Support): boolean {
  if (!support?.supported) return false;
  const value = feature.filter?.value;
  return !value || !!support.values?.includes(value);
}

function Missing(props: { model: CatalogModel; field: string; long?: boolean }) {
  const source = props.model.undocumented[props.field];
  if (!source) return props.long ? <span class="mark unknown">Not researched yet</span> : null;
  return <a class="mark unknown" href={source} target="_blank" rel="noopener noreferrer" title="Not mentioned in the provider’s docs">{props.long ? "– Not in the docs" : "–"}</a>;
}

function Mark(props: { feature: Feature; model: CatalogModel }) {
  const { feature, model } = props;
  const support = model.features[feature.id];
  if (!support) return <Missing model={model} field={feature.id} />;
  if (!meetsFilter(feature, support)) return <span class="mark no" title={support.note ?? "Not supported"}>✕</span>;
  return (
    <span class="mark yes" title={support.note}>
      ✓{support.addOn && <span class="add-on">{addOnText(support.addOn)}</span>}
    </span>
  );
}

function markRank(feature: Feature, support?: Support): number {
  return meetsFilter(feature, support) ? 2 : support ? 0 : 1;
}

function officialPrice(price: Price): string {
  if (price.official) return price.official;
  const amount = price.outputAmount === undefined ? `$${price.amount}` : `$${price.amount} in, $${price.outputAmount} out,`;
  return `${amount} per ${PRICE_UNIT[price.unit]}`;
}
const modeText = (model: CatalogModel) => (model.type === "s2s" ? "Live conversation" : model.modes.map((mode) => MODE_NAME[mode]).join(", "));
function byGroup<T extends { group: string }>(items: T[], heading: (group: string) => Child, row: (item: T) => Child) {
  return [...new Set(items.map((item) => item.group))].map((group) => (
    <>{heading(group)}{items.filter((item) => item.group === group).map(row)}</>
  ));
}
const languageNames = (catalog: Catalog, codes: Iterable<string>) =>
  [...codes].map((code) => [code, catalog.languages[code]!] as const).sort((a, b) => a[1].localeCompare(b[1], "en"));
const languageCount = (model: CatalogModel) =>
  model.languages && `${model.languages.count}${model.languages.atLeast ? "+" : ""}`;

function ModelTable(props: { catalog: Catalog; models: CatalogModel[]; type: ModelType; title: string; filters?: boolean }) {
  const { catalog, type } = props;
  const columns = catalog.features.filter((feature) => feature.type === type && feature.filter);
  const documented = (feature: Feature) => props.models.filter((model) => model.features[feature.id]).length;
  const visible = new Set([...columns].sort((a, b) => documented(b) - documented(a)).slice(0, DEFAULT_COLUMNS));
  const providers = [...new Set(props.models.map((model) => model.provider))].map((id) => catalog.providers[id]!)
    .sort((a, b) => a.name.localeCompare(b.name));
  const speakers = new Map<string, number>();
  for (const code of props.models.flatMap((model) => model.languages?.codes ?? [])) speakers.set(code, (speakers.get(code) ?? 0) + 1);
  const spoken = languageNames(catalog, speakers.keys());
  const options = [
    ...columns.map((feature) => ({ group: feature.group, id: `with-${feature.id}`, name: "with", value: feature.id, label: feature.filter!.label, title: feature.description })),
    { group: "Model", id: "open", name: "open", value: "1", label: "Open weights", title: "The model weights can be downloaded." },
    { group: "Model", id: "device", name: "device", value: "1", label: "Runs on device", title: "The maker says it runs on a phone, laptop or other local hardware." },
    { group: "Model", id: "deprecated", name: "deprecated", value: "1", label: "Include deprecated", title: "Also list models the provider is retiring." },
  ];
  const rows = props.models
    .map((model) => {
      const { price } = model;
      return { model, price, base: comparablePrice(type, price), estimated: !!price && isEstimate(type, price) };
    })
    .sort((a, b) => (a.base ?? Infinity) - (b.base ?? Infinity) || a.model.name.localeCompare(b.model.name));
  return (
    <section class="table-section" data-model-table={type}>
      <div class="section-heading">
        <h3>{props.title}</h3>
        <span data-count>{rows.length}</span>
      </div>
      {props.filters && (
        <form class="filters" aria-label="Filter models">
          <input type="search" name="q" class="filter-text" placeholder="Filter by name" aria-label="Filter by name" autocomplete="off" />
          <select name="provider" aria-label="Provider">
            <option value="">All providers</option>
            {providers.map((provider) => <option value={provider.id}>{provider.name}</option>)}
          </select>
          <select name="language" aria-label="Language">
            <option value="">All languages</option>
            {[true, false].map((common) => (
              <optgroup label={common ? "Common" : "Less common"}>
                {spoken.filter(([code]) => speakers.get(code)! >= COMMON_LANGUAGE === common).map(([code, name]) => <option value={code}>{name}</option>)}
              </optgroup>
            ))}
          </select>
          {type !== "s2s" && (
            <fieldset class="segmented">
              <legend class="sr-only">Mode</legend>
              {[["", "Any mode"], ...Object.entries(MODE_NAME)].map(([value, label]) => (
                <label><input type="radio" name="mode" value={value} checked={value === ""} /><span>{label}</span></label>
              ))}
            </fieldset>
          )}
          <details class="feature-menu">
            <summary>Features</summary>
            <div class="feature-menu-panel">
              {byGroup(options, (group) => <strong>{group}</strong>, (option) => (
                <label title={option.title}><input type="checkbox" id={option.id} name={option.name} value={option.value} />{option.label}</label>
              ))}
            </div>
          </details>
          <p class="filter-note" data-unlisted hidden />
          {options.map((option) => <label class="active-filter" for={option.id} hidden>{option.label}<span aria-hidden="true">×</span></label>)}
        </form>
      )}
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <SortableTh>Model</SortableTh>
              {props.filters && <SortableTh>Provider</SortableTh>}
              <SortableTh type="number" sort="ascending">{`$ / ${UNIT[type]}`}</SortableTh>
              {type !== "s2s" && <SortableTh>Mode</SortableTh>}
              <SortableTh type="number">Languages</SortableTh>
              <SortableTh>Released</SortableTh>
              {columns.map((feature) => <SortableTh class="feature-column" extra={visible.has(feature) ? undefined : feature.id}>{feature.filter?.label}</SortableTh>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ model, price, base, estimated }) => {
              const costs = Object.fromEntries(columns.flatMap((feature) => {
                const support = model.features[feature.id];
                return meetsFilter(feature, support) ? [[feature.id, support?.addOn ?? null]] : [];
              }));
              return (
                <tr data-modes={model.modes.join(" ")} data-status={model.status} data-provider={model.provider} data-languages={props.filters ? model.languages?.codes?.join(" ") : undefined} data-open={model.openWeights ? "1" : undefined} data-device={model.onDevice ? "1" : undefined} data-base={base} data-estimated={estimated ? "1" : undefined} data-costs={JSON.stringify(costs)} hidden={props.filters && model.status === "deprecated"}>
                  <td data-sort={model.name}>
                    <a class="primary-link" href={modelHref(model)}>{model.name}</a> <StatusBadge model={model} />
                  </td>
                  {props.filters && <td data-sort={catalog.providers[model.provider]!.name}><ProviderLink provider={catalog.providers[model.provider]!} /></td>}
                  <td class="numeric" data-price data-sort={base} title={price ? [officialPrice(price), price.note].filter(Boolean).join(". ") : undefined}>{!price ? <Missing model={model} field="price" /> : base === undefined ? <a class="mark unknown" href={price.source} target="_blank" rel="noopener noreferrer">per token</a> : formatPrice(base, estimated)}</td>
                  {type !== "s2s" && <td>{modeText(model)}</td>}
                  <td class="numeric" data-sort={model.languages?.count ?? ""}>{languageCount(model) ?? <Missing model={model} field="languageCount" />}</td>
                  <td class="date" data-sort={model.released ?? ""}>{model.released ?? <Missing model={model} field="released" />}</td>
                  {columns.map((feature) => (
                    <td data-extra={visible.has(feature) ? undefined : feature.id} hidden={!visible.has(feature)} data-sort={markRank(feature, model.features[feature.id])}><Mark feature={feature} model={model} /></td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="empty-message">No model matches these filters.</p>
    </section>
  );
}

export function CatalogPage(props: { catalog: Catalog; models: CatalogModel[]; type: ModelType }) {
  const { catalog, type } = props;
  return (
    <Layout active={type} title={`${TYPE_NAME[type]} models`} description={`Compare ${TYPE_NAME[type].toLowerCase()} models by price, languages and features.`}>
      <ModelTable catalog={catalog} models={props.models.filter((model) => model.type === type)} type={type} title={`${TYPE_NAME[type]} models`} filters />
    </Layout>
  );
}

function constant(field: FieldMapping): string {
  if (!("path" in field)) return "";
  if (field.as === "inverted") return " = false";
  return field.whenTrue === undefined || field.whenTrue === true ? "" : ` = ${JSON.stringify(field.whenTrue)}`;
}
const fieldText = (field: FieldMapping) => ("path" in field ? field.path + constant(field) : field.syntax);
const fieldName = (field: FieldMapping) => ("path" in field ? field.path.split(".").at(-1)! + constant(field) : field.syntax);

function GroupHeading(props: { columns: number; children: Child }) {
  return <tr class="group-heading"><th scope="colgroup" colspan={props.columns}><span>{props.children}</span></th></tr>;
}

export function FeaturesPage(props: { catalog: Catalog }) {
  const providers = Object.values(props.catalog.providers);
  return (
    <Layout active="features" title="Voice features" description="One name for each voice feature, and what every provider calls it.">
      <section class="detail-header">
        <h2>Features</h2>
        <p>One name for each feature, and what every provider calls it.</p>
      </section>
      {TYPES.map((type) => {
        const features = props.catalog.features.filter((feature) => feature.type === type);
        const columns = providers.filter((provider) => Object.values(provider.models).some((model) => model.type === type && Object.keys(model.features).length > 0));
        return (
          <section class="table-section feature-names">
            <div class="section-heading"><h3>{TYPE_NAME[type]}</h3><span>{features.length}</span></div>
            <div class="table-wrap">
              <table>
                <thead><tr><th scope="col">Feature</th>{columns.map((provider) => <th scope="col">{provider.name}</th>)}</tr></thead>
                <tbody>
                  {byGroup(features, (group) => <GroupHeading columns={columns.length + 1}>{group}</GroupHeading>, (feature) => (
                    <tr id={`${type}-${feature.id}`}>
                      <th scope="row">{feature.name} <code class="mono subtle">{feature.id}</code><p class="subtle">{feature.description}</p></th>
                      {columns.map((provider) => {
                        const supports = Object.values(provider.models)
                          .filter((model) => model.type === type && model.features[feature.id])
                          .map((model) => model.features[feature.id]!);
                        const names = new Map(supports.flatMap((s) => (s.supported && s.field ? [[fieldName(s.field), fieldText(s.field)]] : [])));
                        if (names.size) return <td>{[...names].map(([name, full]) => <code class="mono field-name" title={full}>{name}</code>)}</td>;
                        if (supports.some((s) => s.supported)) return <td>{supports.some((s) => s.always) ? "Always on" : "Yes"}</td>;
                        return <td>{supports.length > 0 && <span class="mark no">✕</span>}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </Layout>
  );
}

export function ProvidersPage(props: { catalog: Catalog }) {
  const providers = Object.values(props.catalog.providers);
  const count = (provider: CatalogProvider, type: ModelType) => Object.values(provider.models).filter((model) => model.type === type).length;
  return (
    <Layout active="providers" title="Voice model providers" description="Companies that offer speech to text, text to speech and speech to speech models.">
      <section class="table-section">
        <div class="section-heading"><h3>Providers</h3><span>{providers.length}</span></div>
        <div class="table-wrap">
          <table class="compact">
            <thead><tr><SortableTh sort="ascending">Provider</SortableTh>{TYPES.map((type) => <SortableTh type="number">{TYPE_NAME[type]}</SortableTh>)}<th scope="col">Documentation</th></tr></thead>
            <tbody>
              {providers.map((provider) => (
                <tr>
                  <td data-sort={provider.name}><ProviderLink provider={provider} /></td>
                  {TYPES.map((type) => <td class="numeric" data-sort={count(provider, type)}>{count(provider, type)}</td>)}
                  <td><Source url={provider.docs} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </Layout>
  );
}

export function ProviderPage(props: { catalog: Catalog; provider: CatalogProvider }) {
  const { provider } = props;
  const models = Object.values(provider.models);
  return (
    <Layout active="providers" title={`${provider.name} voice models`} description={`Prices and features of ${provider.name}'s voice models.`}>
      <section class="detail-header">
        <div class="breadcrumbs"><a href="/providers/">Providers</a><span>/</span><span>{provider.name}</span></div>
        <h2>{provider.name}</h2>
        <p><a href={provider.website} target="_blank" rel="noopener noreferrer">Website</a> · <a href={provider.docs} target="_blank" rel="noopener noreferrer">Documentation</a></p>
      </section>
      {TYPES.map((type) => {
        const ofType = models.filter((model) => model.type === type);
        return ofType.length > 0 && <ModelTable catalog={props.catalog} models={ofType} type={type} title={TYPE_NAME[type]} />;
      })}
    </Layout>
  );
}

const words = (key: string) => key.replace(/([A-Z])/g, " $1").toLowerCase();
const limitText = (limits: Record<string, number | string>) =>
  Object.entries(limits).map(([key, value]) => `${words(key)}: ${typeof value === "number" ? value.toLocaleString("en") : value}`).join(", ");

function exampleValue(feature: Feature, support: Support) {
  const [first] = support.values ?? [];
  const example = support.example ?? feature.example;
  const accepted = !support.values || [example].flat().every((item) => support.values!.includes(String(item)));
  return accepted ? example : feature.value === "list" ? [first] : first;
}

function fieldExample(feature: Feature, support?: Support): string | undefined {
  if (!support?.field) return;
  const value = exampleValue(feature, support);
  if (!("path" in support.field) || value === undefined) return fieldText(support.field);
  const { request } = mapRequest({ type: feature.type, features: { [feature.id]: support } }, { [feature.id]: value });
  const sent = support.field.path.split(".").reduce<any>((node, key) => node?.[key], request);
  return `${support.field.path} = ${JSON.stringify(sent)}`;
}

export function exampleOptions(catalog: Catalog, model: CatalogModel): RequestOptions[ModelType] {
  const blocked = new Set(model.conflicts.flatMap((conflict) => conflict.features.slice(1)));
  return Object.fromEntries(catalog.features.flatMap((feature) => {
    const support = model.features[feature.id];
    if (feature.type !== model.type || !support?.supported || support.always || blocked.has(feature.id)) return [];
    if (!support.field || (feature.id === "languages" && model.features.language?.supported)) return [];
    const value = exampleValue(feature, support);
    return value === undefined ? [] : [[feature.id, value]];
  }));
}

function FeatureRow(props: { support?: Omit<Support, "supported">; status?: Child; about?: string; field?: string; children: Child }) {
  const { support } = props;
  const details = support && [props.about, support.note, support.values && `Accepts ${support.values.join(", ")}.`, support.limits && `Limits: ${limitText(support.limits)}.`].filter(Boolean).join(" ");
  return (
    <tr>
      <th scope="row">{props.children}</th>
      <td>{props.status ?? <span class="mark yes">{support?.always ? "✓ Always on" : "✓ Yes"}{support?.evidence === "tested" && ", tested"}</span>}</td>
      <td>{props.field && <code class="mono">{props.field}</code>}</td>
      <td>{support?.addOn && `${addOnText(support.addOn)}${"perHour" in support.addOn ? " / hour" : ""}`}</td>
      <td class="details">{details}</td>
      <td>{support && <Source url={support.source} />}</td>
    </tr>
  );
}

export function ModelPage(props: { catalog: Catalog; model: CatalogModel }) {
  const { catalog, model } = props;
  const provider = catalog.providers[model.provider]!;
  const { price } = model;
  const features = catalog.features.filter((feature) => feature.type === model.type);
  const others = Object.values(model.other);
  const options = exampleOptions(catalog, model);
  const mapped = mapRequest(model, options);
  const facts: [string, Child][] = [
    ["Provider", <ProviderLink provider={provider} />],
    [`Price per ${UNIT[model.type]}`, formatPrice(comparablePrice(model.type, price), !!price && isEstimate(model.type, price))],
    ["Provider’s price", price ? <>{officialPrice(price)} <Source url={price.source} /></> : <Missing model={model} field="price" long />],
    ["Mode", modeText(model)],
    ["Languages", model.languages ? <>{model.languages.codes ? <a href="#languages">See all {languageCount(model)}</a> : `${languageCount(model)}, not listed by name`} <Source url={model.languages.source} /></> : <Missing model={model} field="languageCount" long />],
    ["Model ID", model.modelId ?? <Missing model={model} field="modelId" long />],
    ["Released", model.released ?? <Missing model={model} field="released" long />],
    ["Weights", model.weights ? <a href={model.weights} target="_blank" rel="noopener noreferrer">Open</a> : model.openWeights === undefined ? "Not researched yet" : model.openWeights ? "Open" : "Closed"],
    ...(model.openWeights || model.onDevice
      ? [["On device", model.onDevice ? <>{model.onDevice.note ?? "Yes"} <Source url={model.onDevice.source} /></> : <Missing model={model} field="onDevice" long />] satisfies [string, Child]]
      : []),
    ["Checked", <>{model.checked} <Source url={model.source} /></>],
  ];
  const notes = [
    model.shutdown && `The provider shuts this model down on ${model.shutdown}.`,
    price?.note,
    Object.keys(model.limits).length > 0 && `Limits: ${limitText(model.limits)}.`,
    ...model.conflicts.map((conflict) => conflict.note),
  ].filter((note): note is string => !!note);
  return (
    <Layout active={model.type} title={`${model.name} by ${provider.name}`} description={model.description}>
      <section class="detail-header">
        <div class="breadcrumbs"><a href={typeHref[model.type]}>{TYPE_NAME[model.type]}</a><span>/</span><a href={providerHref(provider.id)}>{provider.name}</a></div>
        <h2>{model.name} <StatusBadge model={model} /></h2>
        <p>{model.description}</p>
        {model.modelId && <div class="code-line"><code>{model.modelId}</code><CopyButton value={model.modelId} /></div>}
      </section>
      <dl class="fact-grid">{facts.map(([label, value]) => <div><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {notes.length > 0 && <ul class="notes">{notes.map((note) => <li>{note}</li>)}</ul>}
      <section class="table-section">
        <div class="section-heading"><h3>Features</h3><span>{Object.values(model.features).filter((s) => s.supported).length + others.length}</span></div>
        <div class="table-wrap">
          <table class="compact feature-list">
            <thead><tr><th scope="col">Feature</th><th scope="col">Support</th><th scope="col">In the request</th><th scope="col">Extra cost</th><th scope="col">Details</th><th scope="col">Source</th></tr></thead>
            <tbody>
              {byGroup(features, (group) => <GroupHeading columns={6}>{group}</GroupHeading>, (feature) => {
                const support = model.features[feature.id];
                return (
                  <FeatureRow support={support} field={fieldExample(feature, support)} status={!support ? <Missing model={model} field={feature.id} long /> : !support.supported ? <span class="mark no">✕ No</span> : undefined}>
                    <a class="primary-link" href={`/features/#${feature.type}-${feature.id}`}>{feature.name}</a> <code class="mono subtle">{feature.id}</code>
                    <p class="subtle">{feature.description}</p>
                  </FeatureRow>
                );
              })}
              {others.length > 0 && <GroupHeading columns={6}>Only at {provider.name}</GroupHeading>}
              {others.map((other) => <FeatureRow support={other} field={other.field && fieldText(other.field)} about={other.description}>{other.name}</FeatureRow>)}
            </tbody>
          </table>
        </div>
      </section>
      {Object.keys(options).length > 0 && (
        <section class="request-example">
          <div><h3>Our names</h3><pre>{JSON.stringify(options, null, 2)}</pre></div>
          <div>
            <h3>{provider.name}’s request fields</h3>
            <pre>{JSON.stringify(mapped.request, null, 2)}</pre>
            {mapped.inText.length > 0 && <p>Written another way: <code class="mono">{mapped.inText.join(" ")}</code></p>}
          </div>
        </section>
      )}
      {model.languages?.codes && (
        <section id="languages" class="language-list">
          <h3>Languages</h3>
          <ul>{languageNames(catalog, model.languages.codes).map(([code, name]) => <li><a href={`${typeHref[model.type]}?language=${code}`}>{name}</a> <code class="mono">{code}</code></li>)}</ul>
        </section>
      )}
    </Layout>
  );
}

export function searchEntries(catalog: Catalog) {
  const providers = Object.values(catalog.providers);
  return [
    ...providers.flatMap((provider) => Object.values(provider.models).map((model) => ({
      title: model.name, subtitle: [provider.name, model.modelId].filter(Boolean).join(" · "), kind: TYPE_NAME[model.type], href: modelHref(model),
    }))),
    ...providers.map((provider) => ({ title: provider.name, subtitle: provider.id, kind: "Provider", href: providerHref(provider.id) })),
    ...catalog.features.map((feature) => ({
      title: feature.name, subtitle: `${feature.id} · ${feature.description}`, kind: "Feature", href: `/features/#${feature.type}-${feature.id}`,
    })),
  ];
}
