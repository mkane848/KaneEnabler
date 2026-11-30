import type { ReactNode } from 'react';

export interface SiteFooterProps {
  /** App-specific line, rendered above the shared attribution. */
  children?: ReactNode;
  /** Replaces the Magic attribution, for a tool whose card data isn't Scryfall's. */
  attribution?: ReactNode;
  /** The app's About trigger, shown with its version on the footer's last line. */
  about?: ReactNode;
  /** The app's own version (package.json, via __APP_VERSION__). */
  version?: string;
  className?: string;
}

/**
 * The line every app closes with. The Scryfall and Wizards attributions are
 * the same obligation on every tool, so they live here rather than being
 * retyped (and drifting) per app — time-counters carried its copy as inline
 * styles on a bare <footer>, which is how the two ended up looking nothing
 * alike. Anything an individual app needs to add goes in `children`.
 */
export function SiteFooter({ children, attribution, about, version, className }: SiteFooterProps) {
  return (
    <footer className={['mtg-footer', className].filter(Boolean).join(' ')}>
      {children}
      {attribution ?? (
        <p>Card data via Scryfall. Magic: The Gathering is © Wizards of the Coast.</p>
      )}
      {(about || version) && (
        <p className="mtg-footer-meta">
          {about}
          {version && <span className="mtg-footer-version">v{version}</span>}
        </p>
      )}
    </footer>
  );
}
