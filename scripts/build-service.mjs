/* Bundles our own code for the TV service. Libraries stay in node_modules. */
import { build } from 'esbuild';

await build({
  entryPoints: { service: 'service/index.ts', migrate: 'service/migrate.ts' },
  outdir: 'dist', bundle: true, platform: 'node', format: 'esm', target: 'node22', packages: 'external', sourcemap: true, logLevel: 'info',
  alias: { '@': './src' },
});
