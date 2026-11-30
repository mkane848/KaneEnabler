import { useState } from 'react';
import { PROFILE_HREF } from '@mtg/ui';
import { useAuth } from './useAuth';
import { AuthDialog } from './AuthDialog';

/**
 * Signed out (or Supabase isn't configured for this deployment): a Sign in
 * trigger. Signed in: a link to the profile page (apps/home's /profile) and a
 * Sign out button — the account menu is how every tool reaches the profile,
 * since the nav itself only lists tools. The email rides along as the link's
 * tooltip rather than taking nav width. One
 * Supabase project backs every app on the platform, so signing in here
 * signs you in everywhere — this used to be three near-identical copies
 * (one per app's own `components/`), each with its own classNames; now
 * there's one implementation, styled via the --mtg-* platform tokens each
 * app's own tokens.css/App.css/index.css defines, so it re-themes per app
 * without per-app overrides (see NavBar.tsx in @mtg/ui for the same
 * reasoning).
 */
export function AccountMenu() {
  const { user, loading, configured, signOut } = useAuth();
  const [dialogOpen, setDialogOpen] = useState(false);

  if (!configured || loading) return null;

  if (!user) {
    return (
      <>
        <button
          type="button"
          className="mtg-account-menu-trigger"
          onClick={() => setDialogOpen(true)}
        >
          Sign in
        </button>
        {dialogOpen && <AuthDialog onClose={() => setDialogOpen(false)} />}
      </>
    );
  }

  return (
    <div className="mtg-account-menu">
      <a className="mtg-account-menu-trigger" href={PROFILE_HREF} title={user.email ?? undefined}>
        Profile
      </a>
      <button type="button" className="mtg-account-menu-trigger" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}
