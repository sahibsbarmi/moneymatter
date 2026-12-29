<script setup lang="ts">
import { Button } from '@/components/lib/ui/button';
import { useFormatCurrency } from '@/composable/formatters';
import { useAccountsStore } from '@/stores';
import { sumBy } from 'lodash-es';
import { storeToRefs } from 'pinia';
import { computed, ref } from 'vue';

import type { ResolvedPlan } from '../utils/resolve-plan';
import { usePlanMonth } from '../utils/use-plan-month';

const COLLAPSED_MONTHS = 12;

const props = defineProps<{ plan: ResolvedPlan }>();

const { formatBaseCurrency } = useFormatCurrency();
const { formatPlanMonth } = usePlanMonth();
const { accountsRecord } = storeToRefs(useAccountsStore());

const showAll = ref(false);
const months = computed(() => {
  const all = props.plan.plan.months;
  return (showAll.value ? all : all.slice(0, COLLAPSED_MONTHS)).map((payments, index) => ({
    label: formatPlanMonth(index + 1),
    extraTo: payments
      .filter(({ extra }) => extra > 0)
      .map(({ accountId }) => accountsRecord.value[accountId]?.name ?? '')
      .join(', '),
    payment: sumBy(payments, ({ minimum, extra }) => minimum + extra),
    interest: sumBy(payments, 'interest'),
    balance: sumBy(payments, 'balance'),
  }));
});
</script>

<template>
  <section>
    <h2 class="mb-3 text-lg font-semibold">{{ $t('debtPayoff.schedule.title') }}</h2>
    <div class="bg-card overflow-x-auto rounded-xl border">
      <table class="w-full min-w-xl text-sm">
        <thead class="bg-table-header text-muted-foreground">
          <tr class="[&>th]:px-4 [&>th]:py-2.5 [&>th]:text-right [&>th]:font-medium [&>th]:whitespace-nowrap">
            <th class="text-left!">{{ $t('debtPayoff.schedule.month') }}</th>
            <th class="text-left!">{{ $t('debtPayoff.schedule.extraTo') }}</th>
            <th>{{ $t('debtPayoff.schedule.payment') }}</th>
            <th>{{ $t('debtPayoff.schedule.interest') }}</th>
            <th>{{ $t('debtPayoff.schedule.balance') }}</th>
          </tr>
        </thead>
        <tbody class="divide-border divide-y">
          <tr
            v-for="month in months"
            :key="month.label"
            class="[&>td]:px-4 [&>td]:py-2.5 [&>td]:text-right [&>td]:tabular-nums"
          >
            <td class="text-left! whitespace-nowrap">{{ month.label }}</td>
            <td class="text-left!">{{ month.extraTo || '—' }}</td>
            <td>{{ formatBaseCurrency(month.payment) }}</td>
            <td>{{ formatBaseCurrency(month.interest) }}</td>
            <td class="font-medium">{{ formatBaseCurrency(month.balance) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Button
      v-if="!showAll && plan.plan.months.length > COLLAPSED_MONTHS"
      class="mt-3"
      variant="ghost"
      @click="showAll = true"
    >
      {{ $t('debtPayoff.schedule.showAll', { count: plan.plan.months.length }) }}
    </Button>
  </section>
</template>
