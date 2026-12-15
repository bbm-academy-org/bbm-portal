// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  assertPrivateFileName,
  parseArgs,
  parseParticipationFile,
  votingDay,
} from '../../tools/platform/finance-participation'

/**
 * Participation roles (spec 748, #748) — the half that needs no database: the
 * command's arguments and file, the never-committed file name, and that no web
 * surface reaches the roles yet. The rules themselves are pinned against the
 * real table in `tests/int/platform/finance-participation.int.spec.ts`.
 */
const ROOT = resolve(__dirname, '../..')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : []
  })
}

/** Every file of the web layer that names a participation function. */
function webMentions(pattern: RegExp): string[] {
  return [join(ROOT, 'src/app'), join(ROOT, 'src/modules')]
    .flatMap(sources)
    .filter((path) => pattern.test(readFileSync(path, 'utf8')))
}

describe('no web address (spec 748 §C)', () => {
  it('EARS-1120: no route, page or action changes a participation', () => {
    expect(webMentions(/changeParticipations|finance-participation/)).toEqual([])
  })

  it('EARS-1121: no page or address shows who holds a role before the budget board does', () => {
    expect(webMentions(/listParticipations|eligibleVoters/)).toEqual([])
  })
})

describe('the command (spec 748 §D)', () => {
  it('EARS-1126: a dry run is the default and only --apply writes', () => {
    expect(parseArgs(['a.participation.jsonl'])).toEqual({
      mode: 'change',
      file: 'a.participation.jsonl',
      apply: false,
    })
    expect(parseArgs(['a.participation.jsonl', '--apply'])).toMatchObject({ apply: true })
  })

  it('EARS-1125: --list stands alone; an unknown flag or a second file is refused', () => {
    expect(parseArgs(['--list'])).toEqual({ mode: 'list' })
    for (const argv of [
      [],
      ['--apply'],
      ['--list', '--apply'],
      ['--list', 'a.participation.jsonl'],
      ['a.participation.jsonl', '--aply'],
      ['a.participation.jsonl', 'b.participation.jsonl'],
    ]) {
      expect(() => parseArgs(argv)).toThrow()
    }
  })

  it('EARS-1125: the list asks about today in Moscow, whatever the clock of the machine', () => {
    expect(votingDay(new Date('2027-03-10T20:59:59Z'))).toBe('2027-03-10')
    expect(votingDay(new Date('2027-03-10T21:00:00Z'))).toBe('2027-03-11')
  })

  it('EARS-1125: the file keeps real line numbers across blank lines and names a line that is not JSON', () => {
    const parsed = parseParticipationFile(
      '\uFEFF{"decidedBy":"a@example.test"}\r\n\r\n{"act":"cancel","number":1,"reason":"r"}\r\n',
    )
    expect(parsed.decidedBy).toBe('a@example.test')
    expect(parsed.changes.map((change) => change.line)).toEqual([3])
    expect(() => parseParticipationFile('{"decidedBy":"a@example.test"}\n{oops')).toThrow(
      /строка 2/,
    )
  })

  it('EARS-1127: a file that does not say on whose word, or changes nothing, is refused', () => {
    expect(() => parseParticipationFile('')).toThrow(/decidedBy/)
    expect(() => parseParticipationFile('{"act":"cancel","number":1,"reason":"r"}')).toThrow(
      /decidedBy/,
    )
    expect(() => parseParticipationFile('{"decidedBy":" "}')).toThrow(/decidedBy/)
    expect(() => parseParticipationFile('{"decidedBy":"a@example.test"}')).toThrow()
  })

  it('EARS-1126: the first line holds decidedBy and nothing else; its real number is named', () => {
    const change = '{"act":"add"}'
    expect(() =>
      parseParticipationFile(
        `{"decidedBy":"a@example.test","act":"cancel","number":7,"reason":"r"}\n${change}`,
      ),
    ).toThrow(/строка 1: .*act, number, reason/)
    expect(() =>
      parseParticipationFile(`\n\n{"decidedBy":"a@example.test","note":"x"}\n${change}`),
    ).toThrow(/строка 3: .*note/)
  })

  it('EARS-1128: the command reads only a file name git ignores', () => {
    expect(() => assertPrivateFileName('C:/x/roles.participation.jsonl')).not.toThrow()
    for (const name of ['roles.json', 'roles.jsonl', 'participation.jsonl.txt']) {
      expect(() => assertPrivateFileName(name)).toThrow(/participation\.jsonl/)
    }
    for (const path of ['roles.participation.jsonl', 'docs/any/roles.participation.jsonl']) {
      expect(
        execFileSync('git', ['-C', ROOT, 'check-ignore', path], { encoding: 'utf8' }).trim(),
      ).toBe(path)
    }
  })
})
