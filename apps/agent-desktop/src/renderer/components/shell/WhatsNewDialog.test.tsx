import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getReleaseNotesForVersion, shouldShowWhatsNew } from '@/lib/releaseNotes';
import { WhatsNewDialog } from './WhatsNewDialog';

describe('releaseNotes & WhatsNewDialog', () => {
  it('detects when a new app version has not been seen yet', () => {
    expect(shouldShowWhatsNew('3.6.0', null)).toBe(true);
    expect(shouldShowWhatsNew('3.6.0', '3.5.0')).toBe(true);
    expect(shouldShowWhatsNew('3.6.0', '3.6.0')).toBe(false);
    expect(shouldShowWhatsNew('', null)).toBe(false);
  });

  it('falls back gracefully for future unlisted versions', () => {
    const patch = getReleaseNotesForVersion('3.6.4');
    expect(patch.current.version).toBe('3.6.4');
    expect(patch.current.highlights.length).toBeGreaterThan(0);

    const future = getReleaseNotesForVersion('4.2.0');
    expect(future.current.version).toBe('4.2.0');
    expect(future.current.highlights.length).toBeGreaterThan(0);
    expect(future.previous.length).toBeGreaterThan(0);
  });

  it('renders current release highlights, expands previous versions, and calls onClose', () => {
    const onClose = vi.fn();
    render(<WhatsNewDialog open={true} version="3.6.0" onClose={onClose} />);

    expect(screen.getByText(/ما الجديد في الإصدار v3\.6\.0/)).toBeInTheDocument();
    expect(screen.getByText(/شاشة «ما الجديد» التلقائية بعد كل تحديث/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /سجل الإصدارات السابقة/ }));
    expect(screen.getByText('v3.5.0')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /رائع، ابدأ العمل/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
