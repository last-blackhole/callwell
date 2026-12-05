import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

// One Worker serves everything: the API answers /api/*, and every other path
// gets the Vite build as static assets.
export default defineConfig(() => ({
  worker: {
    name: "callwell",
    compatibilityDate: "2026-11-27",
    entrypoint,
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      // Local development reads the value from .dev.vars (see .dev.vars.example).
      OPENAI_API_KEY: bindings.secret(),
    },
  },
}));
