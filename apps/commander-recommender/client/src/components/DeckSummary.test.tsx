import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DeckFunctionGroupDTO, SupportingCardDTO } from '../types';
import { DeckSummary } from './DeckSummary';

function card(name: string): SupportingCardDTO {
  return {
    name,
    quantity: 1,
    typeLine: 'Artifact',
    isGameChanger: false,
    manaValue: 2,
    manaCost: '{2}',
    imageUri: null,
    backImageUri: null,
    backName: null,
    scryfallUri: null,
  };
}

const functions: DeckFunctionGroupDTO[] = [
  {
    group: 'ramp',
    label: 'Ramp',
    count: 2,
    functions: [
      { key: 'manaRock', label: 'Mana rocks', cards: [card('Arcane Signet'), card('Sol Ring')] },
    ],
  },
  { group: 'massDisruption', label: 'Mass disruption', count: 0, functions: [] },
];

describe('DeckSummary — what the cards do', () => {
  it('shows job counts even when the list forms no theme', () => {
    render(<DeckSummary deck={{ themes: [], functions }} />);
    expect(screen.getByText('What the cards do')).toBeTruthy();
    expect(screen.getByText('Ramp')).toBeTruthy();
    expect(screen.getByText('2 cards')).toBeTruthy();
    expect(screen.getByText('Mana rocks · 2')).toBeTruthy();
    // An empty group is kept: "no board wipes" is itself worth seeing.
    expect(screen.getByText('Mass disruption')).toBeTruthy();
    expect(screen.getByText('None in this list.')).toBeTruthy();
  });

  it('renders nothing for a response from an older server with no themes', () => {
    const { container } = render(<DeckSummary deck={{ themes: [] }} />);
    expect(container.innerHTML).toBe('');
  });
});
