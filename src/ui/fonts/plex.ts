import localFont from 'next/font/local'

/**
 * IBM Plex Sans, the typeface of the `/p` visual language (#703, the owner's
 * pick `design-source/finance/visual-language/`). Self-hosted from this folder
 * (OFL-1.1, `./OFL-LICENSE.txt`) through `next/font/local`, so the build never
 * reaches the network.
 *
 * The files are the fontsource subsets the mockup ships — one file per script
 * and weight. `next/font/local` has no per-file `unicode-range`, so each script
 * is its own family and the stack in `src/ui/theme.css` lists them in order: a
 * glyph a family lacks falls through to the next one. `adjustFontFallback` is
 * off on purpose — the metric-adjusted Arial fallback it would insert after the
 * Latin family carries Cyrillic glyphs, and the browser would take every Russian
 * letter from Arial before ever reaching the Cyrillic Plex family.
 */
const latin = localFont({
  src: [
    { path: './ibm-plex-sans-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './ibm-plex-sans-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: './ibm-plex-sans-latin-600-normal.woff2', weight: '600', style: 'normal' },
  ],
  display: 'swap',
  adjustFontFallback: false,
  variable: '--font-plex-latin',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
})

const cyrillic = localFont({
  src: [
    { path: './ibm-plex-sans-cyrillic-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './ibm-plex-sans-cyrillic-500-normal.woff2', weight: '500', style: 'normal' },
    { path: './ibm-plex-sans-cyrillic-600-normal.woff2', weight: '600', style: 'normal' },
  ],
  display: 'swap',
  adjustFontFallback: false,
  variable: '--font-plex-cyrillic',
  declarations: [
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
})

const latinExt = localFont({
  src: [
    { path: './ibm-plex-sans-latin-ext-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './ibm-plex-sans-latin-ext-500-normal.woff2', weight: '500', style: 'normal' },
    { path: './ibm-plex-sans-latin-ext-600-normal.woff2', weight: '600', style: 'normal' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  variable: '--font-plex-latin-ext',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
})

/** The classes that define the three `--font-plex-*` variables on an element. */
export const PLEX_FONT_VARS = `${latin.variable} ${cyrillic.variable} ${latinExt.variable}`
