/**
 * Minimal ESM resolve hook so scratch scripts can import the app's TypeScript
 * source directly under `node --experimental-strip-types`.
 *
 *   node --experimental-strip-types --import ./scratch/ts-resolve.mjs scratch/<script>.mjs
 *
 * Next.js resolves extensionless relative imports ("./state") and the "@/..."
 * path alias via tsconfig; raw Node ESM does neither. This maps both onto real
 * files so the agent graph can be driven from a plain script. Resolution only —
 * type stripping is still Node's own.
 */
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WEB_SRC = path.resolve(import.meta.dirname, '..', 'apps', 'web', 'src');
const CANDIDATES = ['.ts', '.tsx', '/index.ts', '/index.tsx'];

const firstExisting = (base) => {
  for (const ext of CANDIDATES) {
    const candidate = base + ext;
    if (existsSync(candidate)) return candidate;
  }
  return null;
};

const SHARED_GEO = path.resolve(
  import.meta.dirname, '..', 'packages', 'shared', 'src', 'geo', 'index.ts',
);

registerHooks({
  resolve(specifier, context, nextResolve) {
    // "@repo/shared" → the geo barrel only. The package's top-level barrel also
    // re-exports auth-context.tsx, and Node's type stripping cannot parse JSX —
    // but the agent only ever pulls geo helpers (geocodeAddress, isLowPrecision,
    // isGeocodingConfigured, LocationSource) from it, so this is sufficient.
    if (specifier === '@repo/shared') {
      return nextResolve(pathToFileURL(SHARED_GEO).href, context);
    }

    // "@/lib/embeddings" → apps/web/src/lib/embeddings.ts
    if (specifier.startsWith('@/')) {
      const resolved = firstExisting(path.join(WEB_SRC, specifier.slice(2)));
      if (resolved) return nextResolve(pathToFileURL(resolved).href, context);
    }

    // "./state" → ./state.ts  (only when no extension is already present)
    if (specifier.startsWith('.') && !path.extname(specifier)) {
      const parent = context.parentURL?.startsWith('file:')
        ? path.dirname(fileURLToPath(context.parentURL))
        : process.cwd();
      const resolved = firstExisting(path.resolve(parent, specifier));
      if (resolved) return nextResolve(pathToFileURL(resolved).href, context);
    }

    return nextResolve(specifier, context);
  },
});
