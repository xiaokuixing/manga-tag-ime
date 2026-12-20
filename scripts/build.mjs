import { build } from 'esbuild';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const snapshotPath = path.join(root, 'src/generated/snapshot.ts');

if (!existsSync(snapshotPath)) {
  console.error('Missing src/generated/snapshot.ts. Run "npm run sync-tags" first.');
  process.exit(1);
}

const banner = `// ==UserScript==
// @name         漫画标签中文输入助手
// @namespace    https://github.com/xiaokuixing/manga-tag-ime
// @version      ${pkg.version}
// @description  在任意漫画站搜索框输入中文，自动提示并替换为 E-Hentai 标签（E站原生格式，其他站通用英文/中文规范名）。标签数据来自 EhTagTranslation/Database。
// @author       xiaokuixing
// @license      MIT (code) / CC BY-NC-SA 3.0 (tag database)
// @homepageURL  https://github.com/xiaokuixing/manga-tag-ime
// @supportURL   https://github.com/xiaokuixing/manga-tag-ime/issues
// @updateURL    https://cdn.jsdelivr.net/gh/xiaokuixing/manga-tag-ime@main/dist/manga-tag-ime.user.js
// @downloadURL  https://cdn.jsdelivr.net/gh/xiaokuixing/manga-tag-ime@main/dist/manga-tag-ime.user.js
// @match        *://*/*
// @noframes
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @connect      raw.githubusercontent.com
// @connect      cdn.jsdelivr.net
// ==/UserScript==

// Tag data: EhTagTranslation/Database (release branch) · CC BY-NC-SA 3.0
// Source and license details are available in the script menu: 关于与数据来源`;

const result = await build({
  absWorkingDir: root,
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome80', 'firefox78', 'safari14'],
  charset: 'utf8',
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
});

const outDir = path.join(root, 'dist');
await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, 'manga-tag-ime.user.js');
const code = `${banner}\n\n${result.outputFiles[0].text}`;
await writeFile(outFile, code, 'utf8');
const { size } = await stat(outFile);
console.log(`Built ${path.relative(root, outFile)} (${(size / 1024).toFixed(0)} KB)`);
