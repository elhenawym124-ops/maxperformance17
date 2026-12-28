import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Reviews from '../sections/Reviews';

vi.mock('../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({ theme: { id: 'hayah-modest-eg', direction: 'rtl' } }),
}));

const reviews = [{ name: 'ندي', quote: 'خامة ممتازة', rating: 5 }];

describe('Reviews cards small line', () => {
  it('makes no rating claim when the store has not set a line', () => {
    render(<Reviews section={{ variant: 'cards' }} settings={{ title: 'آراء', reviews }} />);
    expect(screen.getByText('آراء العملاء')).toBeInTheDocument();
    expect(screen.queryByText(/Trustpilot/)).not.toBeInTheDocument();
  });

  it('is hidden by an empty string', () => {
    render(<Reviews section={{ variant: 'cards' }} settings={{ title: 'آراء', eyebrow: '', reviews }} />);
    expect(screen.queryByText('آراء العملاء')).not.toBeInTheDocument();
    expect(screen.getByText('ندي')).toBeInTheDocument();
  });
});
