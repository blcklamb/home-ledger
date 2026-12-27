import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';

await build({
  entryPoints: ['server/main.ts'],
  outfile: 'dist/server/Code.js',
  bundle: true,
  format: 'iife',
  globalName: 'Ledger',
  target: 'es2020',
  charset: 'utf8',
  // Apps Script는 최상위에 선언된 함수만 실행할 수 있다.
  footer: { js: 'function doPost(event) { return Ledger.doPost(event); }\nfunction setup() { Ledger.setup(); }' },
});
await copyFile('server/appsscript.json', 'dist/server/appsscript.json');
