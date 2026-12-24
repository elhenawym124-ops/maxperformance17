import React from 'react';
import { Button } from '@/components/ui/button';

/** Keeps one broken screen from blanking the whole window. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex h-full flex-1 flex-col items-center justify-center gap-3 bg-background text-center">
        <h2 className="text-sm font-semibold text-foreground">تعذر عرض هذه الشاشة</h2>
        <Button size="sm" onClick={() => window.location.reload()}>
          إعادة التحميل
        </Button>
      </div>
    );
  }
}
