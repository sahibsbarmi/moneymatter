<script setup lang="ts">
import PageWrapper from '@/components/common/page-wrapper.vue';
import { Button } from '@/components/lib/ui/button';
import { Callout } from '@/components/lib/ui/callout';
import { useDebtPlanInputs } from '@/composable/data-queries/debts';
import { useUserSettings } from '@/composable/data-queries/user-settings';
import { ROUTES_NAMES } from '@/routes/constants';
import { useAccountsStore } from '@/stores';
import type { DebtPlanSettings } from '@bt/shared/types';
import { CircleCheckIcon } from '@lucide/vue';
import { storeToRefs } from 'pinia';
import { computed, ref } from 'vue';

import CashFlowCard from './components/cash-flow-card.vue';
import PaymentsTable from './components/payments-table.vue';
import ScheduleTable from './components/schedule-table.vue';
import StrategyPicker from './components/strategy-picker.vue';
import { resolvePlan } from './utils/resolve-plan';

const { data: inputs, error, refetch } = useDebtPlanInputs();
const { data: userSettings, patchAsync } = useUserSettings();
const { accountsRecord, isAccountsFetched } = storeToRefs(useAccountsStore());

// Applied at once and kept until the save lands, so the figures follow each edit.
const unsaved = ref<DebtPlanSettings>({});
const settings = computed<DebtPlanSettings>(() => ({ ...userSettings.value?.debtPlan, ...unsaved.value }));

const update = async (patch: DebtPlanSettings) => {
  unsaved.value = { ...unsaved.value, ...patch };
  try {
    await patchAsync({ debtPlan: patch });
  } catch {
    // `patchAsync` already told the user; the stored values come back below.
  }
  const rest = { ...unsaved.value };
  for (const key of Object.keys(patch) as (keyof DebtPlanSettings)[]) {
    // A newer edit of the same field is still being saved.
    if (rest[key] === patch[key]) delete rest[key];
  }
  unsaved.value = rest;
};

const plan = computed(() =>
  inputs.value && userSettings.value && isAccountsFetched.value
    ? resolvePlan({ inputs: inputs.value, settings: settings.value })
    : null,
);

const toggle = ({ accountId, isIncluded }: { accountId: string; isIncluded: boolean }) => {
  const excluded = plan.value!.rows.filter((row) => !row.isIncluded).map(({ debt }) => debt.accountId as string);
  update({
    excludedAccountIds: isIncluded ? excluded.filter((id) => id !== accountId) : [...excluded, accountId],
  });
};

const move = ({ accountId, by }: { accountId: string; by: -1 | 1 }) => {
  const order = plan.value!.rows.filter((row) => row.isIncluded).map(({ debt }) => debt.accountId as string);
  const from = order.indexOf(accountId);
  [order[from], order[from + by]] = [order[from + by]!, order[from]!];
  update({ customOrder: order });
};

const incomplete = computed(() =>
  (inputs.value?.incomplete ?? []).flatMap(({ accountId, kind }) => {
    const account = accountsRecord.value[accountId];
    if (!account) return [];
    const to =
      kind === 'card'
        ? { name: ROUTES_NAMES.creditCards }
        : { name: ROUTES_NAMES.loanDetail, params: { id: accountId } };
    return [{ accountId, kind, name: account.name, to }];
  }),
);
</script>

<template>
  <PageWrapper>
    <h1 class="mb-6 text-3xl font-semibold tracking-tight">{{ $t('debtPayoff.title') }}</h1>

    <div v-if="error" class="py-12 text-center">
      <p class="text-destructive-text mb-4">{{ $t('debtPayoff.loadError') }}</p>
      <Button @click="refetch()">{{ $t('debtPayoff.tryAgain') }}</Button>
    </div>

    <div v-else-if="!plan || !inputs" class="grid gap-6">
      <div class="bg-muted h-64 animate-pulse rounded-xl" />
      <div class="bg-muted h-40 animate-pulse rounded-xl" />
      <div class="bg-muted h-56 animate-pulse rounded-xl" />
    </div>

    <template v-else>
      <Callout v-if="incomplete.length" class="mb-6" :title="$t('debtPayoff.incomplete.title')">
        <ul class="grid gap-1">
          <li v-for="item in incomplete" :key="item.accountId">
            <RouterLink :to="item.to" class="font-medium underline">{{ item.name }}</RouterLink>
            {{ $t(`debtPayoff.incomplete.${item.kind}`) }}
          </li>
        </ul>
      </Callout>

      <div v-if="plan.rows.length" class="grid grid-cols-1 gap-8">
        <CashFlowCard :inputs="inputs" :plan="plan" :settings="settings" @update="update" />
        <StrategyPicker :plan="plan" @select="update({ strategy: $event })" />
        <PaymentsTable :plan="plan" @toggle="toggle" @move="move" />
        <ScheduleTable v-if="plan.plan.months.length" :plan="plan" />
      </div>

      <div v-else-if="!incomplete.length" class="py-16 text-center">
        <CircleCheckIcon class="text-success-text mx-auto mb-4 size-10" />
        <h2 class="mb-2 text-xl font-semibold">{{ $t('debtPayoff.empty.title') }}</h2>
        <p class="text-muted-foreground mx-auto max-w-md">{{ $t('debtPayoff.empty.description') }}</p>
      </div>
    </template>
  </PageWrapper>
</template>
