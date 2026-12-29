<script setup lang="ts">
import { useFormatCurrency } from '@/composable/formatters';
import { cn } from '@/lib/utils';
import { DEBT_STRATEGIES, type DebtStrategy } from '@bt/shared/types';
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { usePlanMonth } from '../utils/use-plan-month';
import type { ResolvedPlan } from '../utils/resolve-plan';

const props = defineProps<{ plan: ResolvedPlan }>();
const emit = defineEmits<{ select: [strategy: DebtStrategy] }>();

const { t } = useI18n();
const { formatBaseCurrency } = useFormatCurrency();
const { formatPlanMonth } = usePlanMonth();

const options = computed(() =>
  DEBT_STRATEGIES.map((strategy) => {
    const { monthsToPayoff, totalInterest } = props.plan.plans[strategy];
    return {
      strategy,
      debtFree: monthsToPayoff ? formatPlanMonth(monthsToPayoff) : t('debtPayoff.never'),
      interest: monthsToPayoff ? formatBaseCurrency(totalInterest) : '—',
    };
  }),
);

const comparison = computed(() => {
  const { plan, minimumsOnly } = props.plan;
  if (!plan.monthsToPayoff) return null;
  if (!minimumsOnly.monthsToPayoff) return t('debtPayoff.strategy.neverWithMinimums');
  const months = minimumsOnly.monthsToPayoff - plan.monthsToPayoff;
  if (months <= 0) return null;
  return t(
    'debtPayoff.strategy.saved',
    { count: months, amount: formatBaseCurrency(minimumsOnly.totalInterest - plan.totalInterest) },
    months,
  );
});
</script>

<template>
  <section class="@container/strategy">
    <h2 id="debt-strategy" class="mb-3 text-lg font-semibold">{{ $t('debtPayoff.strategy.title') }}</h2>
    <RadioGroupRoot
      :model-value="plan.strategy"
      aria-labelledby="debt-strategy"
      class="grid gap-3 @lg/strategy:grid-cols-2 @4xl/strategy:grid-cols-4"
      @update:model-value="emit('select', $event as DebtStrategy)"
    >
      <RadioGroupItem
        v-for="{ strategy, debtFree, interest } in options"
        :key="strategy"
        :value="strategy"
        :class="
          cn(
            'bg-card focus-visible:ring-ring/25 flex flex-col rounded-xl border p-4 text-left text-sm focus-visible:ring-[3px] focus-visible:outline-hidden',
            plan.strategy === strategy ? 'border-primary ring-primary ring-1' : 'hover:bg-hover cursor-pointer',
          )
        "
      >
        <span class="text-base font-medium">{{ $t(`debtPayoff.strategy.${strategy}.name`) }}</span>
        <span class="text-muted-foreground mt-0.5 mb-4 flex-1">
          {{ $t(`debtPayoff.strategy.${strategy}.description`) }}
        </span>
        <span class="flex justify-between gap-2">
          <span class="text-muted-foreground">{{ $t('debtPayoff.strategy.debtFree') }}</span>
          <span class="font-medium">{{ debtFree }}</span>
        </span>
        <span class="mt-1 flex justify-between gap-2">
          <span class="text-muted-foreground">{{ $t('debtPayoff.strategy.interest') }}</span>
          <span class="font-medium tabular-nums">{{ interest }}</span>
        </span>
      </RadioGroupItem>
    </RadioGroupRoot>
    <p v-if="comparison" class="text-success-text mt-3 text-sm font-medium">{{ comparison }}</p>
  </section>
</template>
