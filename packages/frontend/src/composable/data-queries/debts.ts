import { getCreditCards, getDebtPlanInputs, upsertCreditCard } from '@/api/debts';
import { VUE_QUERY_CACHE_KEYS } from '@/common/const';
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';

export const useCreditCards = () =>
  useQuery({ queryKey: VUE_QUERY_CACHE_KEYS.creditCardsList, queryFn: getCreditCards });

export const useDebtPlanInputs = () =>
  useQuery({ queryKey: VUE_QUERY_CACHE_KEYS.debtPlanInputs, queryFn: getDebtPlanInputs });

export const useUpsertCreditCard = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: upsertCreditCard,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: VUE_QUERY_CACHE_KEYS.creditCardsList });
      queryClient.invalidateQueries({ queryKey: VUE_QUERY_CACHE_KEYS.debtPlanInputs });
    },
  });
};
