import { allModels, loadCatalog } from "./load.ts";

const catalog = await loadCatalog().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
const models = allModels(catalog);
const claims = models.reduce((sum, model) => sum + Object.keys(model.features).length, 0);
console.log(
  `${Object.keys(catalog.providers).length} providers, ${models.length} models, ${claims} sourced feature claims`,
);
