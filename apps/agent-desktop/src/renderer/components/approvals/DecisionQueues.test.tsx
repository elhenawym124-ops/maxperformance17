import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AgentConflictItem, KnowledgeQuestionItem, LearnedRuleItem } from '@shared/contract';
import { KnowledgeQuestionsQueue, LearningAndConflictsQueue } from './DecisionQueues';

describe('DecisionQueues (v2.8.0)', () => {
  it('renders multi-company customer questions and submits an answer or rejects', async () => {
    const onAnswer = vi.fn(async () => true);
    const onReject = vi.fn(async () => true);
    const questions: KnowledgeQuestionItem[] = [
      {
        id: 'q1',
        company_id: 'comp-2',
        companyName: 'متجر سوان',
        channel: 'whatsapp',
        customer_question: 'هل متاح استبدال المقاس خلال أسبوع؟',
        status: 'pending',
      },
    ];

    render(
      <KnowledgeQuestionsQueue
        questions={questions}
        missing={[]}
        loading={false}
        onAnswer={onAnswer}
        onReject={onReject}
      />,
    );

    expect(screen.getByText('هل متاح استبدال المقاس خلال أسبوع؟')).toBeInTheDocument();
    expect(screen.getByText(/متجر سوان/)).toBeInTheDocument();

    const input = screen.getByLabelText('الإجابة على سؤال العميل');
    fireEvent.change(input, { target: { value: 'نعم، الاستبدال متاح خلال 14 يومًا' } });
    fireEvent.click(screen.getByRole('button', { name: /إرسال وتدريب/ }));

    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(questions[0], 'نعم، الاستبدال متاح خلال 14 يومًا'));

    fireEvent.click(screen.getByRole('button', { name: 'تجاهل السؤال' }));
    await waitFor(() => expect(onReject).toHaveBeenCalledWith(questions[0]));
  });

  it('lets the merchant approve/reject Hermes learned rules and resolve conflicts', async () => {
    const onDecideLearned = vi.fn(async () => {});
    const onResolveConflict = vi.fn(async () => {});
    const pendingLearned: LearnedRuleItem[] = [
      {
        id: 'r1',
        category: 'pricing',
        ruleTitle: 'تأكيد مصاريف الشحن',
        ruleInstructions: 'اذكر مصاريف الشحن قبل تأكيد الأوردر.',
        enabled: true,
        status: 'pending',
      },
    ];
    const conflicts: AgentConflictItem[] = [
      {
        id: 'c1',
        title: 'تعارض سعر منتج',
        description: 'السعر في المعرفة يختلف عن الكتالوج',
        status: 'open',
      },
    ];

    render(
      <LearningAndConflictsQueue
        pendingLearned={pendingLearned}
        conflicts={conflicts}
        loading={false}
        onDecideLearned={onDecideLearned}
        onResolveConflict={onResolveConflict}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /اعتماد وتفعيل/ }));
    await waitFor(() => expect(onDecideLearned).toHaveBeenCalledWith(pendingLearned[0], true));

    fireEvent.click(screen.getByRole('button', { name: /تم الحل/ }));
    await waitFor(() => expect(onResolveConflict).toHaveBeenCalledWith(conflicts[0]));
  });
});
