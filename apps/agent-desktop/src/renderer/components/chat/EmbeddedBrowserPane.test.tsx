import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmbeddedBrowserPane } from './EmbeddedBrowserPane';

describe('EmbeddedBrowserPane', () => {
  afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('shows graceful fallback when desktop browser embed bridge is unavailable', () => {
    render(<EmbeddedBrowserPane onAttachToChat={vi.fn()} />);
    expect(screen.getByText(/يعمل داخل تطبيق سطح المكتب فقط/)).toBeInTheDocument();
  });

  it('loads isolated client partition and supports Annotate & Pin sending notes to chat', async () => {
    const getEmbedPartition = vi.fn().mockResolvedValue({
      success: true,
      profileId: 'default',
      partition: 'persist:maxp-test-default',
    });
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      browser: {
        getEmbedPartition,
        captureGuest: vi.fn().mockResolvedValue({ success: true, dataUrl: 'data:image/jpeg;base64,abc' }),
      },
    };
    const onAttachToChat = vi.fn();
    render(<EmbeddedBrowserPane serverUrl="https://maxp.online" onAttachToChat={onAttachToChat} />);

    await waitFor(() => expect(getEmbedPartition).toHaveBeenCalledWith('default'));

    fireEvent.click(screen.getByRole('button', { name: /تأشير للوكيل/ }));
    const overlay = screen.getByRole('region', { name: 'طبقة التأشير على الصفحة' });
    fireEvent.click(overlay, { clientX: 120, clientY: 160 });

    const noteInput = screen.getByLabelText('ملاحظة الدبوس');
    fireEvent.change(noteInput, { target: { value: 'غيّر سعر هذا المنتج' } });
    fireEvent.submit(noteInput.closest('form')!);

    await waitFor(() =>
      expect(onAttachToChat).toHaveBeenCalledWith(
        expect.objectContaining({
          note: 'غيّر سعر هذا المنتج',
          url: 'https://maxp.online',
        }),
      ),
    );
  });
});
