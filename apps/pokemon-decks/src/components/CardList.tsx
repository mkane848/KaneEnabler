import { useState, type ReactNode } from 'react';

// A long collection can yield thousands of rows. Keep hidden preview
// triggers out of the DOM until the user actually opens a list.
export function CardList({
  title,
  children,
}: {
  title: string;
  children: ReactNode | (() => ReactNode);
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <details className="deck-list" onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>{title}</summary>
      {expanded && (typeof children === 'function' ? children() : children)}
    </details>
  );
}
