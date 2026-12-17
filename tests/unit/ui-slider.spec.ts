import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement as h, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Slider, SliderInput, SliderReadout } from '@/ui/slider'

/**
 * The slider of the budget board — spec 746, «The slider» (issue #767). Its keys and
 * its words are what EARS-1010 asks of the control; the board around it is tested
 * with the board.
 */
afterEach(cleanup)

const onValueChange = vi.fn()
const onDrag = vi.fn()
const onDragCancel = vi.fn()

function Row({ start = 420n, reach = 780n }: { start?: bigint; reach?: bigint }) {
  const [value, setValue] = useState(start)
  return h(Slider, {
    label: 'Контент',
    valueText: `${value} ₽`,
    value,
    max: 1_200n,
    step: 10n,
    reach,
    onValueChange: (next: bigint) => {
      onValueChange(next)
      setValue(next)
    },
    onDrag,
    onDragCancel,
  })
}

function show(props: Parameters<typeof Row>[0] = {}) {
  onValueChange.mockClear()
  onDrag.mockClear()
  onDragCancel.mockClear()
  render(h(Row, props))
  return screen.getByRole('slider')
}

describe('the keys of the slider', () => {
  it.each([
    ['ArrowRight', 430n],
    ['ArrowUp', 430n],
    ['ArrowLeft', 410n],
    ['ArrowDown', 410n],
    ['PageUp', 520n],
    ['PageDown', 320n],
    ['Home', 0n],
    ['End', 780n],
  ])('%s sets %s, and it is one finished change', (key, value) => {
    const slider = show()
    fireEvent.keyDown(slider, { key })
    expect(onValueChange.mock.calls).toEqual([[value]])
    expect(onDrag).not.toHaveBeenCalled()
  })

  it('moves exactly one step from an amount that is off the grid', () => {
    const slider = show({ start: 423n })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(onValueChange).toHaveBeenCalledWith(433n)
  })

  it('stops at the reach and at zero, and then says nothing', () => {
    const slider = show({ start: 775n })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(onValueChange.mock.calls).toEqual([[780n]])
    cleanup()
    fireEvent.keyDown(show({ start: 4n }), { key: 'PageDown' })
    expect(onValueChange.mock.calls).toEqual([[0n]])
  })

  it('leaves other keys and shortcuts to the browser', () => {
    const slider = show()
    expect(fireEvent.keyDown(slider, { key: 'Tab' })).toBe(true)
    expect(fireEvent.keyDown(slider, { key: 'ArrowLeft', altKey: true })).toBe(true)
    expect(onValueChange).not.toHaveBeenCalled()
  })

  it('keeps amounts exact beyond what a float holds', () => {
    const start = 2n ** 60n + 1n
    const change = vi.fn()
    render(
      h(Slider, {
        label: 'X',
        valueText: 'X',
        value: start,
        max: 2n ** 61n,
        step: 100n,
        reach: 2n ** 61n,
        onValueChange: change,
      }),
    )
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' })
    expect(change).toHaveBeenCalledWith(start + 100n)
  })
})

