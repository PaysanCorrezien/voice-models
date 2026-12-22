import { cp, rm } from "node:fs/promises";
import path from "node:path";
import { $ } from "bun";
import { generate, SRC } from "./generate.ts";

const root = path.join(import.meta.dir, "..");
const dist = path.join(root, "dist");

await generate();
await rm(dist, { recursive: true, force: true });
await $`bunx tsc -p tsconfig.build.json`.cwd(root);
await Promise.all(["snapshot.js", "snapshot.d.ts"].map((file) => cp(path.join(SRC, file), path.join(dist, file))));
