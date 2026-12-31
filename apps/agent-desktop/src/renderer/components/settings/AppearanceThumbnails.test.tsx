import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LayoutModeThumbnails, SidebarDensityThumbnails, ThemeThumbnails } from './AppearanceThumbnails';

describe('AppearanceThumbnails', () => {
  it('renders visual theme cards and invokes onChange', () => {
    const onChange = vi.fn();
    render(<ThemeThumbnails value="light" onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'فاتح' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'داكن' }));
    expect(onChange).toHaveBeenCalledWith('dark');
  });

  it('renders sidebar density and layout mode visual cards', () => {
    const onDensity = vi.fn();
    const onMode = vi.fn();
    render(
      <>
        <SidebarDensityThumbnails value="default" onChange={onDensity} />
        <LayoutModeThumbnails value="pro" onChange={onMode} />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'مدمج' }));
    expect(onDensity).toHaveBeenCalledWith('compact');
    fireEvent.click(screen.getByRole('button', { name: 'بسيط' }));
    expect(onMode).toHaveBeenCalledWith('simple');
  });
});
