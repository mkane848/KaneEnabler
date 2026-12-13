import { useEffect, useState } from 'react';

/**
 * True once `active` has stayed true for `ms` — used to say "the free
 * instance is waking up" rather than leave a spinner looking like a hang.
 * The flag is cleared in the effect's cleanup, so it drops the moment
 * `active` goes false and a later request starts from not-slow again.
 */
export function useSlowAfter(active: boolean, ms = 4000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), ms);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [active, ms]);
  return active && slow;
}
