<script setup lang="ts">
import HintIcon from '@/components/common/hint-icon.vue';
import InputField from '@/components/fields/input-field.vue';
import { Callout } from '@/components/lib/ui/callout';
import { useFormatCurrency } from '@/composable/formatters';
import type { DebtPlanInputs, DebtPlanSettings } from '@bt/shared/types';
import { ref, watch } from 'vue';

import type { ResolvedPlan } from '../utils/resolve-plan';

type AmountKey = 'everydaySpending' | 'extraPayment';

const props = defineProps<{ inputs: DebtPlanInputs; plan: ResolvedPlan; settings: DebtPlanSettings }>();
const emit = defineEmits<{ update: [patch: DebtPlanSettings] }>();

const { formatBaseCurrency } = useFormatCurrency();

// Saved on blur or Enter; an empty field goes back to the calculated amount.
const drafts = ref<Record<AmountKey, number | null>>({ everydaySpending: null, extraPayment: null });
watch(
  () => [props.settings.everydaySpending, props.settings.extraPayment] as const,
  ([everydaySpending = null, extraPayment = null]) => {
    drafts.value = { everydaySpending, extraPayment };
  },
  { immediate: true },
);
const save = (key: AmountKey) => {
  if (drafts.value[key] !== (props.settings[key] ?? null)) emit('update', { [key]: drafts.value[key] });
};
</script>

<template>
  <section class="bg-card @container/cash-flow rounded-xl border p-4 @xl/cash-flow:p-6">
    <h2 class="mb-4 text-lg font-semibold">{{ $t('debtPayoff.cashFlow.title') }}</h2>

    <dl class="grid gap-3 text-sm [&_dd]:tabular-nums [&>div]:flex [&>div]:items-center [&>div]:justify-between">
      <div>
        <dt class="flex items-center gap-1.5">
          {{ $t('debtPayoff.cashFlow.income') }}
          <HintIcon
            :content="
              $t(`debtPayoff.cashFlow.incomeHint.${inputs.cashFlow.incomeSource}`, {
                count: inputs.cashFlow.monthsAveraged,
              })
            "
          />
        </dt>
        <dd>{{ formatBaseCurrency(inputs.cashFlow.monthlyIncome) }}</dd>
      </div>
      <div>
        <dt class="flex items-center gap-1.5">
          {{ $t('debtPayoff.cashFlow.bills') }}
          <HintIcon :content="$t('debtPayoff.cashFlow.billsHint')" />
        </dt>
        <dd>{{ formatBaseCurrency(-inputs.cashFlow.monthlyBills) }}</dd>
      </div>
      <div>
        <dt class="flex items-center gap-1.5">
          {{ $t('debtPayoff.cashFlow.minimums') }}
          <HintIcon :content="$t('debtPayoff.cashFlow.minimumsHint')" />
        </dt>
        <dd>{{ formatBaseCurrency(-plan.minimums) }}</dd>
      </div>
      <div>
        <dt class="flex items-center gap-1.5">
          {{ $t('debtPayoff.cashFlow.everyday') }}
          <HintIcon :content="$t('debtPayoff.cashFlow.everydayHint', { count: inputs.cashFlow.monthsAveraged })" />
        </dt>
        <dd class="w-32">
          <InputField
            v-model="drafts.everydaySpending"
            type="number"
            only-positive
            size="sm"
            class="text-right"
            :decimals="inputs.decimals"
            :placeholder="inputs.cashFlow.everydaySpending.toFixed(inputs.decimals)"
            :aria-label="$t('debtPayoff.cashFlow.everyday')"
            @blur="save('everydaySpending')"
            @keydown.enter="save('everydaySpending')"
          />
        </dd>
      </div>
      <div class="border-t pt-3 text-base font-semibold">
        <dt>{{ $t('debtPayoff.cashFlow.leftover') }}</dt>
        <dd :class="plan.leftover < 0 && 'text-app-expense-color'">{{ formatBaseCurrency(plan.leftover) }}</dd>
      </div>
      <div>
        <dt class="flex items-center gap-1.5">
          {{ $t('debtPayoff.cashFlow.extra') }}
          <HintIcon :content="$t('debtPayoff.cashFlow.extraHint')" />
        </dt>
        <dd class="w-32">
          <InputField
            v-model="drafts.extraPayment"
            type="number"
            only-positive
            size="sm"
            class="text-right"
            :decimals="inputs.decimals"
            :placeholder="Math.max(0, plan.leftover).toFixed(inputs.decimals)"
            :aria-label="$t('debtPayoff.cashFlow.extra')"
            @blur="save('extraPayment')"
            @keydown.enter="save('extraPayment')"
          />
        </dd>
      </div>
    </dl>

    <Callout v-if="plan.leftover < 0" class="mt-4" variant="destructive">
      {{ $t('debtPayoff.cashFlow.shortfall', { amount: formatBaseCurrency(-plan.leftover) }) }}
    </Callout>
    <Callout v-else-if="plan.extraPayment > plan.leftover" class="mt-4">
      {{ $t('debtPayoff.cashFlow.aboveLeftover') }}
    </Callout>
  </section>
</template>
