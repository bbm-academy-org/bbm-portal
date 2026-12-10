/* #703 Stage A mockup — synthetic data and the shared building blocks of the three options.
   Every figure, name and account below is invented («пример, данные условные»). Nothing imports this file. */
;(() => {
  const q = new URLSearchParams(location.search)
  document.documentElement.dataset.theme = q.get('theme') === 'light' ? 'light' : 'dark'
  const PAGE = q.get('page') === 'overview' ? 'overview' : 'budget'

  // ── synthetic data ────────────────────────────────────────────
  const months = ['май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
  const partial = [true, false, false, false, false, false, false, true]
  const gross = [182400, 341900, 468200, 512700, 596300, 574800, 621500, 114800]
  const D = {
    start: '1 мая 2026',
    asOf: '9 декабря 2026',
    limit: 6000000,
    invested: 6000000,
    income: 0,
    spent: 3412600,
    debts: 48300,
    onAccounts: 2635700,
    investSteps: [3000000, 3000000, 3000000, 4500000, 4500000, 6000000, 6000000, 6000000],
    accountsSpark: [2817600, 2475700, 2007500, 2994800, 2398500, 3323700, 2702200, 2635700],
    debtsSpark: [0, 12000, 30500, 8000, 21700, 15400, 62900, 48300],
    avg3: 597533,
    runway: 4.3,
    runwayTo: '≈ середина апреля 2027',
    projects: [
      { name: 'Портал', v: 1486200, plan: 2400000, c: '--p-1' },
      { name: 'Курс «Старт»', v: 902400, plan: 1500000, c: '--p-2' },
      { name: 'Маркетинг', v: 611800, plan: 900000, c: '--p-3' },
      { name: 'Операционные', v: 402200, plan: 450000, c: '--p-4' },
    ],
    fx: 10000,
    categories: [
      { name: 'Команда', v: 1534000, c: '--p-1' },
      { name: 'Подрядчики', v: 921300, c: '--p-5' },
      { name: 'Реклама', v: 584100, c: '--p-3' },
      { name: 'Сервисы', v: 214900, c: '--p-2' },
      { name: 'Операционные', v: 148300, c: '--p-4' },
    ],
    accounts: [
      { name: 'Основной счёт', cur: '₽', native: 1912400, rub: 1912400 },
      { name: 'Наличные', cur: '₽', native: 310000, rub: 310000 },
      { name: 'Корпоративная карта', cur: '$', native: 3100, rub: 248000 },
      { name: 'Счёт в евро', cur: '€', native: 1640, rub: 165300 },
    ],
    ahead: [
      { d: '12 дек', what: 'Хостинг и домены', v: 8400, st: 'одобрена' },
      { d: '15 дек', what: 'Монтаж уроков — подрядчик', v: 96000, st: 'одобрена' },
      { d: '18 дек', what: 'Реклама, декабрь', v: 120000, st: 'на согласовании' },
      { d: '25 дек', what: 'Команда, декабрь', v: 310000, st: 'одобрена' },
      { d: '28 дек', what: 'Сервисы и подписки', v: 21600, st: 'одобрена' },
    ],
    ops: [
      { d: '8 дек', what: 'Сервисы и подписки', p: 'Операционные', v: -12400 },
      { d: '6 дек', what: 'Монтаж уроков — подрядчик', p: 'Курс «Старт»', v: -48000 },
      { d: '4 дек', what: 'Реклама, ноябрь — доплата', p: 'Маркетинг', v: -36800 },
      { d: '2 дек', what: 'Перевод между счетами', p: '—', v: 0 },
      { d: '1 дек', what: 'Хостинг', p: 'Портал', v: -17600 },
    ],
  }
  D.cum = gross.reduce((a, v) => (a.push((a.at(-1) || 0) - v), a), [])
  D.months = months
  D.partial = partial
  D.gross = gross

  // ── formatting: ONE money format — symbol, no kopecks, real minus ─
  const grp = (n) =>
    Math.round(Math.abs(n))
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  const money = (n, cur = '₽', cls = '') =>
    `<span class="amt ${cls}">${n < 0 ? '−' : ''}${grp(n)}<span class="cur">${cur}</span></span>`
  const compact = (n) => {
    const a = Math.abs(n),
      s = n < 0 ? '−' : ''
    if (a >= 1e6) return s + (a / 1e6).toFixed(a % 1e6 ? 1 : 0).replace('.', ',') + ' млн'
    if (a >= 1e3) return s + Math.round(a / 1e3) + ' тыс'
    return s + a
  }
  const pct = (v, t) => (Math.round((v / t) * 1000) / 10).toString().replace('.', ',') + '%'
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim()

  // ── sparkline (viewBox stretched, strokes stay 1.5px) ──────────
  const spark = (vals, { color = '--series-1', step = false, bars = false, ref = null } = {}) => {
    const w = 200,
      h = 30,
      min = Math.min(...vals, ref ?? Infinity, 0),
      max = Math.max(...vals, ref ?? -Infinity, 1)
    const y = (v) => h - 2 - ((v - min) / (max - min || 1)) * (h - 4)
    const x = (i) => (i / (vals.length - 1)) * w
    if (bars) {
      const bw = w / vals.length - 2
      return `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="height:30px">${vals
        .map(
          (v, i) =>
            `<rect x="${i * (w / vals.length) + 1}" y="${y(v)}" width="${bw}" height="${h - y(v)}" rx="1.5" fill="var(${color})" opacity="${partial[i] ? 0.45 : 1}"/>`,
        )
        .join('')}</svg>`
    }
    let d = ''
    vals.forEach((v, i) => {
      if (i === 0) d += `M0 ${y(v)}`
      else d += step ? ` H${x(i)} V${y(v)}` : ` L${x(i)} ${y(v)}`
    })
    const refLine =
      ref == null
        ? ''
        : `<line x1="0" x2="${w}" y1="${y(ref)}" y2="${y(ref)}" stroke="var(--neg)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="height:30px">${refLine}<path d="${d}" fill="none" stroke="var(${color})" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`
  }

  // ── KPI tiles of the alarming header row ─────────────────────
  const tile = (
    o,
  ) => `<a class="panel click ${o.span || ''} ${o.alarm ? 'stat-alarm' : ''}" href="#">
    <div class="stat${o.alarm ? ' alarm' : ''}">
      <div class="lbl">${o.lbl}${o.chip || ''}<span class="go">→</span></div>
      <div>${o.value}</div>
      <div class="note">${o.notes.map((n) => `<span class="ln">${n}</span>`).join('')}</div>
      ${o.spark ? `<div class="spark">${o.spark}</div>` : ''}
    </div></a>`
  const T = {
    invested: (span) =>
      tile({
        span,
        lbl: 'Вложено',
        value: money(D.invested, '₽', 'amt-xl'),
        notes: [`лимит бюджета · с ${D.start}`, '3 взноса'],
        spark: spark(D.investSteps, { step: true, color: '--series-2' }),
      }),
    income: (span) =>
      tile({
        span,
        lbl: 'Доход',
        chip: `<span class="chip sm warn">нет</span>`,
        value: money(0, '₽', 'amt-xl none'),
        notes: ['ни одной оплаты с начала бюджета', 'лимит не пополняется'],
        spark: spark([0, 0, 0, 0, 0, 0, 0, 0], { color: '--series-3' }),
      }),
    spent: (span) =>
      tile({
        span,
        alarm: true,
        lbl: 'Потрачено',
        value: money(D.spent, '₽', 'amt-xl'),
        notes: [
          `<span class="neg">чистыми ${money(-D.spent, '₽', 'neg')}</span>`,
          `${pct(D.spent, D.limit)} лимита · доход 0`,
        ],
        spark: spark(D.gross, { bars: true, color: '--neg' }),
      }),
    debts: (span) =>
      tile({
        span,
        lbl: 'Долги',
        value: money(D.debts, '₽', 'amt-xl'),
        notes: ['2 участникам команды', `<span class="tone-warn">1 долг старше 30 дней</span>`],
        spark: spark(D.debtsSpark, { color: '--warn' }),
      }),
    accounts: (span) =>
      tile({
        span,
        lbl: 'На счетах',
        value: money(D.onAccounts, '₽', 'amt-xl'),
        notes: ['4 счёта · по курсам операций', 'в т.ч. 2 валютных'],
        spark: spark(D.accountsSpark),
      }),
    runway: (span) =>
      tile({
        span,
        alarm: true,
        lbl: 'Запас хода',
        value: `<span class="amt amt-xl">4,3<span class="cur">мес.</span></span>`,
        notes: [
          `<span class="chip sm bad">меньше полугода</span>`,
          `${D.runwayTo}`,
          `при расходе ${money(D.avg3)}/мес`,
          'доход не учтён',
        ],
        spark: spark([10.2, 8.4, 7.1, 6.3, 5.4, 4.9, 4.6, 4.3], { color: '--neg', ref: 6 }),
      }),
  }

  // ── panels ────────────────────────────────────────────────────
  const panel = (span, title, sub, body, actions = '', extra = '') =>
    `<section class="panel ${span}" ${extra}><div class="panel-head"><h3>${title}</h3>${sub ? `<span class="sub">${sub}</span>` : ''}${actions ? `<div class="actions">${actions}</div>` : ''}</div><div class="panel-body">${body}</div></section>`
  const seg = (opts, on = 0) =>
    `<div class="seg">${opts.map((o, i) => `<button aria-pressed="${i === on}">${o}</button>`).join('')}</div>`

  const rankedRows = (rows, total) => {
    const max = Math.max(...rows.map((r) => r.v))
    return `<div class="bars">${rows
      .map(
        (
          r,
        ) => `<div class="bar${r.minor ? ' minor' : ''}"><span class="cm bn"><i style="background:var(${r.c || '--p-none'})"></i>${r.name}</span>
        <span class="bv">${money(r.v)}<span class="pc">${pct(r.v, total)}</span></span>
        <span class="track"><b style="width:${Math.max(0.6, (r.v / max) * 100)}%;background:var(${r.c || '--p-none'})"></b></span></div>`,
      )
      .join('')}</div>`
  }
  const ranked = (span, by = 0) => {
    const rows = by === 0 ? [...D.projects] : [...D.categories]
    rows.push({ name: 'курсовой результат', v: D.fx, minor: true })
    return panel(
      span,
      'Куда ушли деньги',
      `с ${D.start} · доля от ${money(D.spent)} · строка открывает операции`,
      rankedRows(rows, D.spent) +
        `<p class="hint" style="margin-top:12px">Команда ${money(1534000)} · подрядчики ${money(921300)} — <a class="link" href="#">разбивка по людям →</a></p>`,
      seg(['Проекты', 'Категории', 'Контрагенты'], by),
    )
  }
  // Amendment (owner GO 2026-12-09): the budget «glass» returns as a vertical vessel in these tokens;
  // the water is the remaining share of the limit.
  const glass = (span) => {
    const left = D.limit - D.spent,
      share = Math.round((left / D.limit) * 100)
    return panel(
      span,
      'Остаток лимита',
      `весь бюджет · с ${D.start}`,
      `<div class="glass-num">${money(left, '₽', 'amt-xl')}</div>
       <div class="muted" style="font-size:var(--fs-s)">в стакане ${share}%</div>
       <div class="glass">
         <div class="vessel" role="meter" aria-label="Остаток лимита" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}"><i class="rim"></i><b style="height:${share}%"></b></div>
         <dl class="glass-legend">
           <div><dt>План · лимит</dt><dd>${money(D.limit, '₽', 'amt-m')}</dd></div>
           <div><dt>Факт · потрачено</dt><dd>${money(D.spent, '₽', 'amt-m')}</dd><dd>использовано ${100 - share}%</dd></div>
           <div><dt>Осталось</dt><dd>${money(left, '₽', 'amt-m')}</dd></div>
         </dl>
       </div>`,
    )
  }
  const projectBudgets = (span) =>
    panel(
      span,
      'Лимиты проектов',
      'факт из плана · черта — доля прошедшего срока',
      `<div class="meters">${D.projects
        .map((p) => {
          const r = p.v / p.plan,
            cls = r > 0.85 ? 'over' : r > 0.7 ? 'warn' : ''
          return `<div class="mrow"><span class="cm"><i style="background:var(${p.c})"></i>${p.name}</span>
          <span class="mv">${money(p.v)} из ${money(p.plan)}${cls === 'over' ? ` · <span class="neg">${Math.round(r * 100)}%</span>` : ''}</span>
          <div class="meter"><b class="${cls}" style="width:${Math.min(100, r * 100)}%"></b><i style="left:58%"></i></div></div>`
        })
        .join('')}</div>`,
      `<a class="link" href="#">все →</a>`,
    )
  const ahead = (span) =>
    panel(
      span,
      'Платежи впереди',
      '30 дней · заявки',
      `<table class="tbl"><tbody>${D.ahead.map((a) => `<tr><td class="muted">${a.d}</td><td>${a.what}${a.st !== 'одобрена' ? ` <span class="chip sm warn">${a.st}</span>` : ''}</td><td class="num">${money(a.v, '₽', 'amt-s')}</td></tr>`).join('')}</tbody>
       <tfoot><tr><td></td><td>Итого</td><td class="num">${money(
         D.ahead.reduce((s, a) => s + a.v, 0),
         '₽',
         'amt-s',
       )}</td></tr></tfoot></table>`,
      `<a class="link" href="#">все →</a>`,
    )
  const howCounted = (span) =>
    panel(
      span,
      'Как посчитано',
      '',
      `<p class="hint">Все суммы в рублях по курсам операций, без пересчёта по рынку.</p>
       <p class="hint">Запас хода = остаток лимита ÷ средний валовый расход за 3 полных месяца (сен–ноя). Доход в запас хода не входит.</p>
       <p class="hint">Вложено + доход = потрачено + на счетах − долги: ${money(D.invested)} = ${money(D.spent)} + ${money(D.onAccounts)} − ${money(D.debts)}.</p>`,
    )

  // ── charts measured at render ─────────────────────────────────
  const axisY = (ticks, y, w, padL) =>
    ticks
      .map(
        (t) =>
          `<line x1="${padL}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${padL - 6}" y="${y(t) + 3}" text-anchor="end">${compact(t)}</text>`,
      )
      .join('')
  function monthlyChart(el) {
    const w = el.clientWidth,
      h = +(el.dataset.h || 250),
      padL = 56,
      padB = 22,
      top = 8
    const max = 700000,
      y = (v) => top + (1 - v / max) * (h - top - padB)
    const slot = (w - padL) / months.length,
      bw = Math.min(46, slot - 8)
    let s = axisY([0, 200000, 400000, 600000], y, w, padL)
    gross.forEach((v, i) => {
      const x = padL + i * slot + (slot - bw) / 2
      s += `<path d="M${x} ${y(0)} V${y(v) + 4} q0 -4 4 -4 H${x + bw - 4} q4 0 4 4 V${y(0)} Z" fill="var(--series-1)" opacity="${partial[i] ? 0.4 : 1}"/>`
      s += `<text x="${x + bw / 2}" y="${h - 6}" text-anchor="middle">${months[i]}${partial[i] ? '*' : ''}</text>`
    })
    const x0 = padL + 4 * slot,
      x1 = padL + 7 * slot
    s += `<line x1="${x0}" x2="${x1}" y1="${y(D.avg3)}" y2="${y(D.avg3)}" stroke="var(--series-ref)" stroke-width="2" stroke-dasharray="5 4"/>`
    s += `<text x="${x1 + 4}" y="${y(D.avg3) + 3}" style="fill:var(--ink-2)">${compact(D.avg3)}</text>`
    el.innerHTML = `<svg class="chart" width="${w}" height="${h}">${s}</svg>`
  }
  function waterline(el) {
    const w = el.clientWidth,
      h = +(el.dataset.h || 230),
      padL = 56,
      padB = 22,
      top = 8,
      padR = 8
    const min = -7000000,
      max = 7000000,
      y = (v) => top + (1 - (v - min) / (max - min)) * (h - top - padB)
    const x = (i) => padL + 10 + (i / (months.length - 1)) * (w - padL - padR - 20)
    let s = axisY([-6000000, -3000000, 0, 3000000, 6000000], y, w, padL)
    s += `<line x1="${padL}" x2="${w}" y1="${y(-D.limit)}" y2="${y(-D.limit)}" stroke="var(--neg)" stroke-width="1.5" stroke-dasharray="5 4"/>`
    s += `<text x="${w - padR}" y="${y(-D.limit) - 5}" text-anchor="end" style="fill:var(--neg)">−лимит</text>`
    let inv = ''
    D.investSteps.forEach((v, i) => (inv += i ? ` H${x(i)} V${y(v)}` : `M${x(0)} ${y(v)}`))
    s += `<path d="${inv}" fill="none" stroke="var(--series-2)" stroke-width="2"/>`
    const pts = D.cum.map((v, i) => `${x(i)} ${y(v)}`)
    s += `<path d="M${x(0)} ${y(0)} L${pts.join(' L')} V${y(0)} Z" fill="var(--series-1)" opacity="0.12"/>`
    s += `<path d="M${pts.join(' L')}" fill="none" stroke="var(--series-1)" stroke-width="2"/>`
    s += `<circle cx="${x(7)}" cy="${y(D.cum[7])}" r="3.5" fill="var(--series-1)"/>`
    months.forEach(
      (m, i) =>
        (s += `<text x="${x(i)}" y="${h - 6}" text-anchor="middle">${m}${partial[i] ? '*' : ''}</text>`),
    )
    el.innerHTML = `<svg class="chart" width="${w}" height="${h}">${s}</svg>`
  }
  const monthly = (span) =>
    panel(
      span,
      'Расход по месяцам',
      'валовый · * — неполный месяц · пунктир — среднее за сен–ноя',
      `<div data-chart="monthly"></div>`,
      `<div class="legend"><span><i style="background:var(--series-1)"></i>валовый расход</span><span><i class="dash" style="border-color:var(--series-ref)"></i>среднее</span></div>`,
    )
  const water = (span) =>
    panel(
      span,
      'Ватерлиния',
      'накопленный результат против взносов и −лимита',
      `<div data-chart="water"></div>`,
      `<div class="legend"><span><i class="ln" style="background:var(--series-1)"></i>доход − расход</span><span><i class="ln" style="background:var(--series-2)"></i>взносы</span><span><i class="dash" style="border-color:var(--neg)"></i>−лимит</span></div>`,
    )

  // ── overview page blocks ──────────────────────────────────────
  const accountsTable = (span) =>
    panel(
      span,
      'Счета',
      'остатки по проводкам · клик — операции счёта',
      `<table class="tbl"><thead><tr><th>Счёт</th><th class="num">В валюте счёта</th><th class="num">В рублях</th><th class="num">Доля</th></tr></thead><tbody>${D.accounts
        .map(
          (a) =>
            `<tr><td>${a.name}</td><td class="num">${money(a.native, a.cur, 'amt-s')}</td><td class="num">${money(a.rub, '₽', 'amt-s')}</td><td class="num muted">${pct(a.rub, D.onAccounts)}</td></tr>`,
        )
        .join(
          '',
        )}</tbody><tfoot><tr><td>Итого</td><td></td><td class="num">${money(D.onAccounts, '₽', 'amt-s')}</td><td></td></tr></tfoot></table>`,
    )
  const opsTable = (span) =>
    panel(
      span,
      'Последние операции',
      '5 из 214',
      `<table class="tbl"><thead><tr><th>Дата</th><th>Операция</th><th>Проект</th><th class="num">Сумма</th></tr></thead><tbody>${D.ops
        .map(
          (o) =>
            `<tr><td class="muted">${o.d}</td><td>${o.what}</td><td class="ink-2">${o.p}</td><td class="num">${o.v === 0 ? '<span class="amt amt-s none">перевод</span>' : money(o.v, '₽', 'amt-s')}</td></tr>`,
        )
        .join('')}</tbody></table>`,
      `<a class="link" href="#">все →</a>`,
    )
  const overviewTiles = () =>
    tile({
      span: 's3',
      lbl: 'На счетах сейчас',
      value: money(D.onAccounts, '₽', 'amt-xl'),
      notes: ['4 счёта · по курсам операций'],
      spark: spark(D.accountsSpark),
    }) +
    tile({
      span: 's3',
      lbl: 'Остаток лимита',
      value: money(D.limit - D.spent, '₽', 'amt-xl'),
      notes: [
        `${pct(D.limit - D.spent, D.limit)} из ${money(D.limit)}`,
        `<span class="neg">запас хода 4,3 мес.</span>`,
      ],
      spark: spark(
        D.cum.map((c) => D.limit + c),
        { ref: 0, color: '--series-1' },
      ),
    }) +
    tile({
      span: 's3',
      lbl: 'Потрачено в декабре',
      value: money(114800, '₽', 'amt-xl'),
      notes: ['за 9 дней · в ноябре 621 500 ₽'],
      spark: spark(D.gross, { bars: true }),
    }) +
    tile({
      span: 's3',
      lbl: 'К оплате за 30 дней',
      value: money(556000, '₽', 'amt-xl'),
      notes: ['5 заявок · 1 на согласовании'],
      spark: spark([120, 80, 210, 160, 300, 260, 410, 556], { color: '--series-2' }),
    })

  window.M = {
    D,
    PAGE,
    money,
    grp,
    pct,
    spark,
    tile,
    T,
    panel,
    seg,
    ranked,
    glass,
    projectBudgets,
    ahead,
    howCounted,
    monthly,
    water,
    accountsTable,
    opsTable,
    overviewTiles,
    css,
  }
  window.renderCharts = () => {
    document.querySelectorAll('[data-chart="monthly"]').forEach(monthlyChart)
    document.querySelectorAll('[data-chart="water"]').forEach(waterline)
  }
  window.mount = (html) => {
    document.getElementById('page').innerHTML = html
    document.fonts.ready.then(() => {
      window.renderCharts()
      document.body.dataset.ready = '1'
    })
  }
})()
