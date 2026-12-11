import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorFallback } from './ErrorFallback';
import css from './theme.css?raw';

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, `${selector} rule exists`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

describe('.mtg-card surface primitives', () => {
  it('builds the base card from platform tokens only', () => {
    const base = rule('.mtg-card');
    expect(base).toContain('var(--mtg-color-surface)');
    expect(base).toContain('var(--mtg-color-border)');
    expect(base).toContain('var(--mtg-radius-md)');
    expect(base).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it('raises with the shared card shadow', () => {
    const raised = rule('.mtg-card-raised');
    expect(raised).toContain('var(--mtg-color-surface-raised)');
    expect(raised).toContain('var(--mtg-shadow-card)');
  });

  it('parchment re-scopes ink, border and focus ring for its children', () => {
    const p = rule('.mtg-card-parchment');
    for (const token of [
      '--mtg-color-text:',
      '--mtg-color-text-muted:',
      '--mtg-color-border:',
      '--mtg-focus-ring-color:',
    ]) {
      expect(p).toContain(token);
    }
    expect(p).toContain('background: var(--mtg-color-parchment)');
  });

  it('the crash screen box is a raised card', () => {
    render(<ErrorFallback error={new Error('boom')} onRetry={() => {}} />);
    const box = screen.getByText('Something went wrong').parentElement;
    expect(box).toHaveClass('mtg-card', 'mtg-card-raised', 'mtg-error-box');
  });
});
