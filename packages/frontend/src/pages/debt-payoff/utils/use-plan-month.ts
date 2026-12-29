import { useDateLocale } from '@/composable/use-date-locale';
import { addMonths, startOfMonth } from 'date-fns';

export const usePlanMonth = () => {
  const { format } = useDateLocale();
  /** Name of a plan month; 1 is the current one. */
  const formatPlanMonth = (month: number) => format(addMonths(startOfMonth(new Date()), month - 1), 'MMM yyyy');
  return { formatPlanMonth };
};
