// @ts-check
import { defineConfig } from 'astro/config';

// https://docs.astro.build/en/reference/configuration-reference/
export default defineConfig({
  site: 'https://alexdruso.github.io',
  // Static files served as-is from the site root. Named `static/` (not Astro's
  // default `public/`) so the CV keeps its long-standing URL,
  // /public/Alessandro_Sanvito_CV.pdf, without a public/public/ folder.
  publicDir: './static',
  // Every page is a directory (/self-attention/ -> self-attention/index.html),
  // matching the URLs the Jekyll site used.
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // Put our CSS in each page instead of a separate file. With a linked file,
    // one failed request on a flaky mobile connection leaves the page unstyled
    // (full-width portrait, solid black SVGs). Costs a few KB gzipped per page.
    inlineStylesheets: 'always',
  },
  // Keep authored whitespace: compression drops the space in text like
  // "Full list on <a>GitHub</a>" and between inline-block footer icons.
  compressHTML: false,
  vite: {
    // Emit imported assets (e.g. the study-note runtime, imported with ?url) as
    // fingerprinted files that browsers cache, never as inline data: URIs.
    build: { assetsInlineLimit: 0 },
    css: {
      preprocessorOptions: {
        // style.scss still uses Sass @import; keep the build output quiet.
        scss: { silenceDeprecations: ['import', 'global-builtin', 'color-functions'] },
      },
    },
  },
});
