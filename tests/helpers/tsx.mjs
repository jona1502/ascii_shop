// Lets `node --test` load the mail templates: compiles .tsx with the
// TypeScript of the project and resolves the "@/" alias. Import this file
// first, then load the template with `await import(...)`. Server modules of
// lib load the same way.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const file = new URL(`../../${specifier.slice(2)}.ts`, import.meta.url);
      // The mail templates are the .tsx files imported this way.
      return nextResolve(
        existsSync(file) ? file.href : `${file.href}x`,
        context,
      );
    }
    // Next resolves this without the extension, Node does not.
    if (["next/cache", "next/headers", "next/server"].includes(specifier))
      return nextResolve(`${specifier}.js`, context);
    // As above for the "./name" imports of lib.
    const file =
      /^\.\.?\/[\w/-]+$/.test(specifier) &&
      context.parentURL?.includes("/lib/") &&
      !context.parentURL.includes("/node_modules/");
    return nextResolve(file ? `${specifier}.ts` : specifier, context);
  },
  load(url, context, nextLoad) {
    // The services use parameter properties, which Node cannot strip.
    if (!/(\.tsx|-service\.ts)$/.test(url)) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(
      readFileSync(fileURLToPath(url), "utf8"),
      {
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
        },
      },
    );
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
