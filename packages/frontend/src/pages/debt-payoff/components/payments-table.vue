<script setup lang="ts">
import AccountLogo from '@/components/common/account-logo.vue';
import HintIcon from '@/components/common/hint-icon.vue';
import { Button } from '@/components/lib/ui/button';
import { Switch } from '@/components/lib/ui/switch';
import { useFormatCurrency } from '@/composable/formatters';
import { useAccountsStore } from '@/stores';
import { ArrowDownIcon, ArrowUpIcon } from '@lucide/vue';
import { sumBy } from 'lodash-es';
import { storeToRefs } from 'pinia';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import type { PlanRow, ResolvedPlan } from '../utils/resolve-plan';
import { usePlanMonth } from '../utils/use-plan-month';

const props = defineProps<{ plan: ResolvedPlan }>();
const emit = defineEmits<{
  toggle: [params: { accountId: string; isIncluded: boolean }];
  move: [params: { accountId: string; by: -1 | 1 }];
}>();

const { t } = useI18n();
const { formatBaseCurrency } = useFormatCurrency();
const { formatPlanMonth } = usePlanMonth();
const { accountsRecord } = storeToRefs(useAccountsStore());

const isCustom = computed(() => props.plan.strategy === 'custom');
const includedCount = computed(() => props.plan.rows.filter(({ isIncluded }) => isIncluded).length);
const totals = computed(() => ({
  balance: sumBy(props.plan.rows, ({ debt }) => debt.balance),
  minimum: sumBy(props.plan.rows, 'minimum'),
  extra: sumBy(props.plan.rows, 'extra'),
}));

const nameOf = ({ debt }: PlanRow) => accountsRecord.value[debt.accountId]?.name ?? '';
const paidOff = ({ payoffMonth }: PlanRow) => (payoffMonth ? formatPlanMonth(payoffMonth) : t('debtPayoff.never'));
</script>

<template>
  <section>
    <h2 class="mb-3 text-lg font-semibold">{{ $t('debtPayoff.payments.title') }}</h2>
    <div class="bg-card overflow-x-auto rounded-xl border">
      <table class="w-full min-w-3xl text-sm">
        <thead class="bg-table-header text-muted-foreground">
          <tr class="[&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium [&>th]:whitespace-nowrap">
            <th class="text-left">{{ $t('debtPayoff.payments.debt') }}</th>
            <th class="text-right">{{ $t('debtPayoff.payments.balance') }}</th>
            <th class="text-right">{{ $t('debtPayoff.payments.apr') }}</th>
            <th class="text-right">{{ $t('debtPayoff.payments.minimum') }}</th>
            <th class="text-right">{{ $t('debtPayoff.payments.extra') }}</th>
            <th class="text-right">{{ $t('debtPayoff.payments.total') }}</th>
            <th class="text-right">{{ $t('debtPayoff.payments.paidOff') }}</th>
            <th>
              <span class="flex items-center justify-end gap-1.5">
                {{ $t('debtPayoff.payments.include') }}
                <HintIcon :content="$t('debtPayoff.payments.includeHint')" />
              </span>
            </th>
          </tr>
        </thead>
        <tbody class="divide-border divide-y">
          <tr
            v-for="(row, index) in plan.rows"
            :key="row.debt.accountId"
            class="[&>td]:px-4 [&>td]:py-3 [&>td]:text-right [&>td]:tabular-nums"
          >
            <td class="text-left!">
              <div class="flex items-center gap-3">
                <span v-if="isCustom" class="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    :disabled="!row.isIncluded || index === 0"
                    :aria-label="$t('debtPayoff.payments.moveUp', { name: nameOf(row) })"
                    @click="emit('move', { accountId: row.debt.accountId, by: -1 })"
                  >
                    <ArrowUpIcon class="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    :disabled="!row.isIncluded || index === includedCount - 1"
                    :aria-label="$t('debtPayoff.payments.moveDown', { name: nameOf(row) })"
                    @click="emit('move', { accountId: row.debt.accountId, by: 1 })"
                  >
                    <ArrowDownIcon class="size-4" />
                  </Button>
                </span>
                <AccountLogo
                  v-if="accountsRecord[row.debt.accountId]"
                  :account="accountsRecord[row.debt.accountId]!"
                  class="size-8 shrink-0"
                />
                <span class="max-w-48 truncate font-medium">{{ nameOf(row) }}</span>
              </div>
            </td>
            <td>{{ formatBaseCurrency(row.debt.balance) }}</td>
            <td>{{ row.debt.apr }}%</td>
            <td>{{ formatBaseCurrency(row.minimum) }}</td>
            <td :class="row.extra > 0 ? 'text-success-text font-semibold' : 'text-muted-foreground'">
              {{ row.extra > 0 ? formatBaseCurrency(row.extra) : '—' }}
            </td>
            <td class="font-medium">{{ formatBaseCurrency(row.minimum + row.extra) }}</td>
            <td class="whitespace-nowrap">{{ paidOff(row) }}</td>
            <td>
              <Switch
                :model-value="row.isIncluded"
                :aria-label="$t('debtPayoff.payments.includeDebt', { name: nameOf(row) })"
                @update:model-value="emit('toggle', { accountId: row.debt.accountId, isIncluded: $event })"
              />
            </td>
          </tr>
        </tbody>
        <tfoot class="border-t font-semibold">
          <tr class="[&>td]:px-4 [&>td]:py-3 [&>td]:text-right [&>td]:tabular-nums">
            <td class="text-left!">{{ $t('debtPayoff.payments.totals') }}</td>
            <td>{{ formatBaseCurrency(totals.balance) }}</td>
            <td />
            <td>{{ formatBaseCurrency(totals.minimum) }}</td>
            <td>{{ formatBaseCurrency(totals.extra) }}</td>
            <td>{{ formatBaseCurrency(totals.minimum + totals.extra) }}</td>
            <td />
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  </section>
</template>
