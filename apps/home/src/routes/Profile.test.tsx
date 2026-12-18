import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardPreference, ComboPreference } from '@mtg/profile';
import Profile from './Profile';
import type { ResolvedCard } from '../api/cards';

const useAuth = vi.fn();
const useCardPreferences = vi.fn();
const useComboPreferences = vi.fn();
const useResolvedCards = vi.fn();
const setCardPreference = vi.fn();
const removeCardPreference = vi.fn();
const removeComboPreference = vi.fn();
const usePtcgCardPreferences = vi.fn();
const removePtcgCardPreference = vi.fn();
const hasSavedSession = vi.fn();

vi.mock('@mtg/profile', () => ({
  hasSavedSession: () => hasSavedSession(),
  useAuth: () => useAuth(),
  useCardPreferences: () => useCardPreferences(),
  useComboPreferences: () => useComboPreferences(),
  useSetCardPreference: () => ({ mutate: setCardPreference }),
  useRemoveCardPreference: () => ({ mutate: removeCardPreference }),
  useRemoveComboPreference: () => ({ mutate: removeComboPreference }),
  usePtcgCardPreferences: () => usePtcgCardPreferences(),
  useRemovePtcgCardPreference: () => ({ mutate: removePtcgCardPreference }),
  AuthDialog: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog">
      <h2>Sign in</h2>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  ),
}));

vi.mock('../hooks/useResolvedCards', () => ({
  useResolvedCards: () => useResolvedCards(),
}));

const CARD_PREFERENCE: CardPreference = {
  id: 'pref-1',
  userId: 'user-1',
  oracleId: 'oracle-sol-ring',
  sentiment: 'like',
  tags: [],
  note: null,
  createdAt: '2026-01-01T00:00:00Z',
};

const RESOLVED_CARD: ResolvedCard = {
  oracleId: 'oracle-sol-ring',
  name: 'Sol Ring',
  imageUri: 'https://example.com/sol-ring.jpg',
  backImageUri: null,
  backName: null,
  typeLine: 'Artifact',
  scryfallUri: null,
  isCommanderEligible: false,
};

const COMBO_PREFERENCE: ComboPreference = {
  id: 'combo-1',
  userId: 'user-1',
  comboKey: 'key-1',
  sentiment: 'like',
  spellbookId: null,
  snapshot: {
    cards: ['Thassa', 'Consuming Aberration'],
    produces: ['Infinite mill'],
    description: 'Mill your opponents out.',
    permalink: 'https://commanderspellbook.com/combo/abc',
  },
  fetchedAt: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  useCardPreferences.mockReturnValue({ data: [] });
  useComboPreferences.mockReturnValue({ data: [] });
  usePtcgCardPreferences.mockReturnValue({ data: [] });
  useResolvedCards.mockReturnValue({ data: [], isLoading: false, isError: false, error: null });
  hasSavedSession.mockReturnValue(false);
});