describe('the track of the slider', () => {
  /** The track is 1,200 pixels wide, one for each unit. */
  function press(slider: HTMLElement, clientX: number, more: number[] = [], end = 'pointerup') {
    const root = slider.closest<HTMLElement>('[data-slot="slider"]')!
    root.getBoundingClientRect = () => ({ left: 0, width: 1_200, top: 0, height: 28 }) as DOMRect
    Object.assign(root, {
      setPointerCapture: () => {},
      hasPointerCapture: () => true,
      releasePointerCapture: () => {},
    })
    const at = (type: string, x: number) =>
      act(() => {
        root.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x }))
      })
    at('pointerdown', clientX)
    for (const x of more) at('pointermove', x)
    at(end, more.at(-1) ?? clientX)
  }

  it('a click sets the nearest step', () => {
    press(show(), 604)
    expect(onValueChange.mock.calls).toEqual([[600n]])
  })

  it('counts along the way of the thumb, so a press on a thumb at an end leaves it there', () => {
    const size = (element: HTMLElement) =>
      element.dataset.slot === 'slider' ? 1_200 : element.dataset.slot === 'slider-thumb' ? 18 : 0
    const width = vi
      .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return size(this)
      })
    try {
      press(show({ start: 0n }), 9)
      expect(onValueChange).not.toHaveBeenCalled()
      cleanup()
      press(show({ start: 0n, reach: 1_200n }), 1_191)
      expect(onValueChange.mock.calls).toEqual([[1_200n]])
    } finally {
      width.mockRestore()
    }
  })

  describe('a thumb in hand', () => {
    /** The way of the thumb is 1,200 pixels: the thumb at 425 stands at 434 of the root. */
    const hold = (slider: HTMLElement, from: number, to: number[]) => {
      const root = slider.closest<HTMLElement>('[data-slot="slider"]')!
      root.getBoundingClientRect = () => ({ left: 0, width: 1_218, top: 0, height: 28 }) as DOMRect
      for (const target of [root, slider]) {
        Object.assign(target, {
          setPointerCapture: () => {},
          hasPointerCapture: () => true,
          releasePointerCapture: () => {},
        })
      }
      const at = (type: string, clientX: number) =>
        act(() => {
          slider.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX }))
        })
      at('pointerdown', from)
      for (const x of to) at('pointermove', x)
      at('pointerup', to.at(-1) ?? from)
    }
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
        this: HTMLElement,
      ) {
        return { slider: 1_218, 'slider-thumb': 18 }[this.dataset.slot ?? ''] ?? 0
      })
    })
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('held off its centre it stays until the pointer really moves, then goes with it', () => {
      hold(show({ start: 425n }), 441, [442, 440])
      expect(onValueChange).not.toHaveBeenCalled()
      cleanup()
      hold(show({ start: 425n }), 441, [442, 471])
      expect(onValueChange.mock.calls).toEqual([[455n]])
    })

    // The touch area of the thumb goes 8 pixels past it, so near an end it leaves the track.
    it.each([
      ['left', 5n, -3],
      ['left, to the pixel', 5n, 0],
      ['right', 1_195n, 1_220],
      ['right, to the pixel', 1_195n, 1_218],
    ])('a tap on its outer edge at the %s end moves nothing', (_end, start, x) => {
      hold(show({ start, reach: 1_200n }), x, [x + 1, x - 1])
      expect(onValueChange).not.toHaveBeenCalled()
    })

    it.each([
      ['left', 5n, -8, -2, 15n],
      ['right', 1_195n, 1_226, 1_220, 1_185n],
    ])(
      'taken past the %s end and pulled inwards it goes with the pointer, never to that end',
      (_end, start, from, to, expected) => {
        hold(show({ start, reach: 1_200n }), from, [to])
        expect(onValueChange.mock.calls).toEqual([[expected]])
      },
    )

    it('dragged past an end it goes to that end, however near to it it was taken', () => {
      hold(show({ start: 5n }), 1, [-2, -9])
      expect(onValueChange.mock.calls).toEqual([[0n]])
      cleanup()
      hold(show({ start: 1_195n, reach: 1_200n }), 1_217, [1_221, 1_230])
      expect(onValueChange.mock.calls).toEqual([[1_200n]])
    })
  })

  it('a drag stops at the reach and is one change, made when the pointer is let go', () => {
    press(show({ reach: 785n }), 503, [704, 900, 1_100])
    expect(onDrag.mock.calls).toEqual([
      [500n, 503n],
      [700n, 704n],
      [785n, 785n],
    ])
    expect(onValueChange.mock.calls).toEqual([[785n]])
  })

  it('a drag back to where it began, or one taken from the hand, changes nothing', () => {
    press(show(), 600, [420])
    expect(onValueChange).not.toHaveBeenCalled()
    expect(onDragCancel).toHaveBeenCalledOnce()
    cleanup()
    const slider = show()
    const rendered = slider.closest('[data-slot="slider"]')!.outerHTML
    press(slider, 600, [700], 'pointercancel')
    expect(onValueChange).not.toHaveBeenCalled()
    expect(onDragCancel).toHaveBeenCalledOnce()
    expect(slider.closest('[data-slot="slider"]')!.outerHTML).toBe(rendered)
  })

  it('a press that makes a field enter its text counts with the value and reach after it', () => {
    function Pair() {
      const [free, setFree] = useState(360n)
      return h(
        'div',
        null,
        h(SliderInput, { label: 'Поле', value: '0', onCommit: (typed) => setFree(BigInt(typed)) }),
        h(Slider, {
          label: 'Контент',
          valueText: '420 ₽',
          value: 420n,
          max: 1_200n,
          step: 10n,
          reach: 420n + free,
          onValueChange,
        }),
      )
    }
    onValueChange.mockClear()
    render(h(Pair))
    const field = screen.getByRole('textbox')
    act(() => field.focus())
    fireEvent.change(field, { target: { value: '260' } })
    press(screen.getByRole('slider'), 740)
    expect(onValueChange.mock.calls).toEqual([[680n]])
    const reach = document.querySelector<HTMLElement>('[data-slot="slider-reach"]')!
    expect(parseFloat(reach.style.width)).toBeCloseTo(680 / 12, 2)
  })

  it('shows how far the source reaches, and a mark', () => {
    const { container } = render(
      h(Slider, {
        label: 'Контент',
        valueText: '300 ₽',
        value: 300n,
        max: 1_200n,
        step: 10n,
        reach: 900n,
        mark: { value: 600n, title: 'Потрачено и обещано' },
        onValueChange,
      }),
    )
    const part = (slot: string) => container.querySelector<HTMLElement>(`[data-slot="${slot}"]`)!
    expect(part('slider-range').style).toMatchObject({ left: '0%', right: '75%' })
    expect(part('slider-reach').style.width).toBe('75%')
    expect(part('slider-mark').style.left).toBe('50%')
    expect(part('slider-mark').title).toBe('Потрачено и обещано')
  })
})

