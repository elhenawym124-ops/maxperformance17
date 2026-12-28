import React from "react";

export function SettingsSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-3 border-t border-border/70 px-4 py-4 first:border-t-0 md:grid-cols-[190px_minmax(0,1fr)] md:gap-6">
      <h2 className="text-sm font-bold text-foreground">{title}</h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
