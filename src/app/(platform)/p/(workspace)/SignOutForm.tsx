import { signOut } from '@/auth'
import { Button } from '@/ui/button'

/**
 * «Выйти» — the one sign-out of the workspace, in the top bar or at the bottom of
 * a module's own sidebar (#703). Back to `/p`, which is gated — so the visible
 * end of a sign-out is the sign-in screen, not a 404 on a path this host does not
 * serve (ADR-003 §3(a) admits `/p`, `/p/*` and `/api/auth/*`).
 */
export function SignOutForm({ className }: { className?: string }) {
  return (
    <form
      className={className}
      action={async () => {
        'use server'
        await signOut({ redirectTo: '/p' })
      }}
    >
      <Button type="submit" variant="ghost" size="sm">
        Выйти
      </Button>
    </form>
  )
}
