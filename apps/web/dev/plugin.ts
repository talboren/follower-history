import { fileURLToPath } from "node:url";
import { type Connect, type Plugin, runnerImport } from "vite";

/** Answers `/api/*` with sample data, in `vite dev` and `vite preview`. */
export function sampleApi(): Plugin {
  // Loaded through Vite, because Node cannot import the workspace's TypeScript itself.
  const path = fileURLToPath(new URL("./sample-api.ts", import.meta.url));
  let api: Promise<typeof import("./sample-api")> | undefined;
  const handle: Connect.NextHandleFunction = async (req, res, next) => {
    if (!req.url?.startsWith("/api/")) return next();
    try {
      api ??= runnerImport<typeof import("./sample-api")>(path).then(({ module }) => module);
      const body = await (await api).respond(new URL(req.url, "http://localhost"));
      if (!body) return next();
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    } catch (error) {
      next(error);
    }
  };
  return {
    name: "sample-api",
    configureServer: (server) => void server.middlewares.use(handle),
    configurePreviewServer: (server) => void server.middlewares.use(handle),
  };
}
