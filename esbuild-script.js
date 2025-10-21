const esbuild = require('esbuild');
const { config, defineProductionFlag } = require('./esbuild.config.js');

async function buildProd() {
  console.log('Executing prod build');
  defineProductionFlag(true);

  config.minify = false;
  config.sourcemap = true;
  config.target = ['es2022'];
  await esbuild.build(config);
  console.log(`Build finished successfully. The files are in '${config.outdir}' directory.`);
}

async function startDev() {
  console.log('Starting dev compile process');
  defineProductionFlag(false);

  console.log(`Using entry points:`, config.entryPoints);
  config.logOverride = {
    'empty-import-meta': 'silent',
  };
  const ctx = await esbuild.context(config);
  await ctx.watch();
  console.log(`Done. Watching for code changes...`);
}

const isDev = process.argv.some((e) => e === '--dev');
if (isDev) {
  startDev();
} else {
  buildProd();
}
