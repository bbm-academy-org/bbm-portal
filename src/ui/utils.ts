import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * The `/p` language's type scale (`--text-11` … `--text-26`, `theme.css`). Without
 * this tailwind-merge reads `text-12` as a colour, so `cn('text-12 text-ink-3')`
 * silently dropped the size and the text fell back to 14 px.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['11', '12', '13', '14', '16', '20', '22', '26', '28', '32'] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
