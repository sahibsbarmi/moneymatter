<script setup lang="ts">
import { useFormatCurrency } from '@/composable/formatters';
import type { CreditCardApiResponse } from '@bt/shared/types';
import { sumBy } from 'lodash-es';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{ cards: CreditCardApiResponse[] }>();

const { t } = useI18n();
const { formatBaseCurrency } = useFormatCurrency();

const items = computed(() => {
  const withLimit = props.cards.filter(({ creditLimit }) => creditLimit > 0);
  const limit = sumBy(withLimit, ({ ref }) => ref.creditLimit);
  const used = sumBy(withLimit, ({ ref }) => ref.owed);
  const total = (key: 'owed' | 'statementRemaining' | 'minimumRemaining') =>
    formatBaseCurrency(sumBy(props.cards, ({ ref }) => ref[key]));

  return [
    { label: t('creditCards.summary.owed'), value: total('owed') },
    { label: t('creditCards.summary.utilization'), value: limit > 0 ? `${Math.round((used / limit) * 100)}%` : '—' },
    { label: t('creditCards.summary.statementsDue'), value: total('statementRemaining') },
    { label: t('creditCards.summary.minimumsDue'), value: total('minimumRemaining') },
  ];
});
</script>

<template>
  <div class="bg-card @container/cards-summary rounded-xl border">
    <dl
      class="divide-border grid grid-cols-1 divide-y px-4 @2xl/cards-summary:grid-cols-4 @2xl/cards-summary:divide-y-0 @2xl/cards-summary:py-4"
    >
      <div
        v-for="item in items"
        :key="item.label"
        class="flex items-baseline justify-between gap-3 py-3 @2xl/cards-summary:block @2xl/cards-summary:py-0"
      >
        <dt class="text-muted-foreground text-sm">{{ item.label }}</dt>
        <dd class="text-lg font-semibold tabular-nums @2xl/cards-summary:mt-1 @2xl/cards-summary:text-2xl">
          {{ item.value }}
        </dd>
      </div>
    </dl>
  </div>
</template>
