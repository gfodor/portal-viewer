(function() {
  const copyStaticFiles = require('esbuild-copy-static-files');

  const config = {
    entryPoints: ['./src/index.web.ts', './static/error-overlay.js'],
    outdir: './build',
    entryNames: '[name]',
    bundle: true,
    define: {},
    loader: { '.wgsl': 'text' },
    platform: 'browser',
    format: 'esm',
    splitting: false,
    keepNames: true,
    treeShaking: false,
    minify: false,
    sourcemap: 'linked',
    plugins: [
      copyStaticFiles({
        src: './static',
        dest: './build',
        dereference: true,
        errorOnExist: false,
        recursive: true,
      }),
      replaceNodeBuiltIns(),
    ],
  };

  function defineProductionFlag(flag) {
    config.define.IS_PRODUCTION = String(flag);
  }

  function replaceNodeBuiltIns() {
    const dummy = './src/lib/dummy.js';
    const replace = {
      path: require.resolve(dummy),
      fs: require.resolve(dummy),
    };
    const filter = RegExp('^(' + Object.keys(replace).join('|') + ')$');
    return {
      name: 'replaceNodeBuiltIns',
      setup(build) {
        build.onResolve({ filter }, (arg) => ({ path: replace[arg.path] }));
      },
    };
  }

  module.exports = { config, defineProductionFlag };
})();
