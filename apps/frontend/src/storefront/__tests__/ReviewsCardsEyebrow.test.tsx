import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Reviews from '../sections/Reviews';

vi.mock('../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({ theme: { id: 'hayah-modest-eg', direction: 'rtl' } }),
}));

const reviews = [{ name: 'ندي', quote: 'خامة ممتازة', rating: 5 }];

describe('Reviews cards small line', () => {
  it('keeps the default line when the store has not set one', () => {
    render(<Reviews section={{ variant: 'cards' }} settings={{ title: 'آراء', reviews }} />);
    expect(screen.getByText(/Trustpilot/)).toBeInTheDocument();
  });

  it('is hidden by an empty string', () => {
    render(<Reviews section={{ variant: 'cards' }} settings={{ title: 'آراء', eyebrow: '', reviews }} />);
    expect(screen.queryByText(/Trustpilot/)).not.toBeInTheDocument();
    expect(screen.getByText('ندي')).toBeInTheDocument();
  });
});
