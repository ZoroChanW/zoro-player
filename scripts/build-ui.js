#!/usr/bin/env node
// Builds the silent-update bundle: the whole front end (markup + css + js) as ONE json document.
//   node scripts/build-ui.js <out-dir> <stable|beta> <build-number>
// writes <out-dir>/ui.bundle and <out-dir>/ui.json (the CI signs ui.bundle afterwards).
// The loader at the end of src/index.html applies the bundle in place of the bundled page.
const fs = require('fs'), path = require('path');
const [, , outDir, channel, build] = process.argv;
if (!outDir || !channel || !/^\d+$/.test(build || '')) { console.error('usage: build-ui.js <out-dir> <stable|beta> <build-number>'); process.exit(2); }
const src = process.env.ZP_SRC || path.join(__dirname, '..', 'src');
const api = +(/pub const UI_API: u32 = (\d+);/.exec(fs.readFileSync(path.join(__dirname, '..', 'src-tauri', 'src', 'uiupdate.rs'), 'utf8')) || [])[1];
if (!api) { console.error('UI_API not found in uiupdate.rs'); process.exit(2); }
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const die = m => { console.error('build-ui: ' + m); process.exit(1); };

const html = read('index.html');
const files = (/var FILES=\[([^\]]+)\]/.exec(html) || die('FILES list not found in the loader'))[1].split(',').map(x => x.trim().replace(/^'|'$/g, ''));
const css = [...html.matchAll(/<link rel="stylesheet" href="([\w.-]+\.css)">/g)].map(m => m[1]);
if (!css.length || !files.length) die('no css / js found');
const bm = /<body([^>]*)>([\s\S]*)<\/body>/.exec(html) || die('no <body>');
const bodyAttrs = {}; for (const m of bm[1].matchAll(/([\w-]+)="([^"]*)"/g)) bodyAttrs[m[1]] = m[2];
const body = bm[2].replace(/<!--zp-loader-->[\s\S]*?<!--\/zp-loader-->\s*/, '');
if (/<script/i.test(body)) die('index.html has a <script> outside the loader: move it into a .js file listed in FILES');

const o = { zp: 1, pv: read('preview.js'), build: +build, api, channel, bodyAttrs, body, css: css.map(f => ({ n: f, t: read(f) })), js: files.map(f => ({ n: f, t: read(f) })) };
const doc = JSON.stringify(o);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'ui.bundle'), doc);
fs.writeFileSync(path.join(outDir, 'ui.json'), JSON.stringify({ build: +build, api, channel, size: Buffer.byteLength(doc) }));
console.log(`ui.bundle: ${Buffer.byteLength(doc)} bytes, build ${build}, api ${api}, channel ${channel}, ${files.length} scripts, ${css.length} stylesheets`);
