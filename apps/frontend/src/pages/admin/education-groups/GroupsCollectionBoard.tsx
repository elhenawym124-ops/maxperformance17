import type { CollectionBoardSummary } from "./types";

export interface GroupsCollectionBoardProps {
  isEn: boolean;
  showCollectionBoard: boolean;
  collectionBoard: CollectionBoardSummary | null;
  boardLoading: boolean;
}

export function GroupsCollectionBoard({
  isEn,
  showCollectionBoard,
  collectionBoard,
  boardLoading,
}: GroupsCollectionBoardProps) {
  return (
    <>
      {/* Monthly collection board */}
      {showCollectionBoard && (
        <div className="bg-card border border-border/70 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border/70">
            <div className="text-xs font-bold text-foreground">
              {isEn ? "Monthly collection board" : "لوحة التحصيل الشهري"}
            </div>
            {collectionBoard && (
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground overflow-x-auto scrollbar-none">
                <span>
                  {isEn ? "Expected" : "المتوقع"}:{" "}
                  <span className="font-mono tabular-nums text-foreground">{collectionBoard.totals.expectedMonthly.toLocaleString()}</span>
                </span>
                <span>
                  {isEn ? "Collected" : "المحصّل"}:{" "}
                  <span className="font-mono tabular-nums text-success">{collectionBoard.totals.collectedThisMonth.toLocaleString()}</span>
                </span>
                <span>
                  {isEn ? "Due students" : "مستحقين"}:{" "}
                  <span className="font-mono tabular-nums text-warning">{collectionBoard.totals.dueMembers}</span>
                </span>
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-xs">
              <thead>
                <tr className="border-b border-border/70 bg-muted/40 text-muted-foreground">
                  <th className={`py-2 px-3 font-semibold ${isEn ? "text-left" : "text-right"}`}>{isEn ? "Group" : "المجموعة"}</th>
                  <th className="py-2 px-3 font-semibold">{isEn ? "Fee" : "الرسوم"}</th>
                  <th className="py-2 px-3 font-semibold">{isEn ? "Active" : "منتظم"}</th>
                  <th className="py-2 px-3 font-semibold">{isEn ? "Covered" : "مغطى"}</th>
                  <th className="py-2 px-3 font-semibold">{isEn ? "Due" : "مستحق"}</th>
                  <th className="py-2 px-3 font-semibold">{isEn ? "Collected this month" : "محصّل الشهر"}</th>
                  <th className="py-2 px-3 font-semibold">{isEn ? "Expected" : "المتوقع"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {boardLoading && !collectionBoard && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-muted-foreground">
                      {isEn ? "Loading..." : "جاري التحميل..."}
                    </td>
                  </tr>
                )}
                {(collectionBoard?.groups || []).map((row) => (
                  <tr key={row.groupId} className={row.dueMembers > 0 ? "bg-warning/5" : ""}>
                    <td className={`py-2 px-3 font-semibold text-foreground ${isEn ? "text-left" : "text-right"}`}>
                      {row.name}
                      {row.dueMembers > 0 && (
                        <span className="ms-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-warning/15 text-warning font-bold">
                          {isEn ? `${row.dueMembers} due` : `${row.dueMembers} مستحق`}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-center font-mono tabular-nums text-muted-foreground">
                      {row.feeAmount.toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-center font-mono tabular-nums">{row.activeMembers}</td>
                    <td className="py-2 px-3 text-center font-mono tabular-nums text-success">{row.coveredMembers}</td>
                    <td className={`py-2 px-3 text-center font-mono tabular-nums ${row.dueMembers > 0 ? "text-warning font-bold" : "text-muted-foreground"}`}>
                      {row.dueMembers}
                    </td>
                    <td className="py-2 px-3 text-center font-mono tabular-nums text-foreground">
                      {row.collectedThisMonth.toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-center font-mono tabular-nums text-muted-foreground">
                      {row.expectedMonthly.toLocaleString()}
                    </td>
                  </tr>
                ))}
                {collectionBoard && collectionBoard.groups.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-muted-foreground">
                      {isEn ? "No groups yet" : "لا توجد مجموعات"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
