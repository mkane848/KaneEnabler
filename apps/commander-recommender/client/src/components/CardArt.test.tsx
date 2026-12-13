import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CardArt } from './CardArt';

const base = {
  name: 'Atraxa',
  imageUri: 'https://cards.scryfall.io/normal/front/a/b/x.jpg',
  artCropUri: 'https://cards.scryfall.io/art_crop/front/a/b/x.jpg',
  artist: 'Victor Adame Minguez',
};

describe('CardArt', () => {
  it('shows the art crop with the artist and copyright credited', () => {
    render(<CardArt card={base} className="commander-image" alt="Atraxa" />);
    expect(screen.getByRole('img', { name: 'Atraxa' })).toHaveAttribute('src', base.artCropUri);
    expect(
      screen.getByText('Art by Victor Adame Minguez · © Wizards of the Coast'),
    ).toBeInTheDocument();
  });

  it('shows the whole card, uncropped, when there is no art crop', () => {
    render(
      <CardArt card={{ ...base, artCropUri: null }} className="commander-image" alt="Atraxa" />,
    );
    const img = screen.getByRole('img', { name: 'Atraxa' });
    expect(img).toHaveAttribute('src', base.imageUri);
    expect(img).toHaveClass('is-whole-card');
    expect(screen.queryByText(/Wizards of the Coast/)).not.toBeInTheDocument();
  });

  it('renders nothing without any image', () => {
    const { container } = render(
      <CardArt card={{ ...base, artCropUri: null, imageUri: null }} className="x" alt="" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
