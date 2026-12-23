const CYCLE_LABELS: Record<string, string> = {
  monthly: 'شهري',
  yearly: 'سنوي',
  one_time: 'دفعة واحدة',
};

/** The API stores product metadata as a JSON string, so parse it before reading the cycle. */
export function packageCycleLabel(metadata: unknown): string {
  let meta = metadata;
  if (typeof meta === 'string') {
    try {
      meta = JSON.parse(meta);
    } catch {
      return '-';
    }
  }
  return CYCLE_LABELS[(meta as { cycle?: string } | null | undefined)?.cycle ?? ''] ?? '-';
}
