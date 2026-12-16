import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(__dirname, '../..')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : []
  })
}

/** Every file of the web layer (pages, routes, module views) whose source matches. */
export function webMentions(pattern: RegExp): string[] {
  return [join(ROOT, 'src/app'), join(ROOT, 'src/modules')]
    .flatMap(sources)
    .filter((path) => pattern.test(readFileSync(path, 'utf8')))
}
