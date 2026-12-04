#!/usr/bin/env node
/**
 * Syncs ALL documentation content from docs/ into Starlight's
 * src/content/docs/ tree.
 *
 * ARCHITECTURAL RULE: src/content/docs/ is 100% GENERATED.
 * ─────────────────────────────────────────────────────────
 * Every page — whether "hand-written" or transformed from repo docs —
 * originates in docs/.  Nothing is ever authored directly in
 * src/content/docs/.  The entire directory is .gitignored.
 *
 * This eliminates the confusion where Claude Code (or humans) write
 * content into docs-site/src/content/docs/ instead of docs/, only to
 * have it ignored by .gitignore or overwritten by this script.
 *
 * Content categories:
 *   1. SITE pages  (docs/site/*.mdx) — copied verbatim (already have frontmatter)
 *   2. SYNCED docs (docs/**\/*.md)   — H1 extracted as title, frontmatter added,
 *                                      image paths & links rewritten
 *   3. ROOT files  (CHANGELOG.md, etc.) — same transform as synced docs
 *
 * Run automatically via `npm run build` / `npm run dev`.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, rmSync } from 'fs';
import { dirname, join, posix } from 'path';
import { fileURLToPath } from 'url';

// This script's directory (docs-site/). import.meta.dirname needs Node 20.11+,
// while Astro 5 still supports Node 18.20.8, so derive it from the module URL.
const HERE = dirname(fileURLToPath(import.meta.url));

const REPO = join(HERE, '..');
const DOCS = join(REPO, 'docs');
const OUT  = join(HERE, 'src', 'content', 'docs');
const BASE = '/mp-dsp';  // Astro base path

// Starlight builds each page's "Edit page" link from editLink.baseUrl plus the
// GENERATED path (src/content/docs/...), which does not exist in the repo. So
// every page gets an editUrl pointing at the file it was made from.
const EDIT = 'https://github.com/stillwater-sc/mp-dsp/edit/main';

// ── Site pages (MDX with Starlight components) ────────────────────
// These are copied verbatim — they already contain frontmatter.
const SITE_FILES = {
  'site/index.mdx': 'index.mdx',
};

// ── Synced docs (source path relative to docs/ → dest relative to content/docs/) ──
const FILE_MAP = {
  // ── Getting Started ──────────────────────────────────────
  'getting-started/installation.md':          'getting-started/installation.md',
  'getting-started/quick-start.md':           'getting-started/quick-start.md',

  // ── Fundamentals ─────────────────────────────────────────
  'fundamentals/quantization.md':             'fundamentals/quantization.md',
  'fundamentals/sampling.md':                 'fundamentals/sampling.md',
  'fundamentals/signals.md':                  'fundamentals/signals.md',

  // ── Signal Conditioning ──────────────────────────────────
  'conditioning/agc.md':                      'conditioning/agc.md',
  'conditioning/compressor.md':               'conditioning/compressor.md',
  'conditioning/envelope.md':                 'conditioning/envelope.md',

  // ── Window Functions ─────────────────────────────────────
  'windows/comparison.md':                    'windows/comparison.md',
  'windows/overview.md':                      'windows/overview.md',

  // ── Spectral Analysis ────────────────────────────────────
  'spectral/bluestein.md':                    'spectral/bluestein.md',
  'spectral/dft-fft.md':                      'spectral/dft-fft.md',
  'spectral/psd.md':                          'spectral/psd.md',
  'spectral/spectrogram.md':                  'spectral/spectrogram.md',
  'spectral/z-transform.md':                  'spectral/z-transform.md',

  // ── Image Processing ─────────────────────────────────────
  'image/convolution.md':                     'image/convolution.md',
  'image/edge-detection.md':                  'image/edge-detection.md',
  'image/morphology.md':                      'image/morphology.md',
  'image/overview.md':                        'image/overview.md',

  // ── Filter Design ────────────────────────────────────────
  'filter/bilinear-transform.md':             'filter/bilinear-transform.md',
  'filter/biquad.md':                         'filter/biquad.md',
  'filter/filtfilt.md':                       'filter/filtfilt.md',
  'filter/fir/design.md':                     'filter/fir/design.md',
  'filter/fir/fast-convolution.md':           'filter/fir/fast-convolution.md',
  'filter/fir/polyphase.md':                  'filter/fir/polyphase.md',
  'filter/fir/remez.md':                      'filter/fir/remez.md',
  'filter/iir/bessel.md':                     'filter/iir/bessel.md',
  'filter/iir/butterworth.md':                'filter/iir/butterworth.md',
  'filter/iir/chebyshev.md':                  'filter/iir/chebyshev.md',
  'filter/iir/elliptic.md':                   'filter/iir/elliptic.md',
  'filter/overview.md':                       'filter/overview.md',

  // ── Multirate Signal Processing ──────────────────────────
  'multirate/audio-resampler.md':             'multirate/audio-resampler.md',
  'multirate/channelizer.md':                 'multirate/channelizer.md',
  'multirate/fractional-delay.md':            'multirate/fractional-delay.md',
  'multirate/overview.md':                    'multirate/overview.md',
  'multirate/patterns.md':                    'multirate/patterns.md',
  'multirate/software-radio.md':              'multirate/software-radio.md',

  // ── SDR Receiver Front-End ───────────────────────────────
  'acquisition/cic.md':                       'acquisition/cic.md',
  'acquisition/ddc.md':                       'acquisition/ddc.md',
  'acquisition/decimation-chain.md':          'acquisition/decimation-chain.md',
  'acquisition/demo.md':                      'acquisition/demo.md',
  'acquisition/halfband.md':                  'acquisition/halfband.md',
  'acquisition/nco.md':                       'acquisition/nco.md',
  'acquisition/overview.md':                  'acquisition/overview.md',
  'acquisition/polyphase-decimator.md':       'acquisition/polyphase-decimator.md',

  // ── SDR Modulation & Demodulation ────────────────────────
  'sdr/channelizer.md':                       'sdr/channelizer.md',
  'sdr/constellation.md':                     'sdr/constellation.md',
  'sdr/ofdm.md':                              'sdr/ofdm.md',
  'sdr/overview.md':                          'sdr/overview.md',
  'sdr/precision.md':                         'sdr/precision.md',
  'sdr/synchronization.md':                   'sdr/synchronization.md',

  // ── Instrument Data Acquisition ──────────────────────────
  'instrument/scope-demo.md':                 'instrument/scope-demo.md',
  'instrument/spectrum-analyzer-demo.md':     'instrument/spectrum-analyzer-demo.md',
  'instrument/spectrum-analyzer-overview.md': 'instrument/spectrum-analyzer-overview.md',

  // ── Analysis ─────────────────────────────────────────────
  'analysis/acquisition-precision.md':        'analysis/acquisition-precision.md',
  'analysis/overview.md':                     'analysis/overview.md',

  // ── Pipeline Probes ──────────────────────────────────────
  'probe/overview.md':                        'probe/overview.md',
  'probe/views.md':                           'probe/views.md',

  // ── Transfer Function Monitor ────────────────────────────
  'transfer-function/overview.md':            'transfer-function/overview.md',

  // ── State Estimation ─────────────────────────────────────
  'estimation/adaptive.md':                   'estimation/adaptive.md',
  'estimation/ekf.md':                        'estimation/ekf.md',
  'estimation/kalman.md':                     'estimation/kalman.md',
  'estimation/ukf.md':                        'estimation/ukf.md',

  // ── Mixed-Precision Arithmetic ───────────────────────────
  'mixed-precision/format-guide.md':          'mixed-precision/format-guide.md',
  'mixed-precision/historical-fft.md':        'mixed-precision/historical-fft.md',
  'mixed-precision/historical.md':            'mixed-precision/historical.md',
  'mixed-precision/motivation.md':            'mixed-precision/motivation.md',
  'mixed-precision/numerical-issues.md':      'mixed-precision/numerical-issues.md',
  'mixed-precision/sensor-noise.md':          'mixed-precision/sensor-noise.md',
  'mixed-precision/three-scalar.md':          'mixed-precision/three-scalar.md',

  // ── API Reference ────────────────────────────────────────
  'api/concepts.md':                          'api/concepts.md',
  'api/types.md':                             'api/types.md',
};

// ── Root files (relative to repo root) ────────────────────────────
// None yet. Add e.g. 'CHANGELOG.md': 'changelog.md' here, and the file's
// path to the paths: filters in .github/workflows/docs.yml.
const ROOT_FILE_MAP = {};

// ── Link lookup ───────────────────────────────────────────────────

function buildLinkLookup() {
  const lookup = {};
  for (const [src, dest] of Object.entries(FILE_MAP)) {
    const slug = dest.replace(/\.md$/, '').replace(/\/index$/, '/');
    const url = `${BASE}/${slug.endsWith('/') ? slug : slug + '/'}`;
    lookup[src] = url;
    // Root files (ROOT_FILE_MAP) sit one level above docs/, so a link from one
    // of them into docs/ normalizes with a leading "../docs/". Register that
    // form too, so e.g. a repo-root README.md can link to a docs/ page with a
    // path that is correct on GitHub *and* rewritten for the site.
    lookup[`../docs/${src}`] = url;
  }
  // Site pages are MDX, copied verbatim; a docs/ page can still link to one
  // by its source path (../site/<section>/<page>.mdx), which GitHub resolves.
  for (const [src, dest] of Object.entries(SITE_FILES)) {
    const slug = dest.replace(/\.mdx?$/, '').replace(/(^|\/)index$/, '$1');
    lookup[src] = `${BASE}/${slug === '' || slug.endsWith('/') ? slug : slug + '/'}`;
  }
  for (const [src, dest] of Object.entries(ROOT_FILE_MAP)) {
    const slug = dest.replace(/\.md$/, '').replace(/\/index$/, '/');
    lookup[`../${src}`] = `${BASE}/${slug.endsWith('/') ? slug : slug + '/'}`;
  }
  return lookup;
}

const LINK_LOOKUP = buildLinkLookup();

// ── Transforms ────────────────────────────────────────────────────

function rewriteLinks(content, srcRelative) {
  const srcDir = posix.dirname(srcRelative);
  // Match ](path.md) and ](path.md#anchor), or .mdx for a site page; the path
  // is resolved via the link lookup and a trailing #section anchor (if any) is
  // preserved verbatim, so cross-page section links survive the rewrite
  // instead of 404-ing.
  return content.replace(/\]\(([^)#]+\.mdx?)(#[^)]*)?\)/g, (match, target, anchor = '') => {
    if (target.startsWith('http://') || target.startsWith('https://')) return match;
    const resolved = posix.normalize(posix.join(srcDir, target));
    const url = LINK_LOOKUP[resolved];
    return url ? `](${url}${anchor})` : match;
  });
}

function extractTitle(content) {
  const match = content.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : 'Untitled';
}

function stripFirstHeading(content) {
  return content.replace(/^#\s+.+\n*/m, '');
}

