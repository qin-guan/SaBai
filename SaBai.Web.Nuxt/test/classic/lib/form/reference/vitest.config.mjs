import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Resolve React and react-hook-form from SaBai.Web: this package has neither.
const here = path.dirname(fileURLToPath(import.meta.url));
const sabaiWeb = path.resolve(here, "../../../../../../SaBai.Web");
const requireFromWeb = createRequire(path.join(sabaiWeb, "package.json"));
const fromWeb = (id) => path.dirname(requireFromWeb.resolve(`${id}/package.json`));

export default defineConfig({
  cacheDir: path.join(sabaiWeb, "node_modules/.vite-form-reference"),
  root: path.resolve(here, ".."),
  resolve: {
    alias: [
      { find: /^react$/, replacement: fromWeb("react") },
      { find: /^react-dom\/client$/, replacement: path.join(fromWeb("react-dom"), "client.js") },
      { find: /^react-dom$/, replacement: fromWeb("react-dom") },
      { find: /^react-hook-form$/, replacement: fromWeb("react-hook-form") },
      {
        find: /^@hookform\/resolvers\/zod$/,
        replacement: path.join(fromWeb("@hookform/resolvers"), "zod/dist/zod.mjs"),
      },
      {
        find: /^@hookform\/resolvers$/,
        replacement: path.join(fromWeb("@hookform/resolvers"), "dist/resolvers.mjs"),
      },
      { find: /^zod$/, replacement: fromWeb("zod") },
    ],
    dedupe: ["react", "react-dom", "react-hook-form"],
  },
  test: {
    environment: "jsdom",
    include: ["reference/record.spec.mjs"],
    env: { RHF_TRACES_FILE: path.resolve(here, "../rhf-traces.json") },
  },
});
