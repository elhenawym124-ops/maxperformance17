/** Years offered in the attendance reports: up to the current one, so a new year appears by itself. */
export const reportYears = (): number[] =>
  Array.from({ length: new Date().getFullYear() - 2022 }, (_, i) => 2023 + i);

/** Downloads rows as a CSV that Excel opens with Arabic intact. */
export const downloadCsv = (
  fileName: string,
  rows: Array<Array<string | number>>,
): void => {
  const csv = rows
    .map((row) =>
      row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(","),
    )
    .join("\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};
