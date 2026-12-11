const path = require('path');
const esbuild = require('esbuild');

module.exports = {
  process(sourceText, sourcePath) {
    const ext = path.extname(sourcePath).toLowerCase();
    const loader =
      ext === '.tsx' ? 'tsx' :
      ext === '.ts' ? 'ts' :
      ext === '.jsx' ? 'jsx' :
      'js';

    const result = esbuild.transformSync(sourceText, {
      loader,
      format: 'cjs',
      target: 'node20',
      sourcemap: 'inline',
      sourcefile: sourcePath,
      define: {
        'import.meta.env': '{}',
      },
    });

    return {
      code: result.code,
      map: result.map || undefined,
    };
  },
};
