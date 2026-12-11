import type { ReactNode } from 'react';

export interface StatusProps {
  /**
   * `error` is announced immediately, `pending` politely, `empty` not at all —
   * the role follows from the kind so a call site can't pick the look and
   * forget the announcement.
   */
  kind: 'error' | 'empty' | 'pending';
  children: ReactNode;
  className?: string;
}

const ROLE = { error: 'alert', pending: 'status', empty: undefined } as const;

/** Inline feedback line for a load, a failure or an empty result. */
export function Status({ kind, children, className }: StatusProps) {
  return (
    <p
      className={['mtg-status', `mtg-status-${kind}`, className].filter(Boolean).join(' ')}
      role={ROLE[kind]}
    >
      {children}
    </p>
  );
}
