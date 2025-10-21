// Polyfills for Deno runtime differences (e.g., Deno 2 removed window/document globals).
// Ensure Web-targeted bundles (meshoptimizer, metis) still see the expected globals.
const globalScope = globalThis as typeof globalThis & { window?: typeof globalThis; document?: Document };

if (typeof globalScope.window === 'undefined') {
  globalScope.window = globalScope;
}

// Some of the WASM loader glue checks for a minimal document API.
if (typeof globalScope.document === 'undefined') {
  globalScope.document = {
    createElement: () => ({
      getContext: () => undefined,
    }),
  } as unknown as Document;
}
