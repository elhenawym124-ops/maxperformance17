import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KnowledgeMapView } from './KnowledgeMapView';

const mockToggle = vi.fn().mockResolvedValue({ success: true });

vi.mock('@/lib/desktopTransport', () => ({
  bridge: () => ({
    knowledge: {
      listLearned: vi.fn().mockResolvedValue({
        success: true,
        rules: [{ id: 'r1', ruleTitle: 'سياسة الاسترجاع', ruleInstructions: 'خلال 14 يوم', enabled: true }],
      }),
      listAll: vi.fn().mockResolvedValue({
        success: true,
        questions: [{ id: 'q1', company_id: 'c1', customer_question: 'هل الشحن مجاني؟', status: 'answered', merchant_answer: 'فوق 500 جنيه' }],
        missing: [],
      }),
      listConflicts: vi.fn().mockResolvedValue({ success: true, conflicts: [] }),
      toggleLearned: mockToggle,
    },
    control: {
      listAutomatic: vi.fn().mockResolvedValue({ success: true, policies: [], rules: [], missing: [] }),
    },
  }),
}));

describe('KnowledgeMapView', () => {
  it('loads and renders the company hub, agents, and learned rules with interactive inspection', async () => {
    const onOpenAgent = vi.fn();
    render(
      <KnowledgeMapView
        companyName="سوفي"
        agents={[{ id: 'a1', name: 'وكيل المبيعات', role: 'sales' }]}
        onOpenAgent={onOpenAgent}
        onOpenAgentHub={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByRole('img', { name: /خريطة تفاعلية/ })).toBeInTheDocument());
    expect(screen.getByText('سياسة الاسترجاع')).toBeInTheDocument();

    fireEvent.click(screen.getByText('سياسة الاسترجاع'));
    expect(screen.getByText('خلال 14 يوم')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: /تفعيل قاعدة سياسة الاسترجاع/ }));
    await waitFor(() => expect(mockToggle).toHaveBeenCalledWith('r1', false));
  });
});
