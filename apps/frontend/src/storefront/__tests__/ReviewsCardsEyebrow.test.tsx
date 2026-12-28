import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Reviews from '../sections/Reviews';

vi.mock('../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({ theme: { id: 'hayah-modest-eg', direction: 'rtl' } }),
}));

const reviews = [{ name: 'ندي', quote: 'خامة ممتازة', rating: 5 }];

describe('Reviews cards small line', () => {
  it('uses the default line without naming a rating', () => {
    const { container } = render(
      <Reviews section={{ variant: 'cards' }} settings={{ title: 'آراء', reviews }} />,
    );
    expect(screen.getByText('آراء العملاء')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Trustpilot|4\.6/);
  });

  it('is hidden by an empty string', () => {
    render(<Reviews section={{ variant: 'cards' }} settings={{ title: 'آراء', eyebrow: '', reviews }} />);
    expect(screen.queryByText('آراء العملاء')).not.toBeInTheDocument();
    expect(screen.getByText('ندي')).toBeInTheDocument();
  });

  it("shows the merchant's own eyebrow as written", () => {
    render(
      <Reviews
        section={{ variant: 'cards' }}
        settings={{ title: 'آراء', eyebrow: 'كلام من التاجر', reviews }}
      />,
    );
    expect(screen.getByText('كلام من التاجر')).toBeInTheDocument();
  });
});
