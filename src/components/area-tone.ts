import type { AreaId } from '../site.config';

/**
 * Each program area's colour on the calendar: raspberry for Women's Learning,
 * sage for Youth & Children, gold for Hikam Foundations. A session's tint is
 * the brand colour; its edge and its dot, which must be seen, are the deepened
 * cuts. Decoration only: the area is also in words.
 */
export const AREA_TONE: Record<AreaId, { chip: string; edge: string; dot: string }> = {
  'womens-learning': { chip: 'bg-raspberry/[0.07] hover:bg-raspberry/[0.13]', edge: 'border-l-raspberry', dot: 'bg-raspberry' },
  'youth-children': { chip: 'bg-sage/25 hover:bg-sage/40', edge: 'border-l-sage-deep', dot: 'bg-sage-deep' },
  'hikam-foundations': { chip: 'bg-gold/15 hover:bg-gold/25', edge: 'border-l-gold-deep', dot: 'bg-gold-deep' },
};
