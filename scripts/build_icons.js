/**
 * Renders the PNG app icons and favicon from docs/assets/icon.svg (the single source of truth).
 * Dev-time only (uses the Playwright devDependency); the generated PNGs are committed so the
 * site itself stays zero-build.   Usage: npm run build:icons
 */

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '..', 'docs', 'assets');
const svgUrl = pathToFileURL(path.join(assetsDir, 'icon.svg')).href;

const outputs = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
  ['favicon-32.png', 32]
];

let browser;
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true });
} catch {
  browser = await chromium.launch({ headless: true });
}

for (const [name, size] of outputs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.goto(svgUrl);
  await page.screenshot({ path: path.join(assetsDir, name) });
  await page.close();
  console.log(`Wrote docs/assets/${name} (${size}x${size})`);
}

await browser.close();
