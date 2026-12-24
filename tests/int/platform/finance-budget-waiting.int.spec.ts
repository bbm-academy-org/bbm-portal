// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  appointBudgetAuthor,
  castBudgetVotes,
  changeOpenAmount,
  DEFAULT_APPROVAL_SETTINGS,
  getBudgetBoard,
  listVotedBudgets,
  replyToObjection,
  withdrawBudgetRound,
  type FinanceActor,
} from '@/lib/finance'
import { closePlatformDb } from '@/lib/platform/db/client'

import { ADMIN, fixtureWrite } from './finance-helpers'
import {
  after,
  ANNA,
  answerOf,
  AUTHOR,
  BORIS,
  clockAt,
  DEADLINE,
  design,
  DINA,
  drafted,
  everyLine,
  GLEB,
  HOUR,
  ids,
  MINUTE,
  objected,
  objection,
  open,
  openedOne,
  openedTwo,
  OPENED,
  reply,
  saveSettings,
  seedVote,
  servers,
  tick,
  VERA,
  vote,
  YES,
  type Person,
} from './finance-vote-fixture'

/**
 * What waits for whom, people who left, and the list of the budgets — spec 746 EARS-1023,
 * 1045 (issue #790), against the really migrated database. Invented people and figures.
 */
beforeEach(seedVote)
afterEach(() => {
  vi.useRealTimers()
})
afterAll(async () => {
  await saveSettings(DEFAULT_APPROVAL_SETTINGS)
  await closePlatformDb()
})

const leave = (...who: Person[]) =>
  fixtureWrite((tx) =>
    tx.execute(
      sql`update core.member set status = 'inactive' where id in (${sql.join(
        who.map((one) => sql`${ids[one]}`),
        sql`, `,
      )})`,
    ),
  )
const listed = async (actor: FinanceActor) => (await listVotedBudgets(actor))[0]!
const turnsOf = async (actor: FinanceActor) =>
  ((await listed(actor)).vote?.turns ?? []).map(({ kind }) => kind)
const roundOf = async (actor: FinanceActor, budgetId: number) =>
  (await getBudgetBoard(actor, budgetId))!.round!

