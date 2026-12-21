import React from "react";

const ROWS = Array.from({ length: 6 }, (_, i) => i);
const bar = "rounded bg-muted animate-pulse";

/** Placeholder table rows while the list loads. */
export const ReturnRequestsTableSkeleton: React.FC<{ columns: number }> = ({ columns }) => (
  <>
    {ROWS.map((row) => (
      <tr key={row} aria-hidden="true">
        {Array.from({ length: columns }, (_, col) => (
          <td key={col} className="px-4 py-3.5">
            <div className={`h-3 ${col === 0 ? "w-20" : "w-3/4"} ${bar}`} />
            {col < 2 && <div className={`mt-2 h-2.5 w-1/2 ${bar}`} />}
          </td>
        ))}
      </tr>
    ))}
  </>
);

/** Placeholder cards for the mobile list. */
export const ReturnRequestsCardSkeleton: React.FC = () => (
  <ul className="divide-y divide-border/60" aria-hidden="true">
    {ROWS.slice(0, 5).map((row) => (
      <li key={row} className="px-3 py-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className={`h-3 w-24 ${bar}`} />
          <div className={`h-2.5 w-16 ${bar}`} />
        </div>
        <div className={`h-3 w-2/3 ${bar}`} />
        <div className={`h-2.5 w-1/2 ${bar}`} />
      </li>
    ))}
  </ul>
);
