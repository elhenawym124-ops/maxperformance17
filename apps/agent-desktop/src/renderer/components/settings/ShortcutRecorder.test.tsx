import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { eventToAccelerator, ShortcutRecorder } from './ShortcutRecorder';

describe('ShortcutRecorder', () => {
  it('converts keyboard combinations to Electron accelerators and ignores bare keys', () => {
    expect(eventToAccelerator(new KeyboardEvent('keydown', { key: ' ', code: 'Space', ctrlKey: true, shiftKey: true }))).toBe(
      'Control+Shift+Space',
    );
    expect(eventToAccelerator(new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ', altKey: true }))).toBe('Alt+Q');
    expect(eventToAccelerator(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA' }))).toBeNull();
  });

  it('records a pressed shortcut combo and invokes onSave', () => {
    const onSave = vi.fn();
    render(<ShortcutRecorder value="Alt+Space" onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل اختصار النافذة العائمة' }));
    expect(screen.getByText(/اضغط الاختصار المطلوب/)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k', code: 'KeyK', ctrlKey: true, altKey: true });
    expect(onSave).toHaveBeenCalledWith('Control+Alt+K');
  });
});
