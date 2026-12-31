export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 border-b border-line-subdued px-4 py-3 last:border-b-0">
          <div className="skeleton h-3 w-10 shrink-0 rounded" />
          <div className="min-w-0 flex-1">
            <div className="skeleton h-3" style={{ width: `${38 + ((index * 17) % 34)}%` }} />
          </div>
          <div className="skeleton h-5 w-16 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}
