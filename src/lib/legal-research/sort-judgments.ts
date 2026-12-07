/**
 * Shared client-side sorting helper for legal judgments across
 * Public Judgments, Admin Legal Library, AI Research, and Personal Library pages.
 */

export type JudgmentSortOption =
  | 'relevance'
  | 'newest_decision'
  | 'oldest_decision'
  | 'recently_added'
  | 'title_asc'
  | 'title_desc'
  | 'citation_asc';

export interface SortableJudgment {
  title?: string | null;
  title_en?: string | null;
  citation?: string | null;
  judgment_date?: string | null;
  published_date?: string | null;
  created_at?: string | null;
  relevance_score?: number | null;
}

function toTimestamp(val?: string | null): number {
  if (!val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

function decisionTimestamp(item: SortableJudgment): number {
  return (
    toTimestamp(item.judgment_date) ||
    toTimestamp(item.published_date) ||
    toTimestamp(item.created_at)
  );
}

/**
 * Returns a new sorted array without mutating the input array.
 */
export function sortJudgments<T extends SortableJudgment>(
  items: readonly T[],
  sortBy: JudgmentSortOption
): T[] {
  const copy = [...items];

  if (sortBy === 'relevance') {
    return copy.sort((a, b) => (b.relevance_score ?? 0) - (a.relevance_score ?? 0));
  }

  return copy.sort((a, b) => {
    switch (sortBy) {
      case 'newest_decision':
        return decisionTimestamp(b) - decisionTimestamp(a);
      case 'oldest_decision':
        return decisionTimestamp(a) - decisionTimestamp(b);
      case 'recently_added':
        return (
          (toTimestamp(b.created_at) || decisionTimestamp(b)) -
          (toTimestamp(a.created_at) || decisionTimestamp(a))
        );
      case 'title_asc':
        return (a.title || a.title_en || '').localeCompare(b.title || b.title_en || '', undefined, { sensitivity: 'base' });
      case 'title_desc':
        return (b.title || b.title_en || '').localeCompare(a.title || a.title_en || '', undefined, { sensitivity: 'base' });
      case 'citation_asc':
        return (a.citation || '').localeCompare(b.citation || '', undefined, {
          numeric: true,
          sensitivity: 'base'
        });
      default:
        return 0;
    }
  });
}