describe('what waits for me (EARS-1045)', () => {
  it('EARS-1045: the list tells the voter, the objector and the author each their own', async () => {
    const round = await openedOne()
    expect(await turnsOf(ANNA)).toEqual(['vote'])
    expect(await turnsOf(AUTHOR)).toEqual([])
    // A contractor of the project has no vote (EARS-1041).
    expect(await turnsOf(GLEB)).toEqual([])

    await vote(BORIS, round, YES)
    const against = await vote(ANNA, round, objection('дорого'))
    expect(await turnsOf(ANNA)).toEqual([])
    expect(await turnsOf(AUTHOR)).toEqual(['reply'])
    expect(await turnsOf(BORIS)).toEqual(['objection_since'])
    expect(await turnsOf(VERA)).toEqual(['vote'])

    const answered = await reply(against)
    expect(await turnsOf(AUTHOR)).toEqual([])
    const { turns } = (await listed(ANNA)).vote!
    const until = answerOf(answered, 'anna').objection!.reconsiderUntil
    expect(turns).toMatchObject([{ kind: 'reconsider', until, articles: ['Серверы'] }])
    // The board tells the same reader the same.
    expect((await roundOf(ANNA, round.budgetId)).turns).toEqual(turns)
  })

  it('EARS-1045: an objection the author replied to is no news to an author who said yes', async () => {
    const round = await objected()
    await appointBudgetAuthor(ADMIN, round.budgetId, ids.boris)
    await vote(BORIS, round, YES)
    const again = await vote(VERA, round, objection('дорого'))
    expect(await turnsOf(BORIS)).toEqual(['reply'])
    for (const who of ['anna', 'vera'] as const) {
      await replyToObjection(BORIS, answerOf(again, who).id, { body: 'обоснование' })
    }
    expect(await turnsOf(BORIS)).toEqual([])
    // No longer the author, they have still read what they replied to.
    await appointBudgetAuthor(ADMIN, round.budgetId, ids.dina)
    expect(await turnsOf(BORIS)).toEqual([])
  })

  it('EARS-1045: a changed amount waits for whoever had answered', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    expect(await turnsOf(ANNA)).toEqual([])
    const { lineId } = round.items[0]
    await changeOpenAmount(AUTHOR, round.id, { lineId, amount: 500n, reason: 'дешевле' })
    expect((await listed(ANNA)).vote!.turns).toMatchObject([
      { kind: 'vote', newAmounts: 1, articles: ['Серверы'] },
    ])
  })

  it('EARS-1022/1045: with a new amount on one article the list and the entry name the same terms', async () => {
    const round = await openedTwo()
    clockAt(after(OPENED, 24 * HOUR))
    const { lineId } = round.items[0]
    await changeOpenAmount(AUTHOR, round.id, { lineId, amount: 500n, reason: 'дешевле' })
    const own = after(DEADLINE, 24 * HOUR)
    const termsOf = async () => {
      const { waits, turns } = (await listed(ANNA)).vote!
      const said = waits.map(({ what }) => what).filter((what) => what.startsWith('Срок'))
      return [said, turns.find(({ kind }) => kind === 'vote')]
    }
    expect(await termsOf()).toMatchObject([
      ['Срок: до конца 8 марта, у одной статьи из 2 до конца 9 марта'],
      { until: DEADLINE, untilLast: own, over: 0 },
    ])
    clockAt(DEADLINE)
    expect(await termsOf()).toMatchObject([
      [
        'Срок закончился, большинства нет: одна статья из 2',
        'Срок ещё идёт у одной статьи из 2: до конца 9 марта',
      ],
      { until: own, untilLast: own, over: 1 },
    ])
    expect((await listed(AUTHOR)).vote!.turns).toMatchObject([
      { kind: 'no_majority', articles: ['Дизайн'] },
    ])
    clockAt(own)
    expect(await termsOf()).toMatchObject([
      ['Срок закончился, большинства нет'],
      { until: null, untilLast: null, over: 2 },
    ])
  })

  it('EARS-1022/1023/1045: with a majority on one article the list, the entry and the board agree on who has not answered', async () => {
    const round = await openedTwo()
    const [first, second] = round.items.map(({ lineId }) => lineId)
    const yesTo = (actor: FinanceActor, ...lineIds: number[]) =>
      castBudgetVotes(actor, round.id, {
        answers: lineIds.map((lineId) => ({ lineId, answer: 'yes' as const })),
        passAccepted: everyLine(round),
      })
    /** What the list says of the silent, whom the board names on each article, and the entry. */
    const seenBy = async (actor: FinanceActor) => {
      const { waits, turns } = (await listed(actor)).vote!
      const { items, turns: onBoard } = await roundOf(actor, round.budgetId)
      expect(onBoard).toEqual(turns)
      return {
        list: waits
          .filter(({ what }) => what.startsWith('нет ответа'))
          .map(({ who, what }) => `${who}: ${what}`),
        board: items.map(({ waiting }) => waiting!.silent.map(({ name }) => name)),
        entry: turns.find(({ kind }) => kind === 'vote')?.articles ?? [],
      }
    }

    await yesTo(ANNA, first, second)
    await yesTo(BORIS, first)
    const list = ['Вера: нет ответа', 'Борис: нет ответа по части статей']
    const board = [[], ['Борис', 'Вера']]
    expect(await seenBy(VERA)).toEqual({ list, board, entry: ['Серверы', 'Дизайн'] })
    expect(await seenBy(BORIS)).toEqual({ list, board, entry: ['Дизайн'] })

    // Now the second article has its majority, and a new amount takes the answers to the first.
    await yesTo(VERA, second)
    tick()
    await changeOpenAmount(AUTHOR, round.id, { lineId: first, amount: 500n, reason: 'дешевле' })
    const changed = ['Борис: нет ответа', 'Анна, Вера: нет ответа по части статей']
    const everybody = [['Анна', 'Борис', 'Вера'], []]
    expect(await seenBy(BORIS)).toEqual({
      list: changed,
      board: everybody,
      entry: ['Серверы', 'Дизайн'],
    })
    expect(await seenBy(VERA)).toEqual({ list: changed, board: everybody, entry: ['Серверы'] })

    await leave('boris', 'vera')
    expect((await seenBy(BORIS)).list).toEqual([
      'Анна: нет ответа по части статей',
      'Борис: нет ответа, больше не участник',
      'Вера: нет ответа по части статей, больше не участник',
    ])
  })

  it('EARS-1045: after the term without a majority the word is the author’s too', async () => {
    const round = await openedOne()
    await vote(BORIS, round, YES)
    clockAt(after(DEADLINE, -MINUTE))
    expect(await turnsOf(AUTHOR)).toEqual([])
    clockAt(DEADLINE)
    expect(await turnsOf(AUTHOR)).toEqual(['no_majority'])
    // The answers go on, now without a time.
    expect((await listed(VERA)).vote!.turns).toMatchObject([{ kind: 'vote', until: null }])
  })

  it('EARS-1023/1045: an administrator sees an open vote whose author left, and appoints another', async () => {
    const round = await objected()
    expect(await turnsOf(ADMIN)).toEqual([])
    await leave('author')
    expect(await listed(ADMIN)).toMatchObject({ author: { left: true } })
    expect(await turnsOf(ADMIN)).toEqual(['author_left'])
    expect(await turnsOf(DINA)).toEqual([])

    await appointBudgetAuthor(ADMIN, round.budgetId, ids.dina)
    expect(await turnsOf(ADMIN)).toEqual([])
    expect(await turnsOf(DINA)).toEqual(['reply'])
    const replied = await replyToObjection(DINA, answerOf(round, 'anna').id, {
      body: 'обоснование',
    })
    expect(answerOf(replied, 'anna').objection!.status).toBe('replied')
    await withdrawBudgetRound(DINA, round.id)
    expect((await listed(DINA)).vote).toBeNull()
  })
})

