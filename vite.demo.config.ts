import { copyFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { defineConfig, mergeConfig, type Plugin } from 'vite';
import local from './vite.config';

/** Folder of the site on GitHub Pages. It is the name of the repository. */
const BASE = '/Bulut-Solar-Vision/';
const SITE = `https://hamza-alaatar.github.io${BASE}`;
const TITLE = 'Bulut Solar Vision: Interactive Simulation Demo';
const DESCRIPTION = 'A 3D solar farm that turns towards simulated light, in the browser. No hardware is connected and all values are simulated.';

/**
 * GitHub Pages sends no headers of our own, so the policy stands in the page. The
 * local server also allows ws: for the ESP32. The demo does not: the browser
 * itself then refuses every connection to another address.
 */
const POLICY = "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'";

const meta = (attributes: Record<string, string>) => ({ tag: 'meta', attrs: attributes, injectTo: 'head' as const });

function publicPage(): Plugin {
  let outDir = '';
  return {
    name: 'bulut-public-demo',
    apply: 'build',
    configResolved: (config) => {
      outDir = join(config.root, config.build.outDir);
    },
    transformIndexHtml: (html) => ({
      html: html.replace(/<title>.*<\/title>/, `<title>${TITLE}</title>`),
      tags: [
        // Before everything that it applies to.
        { ...meta({ 'http-equiv': 'Content-Security-Policy', content: POLICY }), injectTo: 'head-prepend' as const },
        meta({ name: 'description', content: DESCRIPTION }),
        meta({ property: 'og:type', content: 'website' }),
        meta({ property: 'og:url', content: SITE }),
        meta({ property: 'og:title', content: TITLE }),
        meta({ property: 'og:description', content: DESCRIPTION }),
        meta({ property: 'og:image', content: `${SITE}cover.jpg` }),
        meta({ name: 'twitter:card', content: 'summary_large_image' }),
      ],
    }),
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'cover.jpg', source: await readFile(join(import.meta.dirname, 'docs/images/cover.jpg')) });
    },
    // A mistyped address below the site opens the demo as well, not the error page of GitHub.
    writeBundle: () => copyFile(join(outDir, 'index.html'), join(outDir, '404.html')),
  };
}

/** The public demo. The local application is built by vite.config.ts and does not use this file. */
export default mergeConfig(
  local,
  defineConfig({
    base: BASE,
    define: { 'import.meta.env.VITE_PUBLIC_DEMO': JSON.stringify('true') },
    plugins: [publicPage()],
    build: { outDir: '../dist-demo' },
    preview: { host: '127.0.0.1', port: 4190, strictPort: true },
  }),
);
