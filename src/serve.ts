import { watch } from "node:fs";
import path from "node:path";
import { build, DIST_DIR } from "./build.ts";
import { DATA_DIR } from "./load.ts";

await build();
watch(DATA_DIR, { recursive: true }, () => {
  build().catch((error: Error) => console.error(error.message));
});

const server = Bun.serve({
  port: Number(process.env.PORT ?? 4400),
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const file = Bun.file(path.join(DIST_DIR, pathname.endsWith("/") ? `${pathname}index.html` : pathname));
    return (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 });
  },
});
console.log(`http://localhost:${server.port}`);