function rewriteImagePaths(content) {
  // Source pages use a relative "../img/..." path so the images also render in
  // GitHub's raw markdown view (relative to docs/<section>/). Collapse any
  // leading "../" segments to the site-absolute "/mp-dsp/img/..." for the built
  // site. A bare "img/..." (older convention) is still accepted via the * .
  return content
    .replace(/\]\((?:\.\.\/)*img\//g, `](${BASE}/img/`);
}

function addFrontmatter(content, srcRelative, editPath) {
  const title = extractTitle(content);
  let body = stripFirstHeading(content);
  body = rewriteImagePaths(body);
  body = rewriteLinks(body, srcRelative);
  const safeTitle = title.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `---\ntitle: "${safeTitle}"\neditUrl: "${EDIT}/${editPath}"\n---\n\n${body}`;
}

// A site page keeps its own frontmatter; add the editUrl unless it sets one.
function addEditUrl(content, editPath) {
  // Astro accepts frontmatter after a UTF-8 BOM; keep the BOM in front.
  const bom = content.startsWith('\uFEFF') ? '\uFEFF' : '';
  const text = content.slice(bom.length);
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  // editUrl as a top-level key, bare or quoted.
  if (!fm || /^(['"]?)editUrl\1[ \t]*:/m.test(fm[1])) return content;
  return bom + text.replace(/^---\r?\n/, (open) => `${open}editUrl: "${EDIT}/${editPath}"${open.slice(3)}`);
}

// ── File operations ───────────────────────────────────────────────

function writeOut(destRelative, content) {
  const destPath = join(OUT, destRelative);
  mkdirSync(dirname(destPath), { recursive: true });
  writeFileSync(destPath, content);
}

function syncMarkdown(srcPath, srcRelative, destRelative, editPath) {
  if (!existsSync(srcPath)) {
    console.warn(`  SKIP (not found): ${srcPath}`);
    return;
  }
  const content = readFileSync(srcPath, 'utf-8');
  writeOut(destRelative, addFrontmatter(content, srcRelative, editPath));
}

function copySitePage(srcPath, destRelative, editPath) {
  if (!existsSync(srcPath)) {
    console.warn(`  SKIP (not found): ${srcPath}`);
    return;
  }
  const content = readFileSync(srcPath, 'utf-8');
  writeOut(destRelative, addEditUrl(content, editPath));
}

// ── Main ──────────────────────────────────────────────────────────

// Clear stale Astro data store cache
const astroCache = join(HERE, 'node_modules', '.astro');
if (existsSync(astroCache)) {
  rmSync(astroCache, { recursive: true });
}

// Wipe the entire output directory — it's 100% generated
if (existsSync(OUT)) {
  rmSync(OUT, { recursive: true });
}
mkdirSync(OUT, { recursive: true });

console.log('Syncing docs/ → docs-site/src/content/docs/ ...');

// 1. Copy site pages (MDX with components, already have frontmatter)
for (const [src, dest] of Object.entries(SITE_FILES)) {
  copySitePage(join(DOCS, src), dest, `docs/${src}`);
  console.log(`  site: ${src} → ${dest}`);
}

// 2. Sync docs/ markdown files (add frontmatter, rewrite links)
for (const [src, dest] of Object.entries(FILE_MAP)) {
  syncMarkdown(join(DOCS, src), src, dest, `docs/${src}`);
  console.log(`  sync: ${src} → ${dest}`);
}

// 3. Sync repo-root files
for (const [src, dest] of Object.entries(ROOT_FILE_MAP)) {
  syncMarkdown(join(REPO, src), `../${src}`, dest, src);
  console.log(`  root: ${src} → ${dest}`);
}

// 4. Copy images to public/ (served as static assets at /mp-dsp/img/)
const PUB = join(HERE, 'public');
const imgSrc = join(DOCS, 'img');
const imgDest = join(PUB, 'img');
if (existsSync(imgSrc)) {
  mkdirSync(imgDest, { recursive: true });
  cpSync(imgSrc, imgDest, { recursive: true });
  console.log('  Copied docs/img/ → public/img/');
}

console.log('Done.');