describe('voters who left (EARS-1023)', () => {
  it('EARS-1023: they stay on the list and in the count, marked, and their yes still passes the article', async () => {
    const round = await openedOne()
    await vote(ANNA, round, YES)
    await leave('boris', 'vera')
    const board = await roundOf(ANNA, round.budgetId)
    expect(board.needed).toBe(2)
    expect(board.voters.map(({ name, left }) => [name, left])).toEqual([
      ['Анна', false],
      ['Борис', true],
      ['Вера', true],
    ])
    expect(board.items[0].reason).toBe('Не хватает голосов: 1. Срок — до конца 8 марта.')
    expect(board.items[0].waiting!.silent).toMatchObject([
      { name: 'Борис', left: true },
      { name: 'Вера', left: true },
    ])
    expect(board.tooFew!.title).toContain('«Серверы»')
    expect(board.tooFew!.detail).toMatch(/Борис, Вера/)
    expect((await listed(ANNA)).vote!.tooFew).toBe('Голосов действующих участников не хватит')

    // Whoever left may vote while able to sign in.
    await castBudgetVotes(BORIS, round.id, {
      answers: [{ lineId: round.items[0].lineId, answer: 'yes' }],
      passAccepted: everyLine(round),
    })
    expect((await roundOf(ANNA, round.budgetId)).tooFew).toBeNull()
    clockAt(DEADLINE)
    const passed = await roundOf(ANNA, round.budgetId)
    expect(passed.items[0]).toMatchObject({ status: 'accepted', yes: 2, voters: 3, waiting: null })
  })

  it('EARS-1023: it is said for the articles it holds for alone', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    await vote(BORIS, round, YES)
    await leave('boris', 'vera')
    const { tooFew } = await roundOf(ANNA, round.budgetId)
    expect(tooFew!.title).toContain('«Дизайн»')
    expect(tooFew!.title).not.toContain('«Серверы»')
    expect((await listed(ANNA)).vote!.tooFew).toMatch(/не хватит: одна статья из 2$/)
  })

  it('EARS-1023: whoever left after a yes is not named as the one who could still bring it through', async () => {
    const round = await openedOne()
    await vote(BORIS, round, YES)
    await leave('boris', 'vera')
    // Анна alone can still say yes, and that makes two of two.
    expect((await roundOf(ANNA, round.budgetId)).tooFew).toBeNull()
    await leave('anna')
    const { tooFew } = await roundOf(DINA, round.budgetId)
    expect(tooFew!.detail).toContain('больше не участник: Анна, Вера.')
  })
})

describe('the money and the vote in the list (EARS-1045)', () => {
  const money = async () => {
    const { total, inForce, inVote, undistributed, state } = await listed(ANNA)
    return { total, inForce, inVote, undistributed, state }
  }

  it('EARS-1045: «Сумма» is the full sum in every state, with its parts beside it', async () => {
    const draft = await drafted(
      [
        { categoryId: servers, amount: 600n },
        { categoryId: design, amount: 300n },
      ],
      { total: 1000n },
    )
    const nothing = { total: 1000n, inForce: 0n, inVote: 0n }
    expect(await money()).toEqual({ ...nothing, undistributed: 100n, state: 'draft' })
    await expect(open(draft)).rejects.toThrow()
  })

  it('EARS-1045: on the vote, partly in force, cancelled and closed it stays the same', async () => {
    const round = await openedTwo()
    const total = 1000n
    expect(await money()).toMatchObject({ total, inForce: 0n, inVote: 1000n, undistributed: 0n })
    expect((await listed(ANNA)).vote).toMatchObject({ openDays: 0, tooFew: null })
    await vote(ANNA, round, YES)
    await vote(BORIS, round, YES)
    clockAt(after(DEADLINE, HOUR))
    expect(await money()).toMatchObject({
      total,
      inForce: 600n,
      inVote: 400n,
      state: 'partly_approved',
    })
    const { vote: summary } = await listed(ANNA)
    // From 1 to 9 March, Moscow days.
    expect(summary!.openDays).toBe(8)
    await withdrawBudgetRound(AUTHOR, round.id)
    expect(await money()).toMatchObject({ total, inForce: 600n, inVote: 0n, undistributed: 400n })
    clockAt(new Date('2028-01-02T09:00:00Z'))
    expect(await money()).toMatchObject({ total, inForce: 600n, state: 'closed' })
  })

  it('EARS-1045: a vote cancelled with nothing in force keeps the sum that was proposed', async () => {
    const round = await openedTwo()
    clockAt(after(OPENED, HOUR))
    await withdrawBudgetRound(AUTHOR, round.id)
    expect(await money()).toEqual({
      total: 1000n,
      inForce: 0n,
      inVote: 0n,
      undistributed: null,
      state: 'draft',
    })
  })
})