describe('Profile', () => {
  it('shows a message when profiles are not configured for this deployment', () => {
    useAuth.mockReturnValue({ user: null, loading: false, configured: false });
    render(<Profile />);
    expect(screen.getByText(/configured for this deployment/i)).toBeInTheDocument();
  });

  it('keeps the page frame and title, and nothing else, while the session check is in flight', () => {
    useAuth.mockReturnValue({ user: null, loading: true, configured: true });
    render(<Profile />);
    // The <main> holds the footer at the bottom of the screen until the check resolves.
    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('heading', { level: 1, name: 'Your profile' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
  });

  it('makes the frame a screen tall during the check when a session is saved', () => {
    useAuth.mockReturnValue({ user: null, loading: true, configured: true });
    hasSavedSession.mockReturnValue(true);
    render(<Profile />);
    // The signed-in page is taller than the screen, so the footer waits below it.
    expect(screen.getByRole('main')).toHaveClass('profile-main-tall');
  });

  it('keeps the frame short during the check when no session is saved', () => {
    useAuth.mockReturnValue({ user: null, loading: true, configured: true });
    render(<Profile />);
    expect(screen.getByRole('main')).not.toHaveClass('profile-main-tall');
  });

  it('draws no section until all three saved lists have arrived', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    useCardPreferences.mockReturnValue({ data: [CARD_PREFERENCE], isPending: false });
    usePtcgCardPreferences.mockReturnValue({ data: undefined, isPending: true });
    render(<Profile />);

    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('main')).toHaveClass('profile-main-tall');
    expect(screen.getByText(/loading your saved cards/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Liked cards' })).not.toBeInTheDocument();
    expect(screen.queryByText('Nothing favourited yet.')).not.toBeInTheDocument();
  });

  it('shows each saved card as loading, not as its id, while card details load', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    useCardPreferences.mockReturnValue({ data: [CARD_PREFERENCE] });
    useResolvedCards.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    render(<Profile />);

    expect(screen.getByText('Loading card…')).toBeInTheDocument();
    expect(screen.queryByText('oracle-sol-ring')).not.toBeInTheDocument();
    // Still announced, but out of the layout so nothing below it moves when it goes.
    expect(screen.getByText('Loading card details…')).toHaveClass('mtg-visually-hidden');
  });

  it('prompts to sign in when signed out, and opens the auth dialog', () => {
    useAuth.mockReturnValue({ user: null, loading: false, configured: true });
    render(<Profile />);
    expect(screen.getByText(/sign in to see the cards/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in →' }));
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('shows empty states for every section when signed in with no preferences', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    render(<Profile />);

    expect(screen.getByText(/like a card in the recommender/i)).toBeInTheDocument();
    expect(screen.getByText('Nothing disliked yet.')).toBeInTheDocument();
    expect(screen.getByText('Nothing favourited yet.')).toBeInTheDocument();
    expect(screen.getByText('None marked yet.')).toBeInTheDocument();
    expect(screen.getByText(/like a deck’s Pokémon/)).toBeInTheDocument();
  });

  it('lists liked and disliked Pokémon cards by name, each removable', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    const pokemon = (cardName: string, sentiment: 'like' | 'dislike') => ({
      id: cardName,
      userId: 'user-1',
      cardName,
      sentiment,
      tags: [],
      note: null,
      createdAt: '2026-11-30T00:00:00Z',
    });
    usePtcgCardPreferences.mockReturnValue({
      data: [pokemon('Iono', 'like'), pokemon('Gengar ex', 'like'), pokemon('Lugia V', 'dislike')],
    });
    render(<Profile />);

    const liked = screen.getByRole('heading', { name: 'Pokémon cards you like' }).parentElement!; // the heading sits in its section
    expect(
      Array.from(liked.querySelectorAll('.profile-card-name')).map((n) => n.textContent),
    ).toEqual(['Gengar ex', 'Iono']);
    const disliked = screen.getByRole('heading', {
      name: 'Pokémon cards you dislike',
    }).parentElement!; // as above
    expect(disliked).toHaveTextContent('Lugia V');

    fireEvent.click(screen.getByRole('button', { name: 'Remove Lugia V' }));
    expect(removePtcgCardPreference).toHaveBeenCalledWith({
      userId: 'user-1',
      cardName: 'Lugia V',
    });
  });

  it('renders a liked card with its resolved name and a remove control', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    useCardPreferences.mockReturnValue({ data: [CARD_PREFERENCE] });
    useResolvedCards.mockReturnValue({
      data: [RESOLVED_CARD],
      isLoading: false,
      isError: false,
      error: null,
    });

    render(<Profile />);
    expect(screen.getByText('Sol Ring')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(removeCardPreference).toHaveBeenCalledWith({
      userId: 'user-1',
      oracleId: 'oracle-sol-ring',
    });
  });

  it('toggles the jank tag while preserving the note', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    useCardPreferences.mockReturnValue({
      data: [{ ...CARD_PREFERENCE, note: 'Draws a lot of removal' }],
    });
    useResolvedCards.mockReturnValue({
      data: [RESOLVED_CARD],
      isLoading: false,
      isError: false,
      error: null,
    });

    render(<Profile />);
    fireEvent.click(screen.getByRole('button', { name: /mark as favourite jank card/i }));

    expect(setCardPreference).toHaveBeenCalledWith({
      userId: 'user-1',
      input: {
        oracleId: 'oracle-sol-ring',
        sentiment: 'like',
        tags: ['jank'],
        note: 'Draws a lot of removal',
      },
    });
  });

  it('saves an edited note on blur', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    useCardPreferences.mockReturnValue({ data: [CARD_PREFERENCE] });
    useResolvedCards.mockReturnValue({
      data: [RESOLVED_CARD],
      isLoading: false,
      isError: false,
      error: null,
    });

    render(<Profile />);
    const note = screen.getByLabelText('Note for Sol Ring');
    fireEvent.change(note, { target: { value: 'Auto-include in every deck' } });
    fireEvent.blur(note);

    expect(setCardPreference).toHaveBeenCalledWith({
      userId: 'user-1',
      input: {
        oracleId: 'oracle-sol-ring',
        sentiment: 'like',
        tags: [],
        note: 'Auto-include in every deck',
      },
    });
  });

  it('marks a commander-eligible liked card with a badge', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    useCardPreferences.mockReturnValue({ data: [CARD_PREFERENCE] });
    useResolvedCards.mockReturnValue({
      data: [{ ...RESOLVED_CARD, isCommanderEligible: true }],
      isLoading: false,
      isError: false,
      error: null,
    });

    render(<Profile />);
    expect(screen.getByText('Commander')).toBeInTheDocument();
  });

  it('renders a favourited combo from its stored snapshot', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    useComboPreferences.mockReturnValue({ data: [COMBO_PREFERENCE] });

    render(<Profile />);
    expect(screen.getByText('Thassa + Consuming Aberration')).toBeInTheDocument();
    expect(screen.getByText('Infinite mill')).toBeInTheDocument();
    expect(screen.getByText('Mill your opponents out.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view on commander spellbook/i })).toHaveAttribute(
      'href',
      'https://commanderspellbook.com/combo/abc',
    );
  });

  it('never renders a combo permalink with a non-https scheme, since snapshot is unvalidated jsonb', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    useComboPreferences.mockReturnValue({
      data: [
        {
          ...COMBO_PREFERENCE,
          snapshot: { ...COMBO_PREFERENCE.snapshot, permalink: 'javascript:alert(1)' },
        },
      ],
    });

    render(<Profile />);
    expect(screen.queryByRole('link', { name: /view on commander spellbook/i })).toBeNull();
  });

  it('surfaces a card-lookup error', () => {
    useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
    useCardPreferences.mockReturnValue({ data: [CARD_PREFERENCE] });
    useResolvedCards.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error('Could not reach the server.'),
    });

    render(<Profile />);
    expect(screen.getByText('Could not reach the server.')).toBeInTheDocument();
  });

  describe('card lenses', () => {
    // A liked, jank-tagged commander belongs to all three lenses at once —
    // the exact overlap that made seven stacked lists the wrong shape.
    const JANK_COMMANDER = {
      ...CARD_PREFERENCE,
      id: 'pref-2',
      oracleId: 'oracle-kenrith',
      tags: ['jank'],
    };
    const KENRITH: ResolvedCard = {
      ...RESOLVED_CARD,
      oracleId: 'oracle-kenrith',
      name: 'Kenrith, the Returned King',
      isCommanderEligible: true,
    };
    const DISLIKED_COMMANDER = {
      ...CARD_PREFERENCE,
      id: 'pref-3',
      oracleId: 'oracle-golos',
      sentiment: 'dislike' as const,
    };
    const GOLOS: ResolvedCard = {
      ...RESOLVED_CARD,
      oracleId: 'oracle-golos',
      name: 'Golos, Tireless Pilgrim',
      isCommanderEligible: true,
    };

    beforeEach(() => {
      useAuth.mockReturnValue({ user: { id: 'user-1' }, loading: false, configured: true });
      useCardPreferences.mockReturnValue({
        data: [CARD_PREFERENCE, JANK_COMMANDER, DISLIKED_COMMANDER],
      });
      useResolvedCards.mockReturnValue({
        data: [RESOLVED_CARD, KENRITH, GOLOS],
        isLoading: false,
        isError: false,
        error: null,
      });
    });

    it('shows every saved card under the default lens, each exactly once', () => {
      render(<Profile />);
      expect(screen.getByRole('heading', { name: 'Liked cards' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Disliked cards' })).toBeInTheDocument();
      expect(screen.getAllByText('Kenrith, the Returned King')).toHaveLength(1);
      expect(screen.getByText('Sol Ring')).toBeInTheDocument();
      expect(screen.getByText('Golos, Tireless Pilgrim')).toBeInTheDocument();
    });

    it('counts each lens across both sentiments', () => {
      render(<Profile />);
      // 3 saved cards; 2 are commander-eligible; 1 is tagged jank.
      expect(screen.getByRole('button', { name: /Everything/ })).toHaveTextContent('3');
      expect(screen.getByRole('button', { name: /Commanders/ })).toHaveTextContent('2');
      expect(screen.getByRole('button', { name: /Jank/ })).toHaveTextContent('1');
    });

    it('narrows to commanders, splitting them by sentiment', () => {
      render(<Profile />);
      fireEvent.click(screen.getByRole('button', { name: /Commanders/ }));

      expect(screen.getByRole('heading', { name: 'Favourite commanders' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Disliked commanders' })).toBeInTheDocument();
      expect(screen.getByText('Kenrith, the Returned King')).toBeInTheDocument();
      expect(screen.getByText('Golos, Tireless Pilgrim')).toBeInTheDocument();
      // Sol Ring is liked but not commander-eligible.
      expect(screen.queryByText('Sol Ring')).toBeNull();
    });

    it('narrows to jank by tag, not by sentiment or eligibility', () => {
      render(<Profile />);
      fireEvent.click(screen.getByRole('button', { name: /Jank/ }));

      expect(screen.getByRole('heading', { name: 'Favourite jank cards' })).toBeInTheDocument();
      expect(screen.getByText('Kenrith, the Returned King')).toBeInTheDocument();
      expect(screen.queryByText('Sol Ring')).toBeNull();
      expect(screen.queryByText('Golos, Tireless Pilgrim')).toBeNull();
    });

    it('marks the active lens for assistive tech', () => {
      render(<Profile />);
      expect(screen.getByRole('button', { name: /Everything/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      fireEvent.click(screen.getByRole('button', { name: /Jank/ }));
      expect(screen.getByRole('button', { name: /Jank/ })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: /Everything/ })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });

    it('keeps the combo sections outside the card lens', () => {
      useComboPreferences.mockReturnValue({ data: [COMBO_PREFERENCE] });
      render(<Profile />);
      fireEvent.click(screen.getByRole('button', { name: /Commanders/ }));
      expect(screen.getByText('Thassa + Consuming Aberration')).toBeInTheDocument();
    });
  });
});
