/* global URL */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

export async function buildEmptySpace(output, options) {
  const migrations = new URL("../src/data/migrations/", import.meta.url);
  const schemas = Object.fromEntries(
    readdirSync(migrations)
      .filter((name) => /^00\d\d_.*\.sql$/.test(name))
      .map((name) => ["../data/migrations/" + name, readFileSync(new URL(name, migrations), "utf8")]),
  );
  const wasm = readFileSync(new URL("./node_modules/sql.js/dist/sql-wasm.wasm", import.meta.url));
  return build({
    ...options,
    stdin: {
      contents: 'export { prepareEmpty, derivedId } from "../src/preview/migrationSession";',
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
      sourcefile: "empty-space-entry.mjs",
    },
    platform: "node",
    format: "cjs",
    outfile: fileURLToPath(output),
    plugins: [
      {
        name: "desktop-sqlite-resources",
        setup(builder) {
          builder.onResolve({ filter: /\.sql\?raw$/ }, ({ path, resolveDir }) => ({
            path: resolve(resolveDir, path.slice(0, -4)),
            namespace: "sqlite-source",
          }));
          builder.onLoad({ filter: /.*/, namespace: "sqlite-source" }, ({ path }) => ({
            contents: readFileSync(path, "utf8"),
            loader: "text",
          }));
          builder.onResolve({ filter: /^virtual:sql-wasm-base64$/ }, ({ path }) => ({
            path,
            namespace: "sqlite-wasm",
          }));
          builder.onLoad({ filter: /.*/, namespace: "sqlite-wasm" }, () => ({
            contents: wasm.toString("base64"),
            loader: "text",
          }));
          builder.onLoad({ filter: /\/migrationEngine\.ts$/ }, ({ path }) => {
            const source = readFileSync(path, "utf8");
            const glob = /import\.meta\.glob\("\.\.\/data\/migrations\/00\*\.sql", \{[^}]*\}\)/;
            if (!glob.test(source)) throw new Error("Desktop migration resource glob has changed");
            return {
              contents: source.replace(glob, () => JSON.stringify(schemas)),
              loader: "ts",
              resolveDir: resolve(path, ".."),
            };
          });
        },
      },
    ],
  });
}