describe('the slider for a reader who may not set it', () => {
  function readout(value: bigint, max: bigint) {
    const { container } = render(h(SliderReadout, { value, max }))
    return container.querySelector<HTMLElement>('[data-slot="slider-readout"]')!
  }
  const filled = (track: HTMLElement) =>
    track.querySelector<HTMLElement>('[data-slot="slider-range"]')!.style.width

  it('fills the track to the share of the whole scale', () => {
    expect(filled(readout(300n, 1_200n))).toBe('25%')
    cleanup()
    expect(filled(readout(1_200n, 1_200n))).toBe('100%')
    cleanup()
    expect(filled(readout(0n, 0n))).toBe('0%')
  })

  it('is no control and is hidden from a screen reader: the amount stands beside it as text', () => {
    const track = readout(300n, 1_200n)
    expect(track.getAttribute('aria-hidden')).toBe('true')
    expect(screen.queryByRole('slider', { hidden: true })).toBeNull()
    expect(track.querySelector('[tabindex], button, input')).toBeNull()
  })
})

describe('what the slider announces', () => {
  it('names the article and says the amount and the share, not a bare number', () => {
    const slider = show()
    expect(slider.getAttribute('aria-label')).toBe('Контент')
    expect(slider.getAttribute('aria-valuetext')).toBe('420 ₽')
    expect(slider.getAttribute('aria-valuemin')).toBe('0')
    expect(slider.getAttribute('aria-valuemax')).toBe('1200')
  })

  it('without a total there is nothing to set, and it cannot be focused', () => {
    render(
      h(Slider, {
        label: 'X',
        valueText: '0',
        value: 0n,
        max: 0n,
        step: 1n,
        reach: 0n,
        onValueChange,
      }),
    )
    expect(screen.getByRole('slider').hasAttribute('tabindex')).toBe(false)
  })
})

describe('the field beside the slider', () => {
  const onCommit = vi.fn<(typed: string) => void>()
  const onGiveUp = vi.fn()
  beforeEach(() => {
    onCommit.mockReset()
    onGiveUp.mockReset()
  })
  const element = (refused?: string) =>
    h(SliderInput, {
      label: 'Контент, сумма',
      value: '420 000',
      refused,
      suffix: '₽',
      onCommit,
      onGiveUp,
    })
  const input = () => screen.getByRole<HTMLInputElement>('textbox')

  it('hands over what was typed on Enter or on leaving, once', () => {
    render(element())
    fireEvent.change(input(), { target: { value: '430 000' } })
    fireEvent.keyDown(input(), { key: 'Enter' })
    fireEvent.blur(input())
    expect(onCommit.mock.calls).toEqual([['430 000']])
    expect(input().value).toBe('420 000')
  })

  it('shows a refused text as an error only while its owner keeps it', () => {
    const { rerender } = render(element('9 000 000'))
    expect(input().value).toBe('9 000 000')
    expect(input().getAttribute('aria-invalid')).toBe('true')
    rerender(element())
    expect(input().value).toBe('420 000')
    expect(input().getAttribute('aria-invalid')).toBeNull()
  })

  it('leaving a refused text says nothing again; Enter asks again; Escape gives it up', () => {
    render(element('9 000 000'))
    fireEvent.blur(input())
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(onCommit.mock.calls).toEqual([['9 000 000']])
    expect(onGiveUp).not.toHaveBeenCalled()
    fireEvent.keyDown(input(), { key: 'Escape' })
    expect(onGiveUp).toHaveBeenCalledTimes(1)
  })

  it('a field nobody typed in changes nothing', () => {
    render(element())
    fireEvent.blur(input())
    expect(onCommit).not.toHaveBeenCalled()
  })
})
