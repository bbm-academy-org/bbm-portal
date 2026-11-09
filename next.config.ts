import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  // Emit `.next/standalone` (+ `.next/static`) so the Dockerfile `runner` stage
  // can ship a minimal self-contained server. Without this, output tracing is
  // skipped and the runner stage's `COPY .next/standalone` finds nothing.
  output: 'standalone',
  // `/p/path` reads its map from the private repo `bbm-academy-org/path-maps`
  // (#533); without `PATH_MAPS_GITHUB_TOKEN` it falls back to the committed
  // example YAML at request time (#530, `src/lib/path-map/source.ts`). The
  // standalone image ships only what the tracer saw imported, so the data
  // directory is named here explicitly — without it the fallback would read
  // fine in dev and find no file in prod.
  // `/p/finance/contractor-process` (#545) reads `processes/contractors.json`
  // from the same repo the same way and falls back to its own public example.
  outputFileTracingIncludes: {
    '/p/path': ['./content/path-map/**/*'],
    // The world's public example — read when PATH_MAPS_GITHUB_TOKEN is empty (spec 633, #638).
    '/p/world': ['./content/world/**/*'],
    // `/p/processes/*` reads the invented example only with PROCESS_MODELS_SOURCE=example (#553).
    '/p/processes/ds-content-production': ['./content/processes/example/**/*'],
    '/p/finance/contractor-process': ['./content/finance/contractor-process.example.json'],
  },
  // Next rewrites its own guidance block into `AGENTS.md` on EVERY `next dev`
  // start (`next/dist/server/lib/generate-agent-files.js`). Off here, and the
  // reason is ownership rather than tidiness: `AGENTS.md` is part of this repo's
  // always-on instruction corpus — the set `pnpm lint:instruction-budget`
  // measures — so leaving it on hands a framework write access to agent canon,
  // with content that can change on any upgrade without passing a review. The
  // block's own text argues that committing it "keeps the tree clean", which is
  // backwards here: canon lives in `.claude/`, and a tool-managed block inside
  // it is the second source of truth `AGENTS.md` bans. The one useful thing it
  // said — read the version-matched docs bundled in the `next` package — is now
  // stated by us, in `AGENTS.md`, under our own review. (#229)
  agentRules: false,
  experimental: {
    // `forbidden()` and its `forbidden.tsx` boundary (spec 311 EARS-418, D-5):
    // the bare HTTP 403 the workspace gates answer with. Still behind this flag
    // in Next 16, and it is the ONLY way an App Router layout can refuse a
    // request with a real status code — a layout cannot return a Response, and
    // `notFound()` would answer 404, which D-5 rejects because it is
    // indistinguishable from the ADR-003 host refusal.
    authInterrupts: true,
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
