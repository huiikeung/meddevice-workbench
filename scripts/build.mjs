import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
const options = {
  bundle: true,
  minify: true,
  platform: 'browser',
  target: 'chrome120',
  legalComments: 'eof',
  loader: { '.css': 'text' },
}
await build({
  ...options,
  entryPoints: ['client/app.jsx'],
  outfile: 'dist/app.js',
  format: 'iife',
  define: { 'process.env.NODE_ENV': '"production"' },
})
await build({
  ...options,
  entryPoints: ['client/panel.jsx'],
  outfile: 'dist/client.js',
  format: 'cjs',
  external: ['react', 'react-dom'],
  banner: {
    js: 'window.__ModuleLoader__.load({id:"dsh-meddevice-workbench",factory:(require)=>{const module={exports:{}};const exports=module.exports;',
  },
  footer: { js: 'return module.exports}})' },
})
const theme = await readFile('client/theme.css', 'utf8')
await writeFile(
  'dist/index.html',
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>器械工作台</title><style>' +
    theme +
    '</style><body><div id="root"></div><script src="/app.js"></script></body></html>',
)
