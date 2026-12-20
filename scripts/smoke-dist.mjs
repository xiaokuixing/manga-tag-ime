import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist/manga-tag-ime.user.js');
const code = await readFile(dist, 'utf8');

const dom = new JSDOM(
  `<!doctype html><html><body><form id="searchbox"><input id="f_search" name="f_search" type="text"></form></body></html>`,
  { url: 'https://e-hentai.org/', runScripts: 'dangerously', pretendToBeVisual: true },
);
const { window } = dom;
const menus = [];
const stored = new Map();

window.GM_getValue = (key, fallback) => (stored.has(key) ? stored.get(key) : fallback);
window.GM_setValue = (key, value) => stored.set(key, value);
window.GM_registerMenuCommand = (label) => {
  menus.push(label);
};
window.GM_xmlhttpRequest = () => {
  throw new Error('network is not expected during smoke test');
};

window.eval(code);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await sleep(250);

const host = window.document.getElementById('mti-tag-ime-root');
if (!host || !host.shadowRoot) throw new Error('Userscript did not mount its Shadow DOM host');
if (!menus.includes('更新标签库')) throw new Error('Menu commands were not registered');

const input = window.document.getElementById('f_search');
input.focus();
input.value = '巨乳';
input.setSelectionRange(2, 2);
input.dispatchEvent(new window.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: '巨乳' }));
await sleep(20);

const panel = host.shadowRoot.querySelector('.mti-panel');
if (!panel || panel.hidden) throw new Error('Candidate panel did not open for 巨乳');
const rows = [...panel.querySelectorAll('.mti-row')];
if (!rows.length) throw new Error('No candidates rendered');
const firstText = rows[0].textContent ?? '';
if (!firstText.includes('big breasts') || !firstText.includes('f:"big breasts$"')) {
  throw new Error(`Unexpected first candidate: ${firstText}`);
}

input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
if (input.value !== 'f:"big breasts$" ') throw new Error(`Unexpected inserted value: ${JSON.stringify(input.value)}`);
if (!panel.hidden) throw new Error('Panel should close after insertion');

console.log('Smoke OK: embedded snapshot loaded, candidate shown, E-Hentai tag inserted.');
console.log(`Menu commands: ${menus.length}; first candidate: ${firstText.replace(/\s+/g, ' ').trim()}`);
