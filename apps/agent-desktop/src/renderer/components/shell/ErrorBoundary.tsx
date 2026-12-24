import React from 'react';
import { Button } from '@/components/ui/button';
import { ShellHeader } from './ShellHeader';

/** Keeps one broken screen from blanking the whole window. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex h-full flex-1 flex-col bg-surface">
        <ShellHeader />
        <div role="alert" className="m-auto space-y-4 text-center">
          <h2 className="text-lg font-semibold text-foreground">تعذر عرض هذه الشاشة</h2>
          <Button size="md" onClick={() => window.location.reload()}>
            إعادة التحميل
          </Button>
        </div>
      </div>
    );
  }
}
