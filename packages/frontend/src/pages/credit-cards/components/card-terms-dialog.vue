<script setup lang="ts">
import CurrencyChip from '@/components/common/currency-chip.vue';
import ResponsiveDialog from '@/components/common/responsive-dialog.vue';
import InputField from '@/components/fields/input-field.vue';
import { Button } from '@/components/lib/ui/button';
import { PillTabs } from '@/components/lib/ui/pill-tabs';
import { useNotificationCenter } from '@/components/notification-center';
import { useFormValidation } from '@/composable';
import { useUpsertCreditCard } from '@/composable/data-queries/debts';
import { useDateLocale } from '@/composable/use-date-locale';
import { getCurrencyDecimals } from '@/js/helpers/currency-decimals';
import {
  CARD_INTEREST_METHODS,
  type CardInterestMethod,
  CREDIT_CARD_LIMITS,
  type CreditCardApiResponse,
  DEFAULT_CARD_INTEREST_METHOD,
  DEFAULT_CARD_MIN_PAYMENT,
} from '@bt/shared/types';
import { between, integer, minValue, required } from '@vuelidate/validators';
import { parseISO } from 'date-fns';
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

const FORM_ID = 'card-terms-form';
const LAST_DAY = 31;

type MinimumMethod = 'interest' | 'percent';

const props = defineProps<{ card: CreditCardApiResponse; name: string }>();
const open = defineModel<boolean>('open', { required: true });

const { t } = useI18n();
const { format } = useDateLocale();
const { addSuccessNotification, addErrorNotification } = useNotificationCenter();
const { mutateAsync, isPending } = useUpsertCreditCard();

const decimals = computed(() => getCurrencyDecimals({ code: props.card.currencyCode }));

const buildForm = () => {
  const { terms, statement } = props.card;
  return {
    statementDay: terms?.statementDay ?? (null as number | null),
    dueDay: terms?.dueDay ?? (null as number | null),
    apr: terms?.apr ?? (null as number | null),
    interestMethod: terms?.interestMethod ?? DEFAULT_CARD_INTEREST_METHOD,
    minPaymentPercent: (terms?.minPaymentPercent || DEFAULT_CARD_MIN_PAYMENT.percent) as number | null,
    minPaymentFloor: (terms?.minPaymentFloor ?? DEFAULT_CARD_MIN_PAYMENT.floor) as number | null,
    method: ((terms?.minPaymentIncludesInterest ?? true) ? 'interest' : 'percent') as MinimumMethod,
    statementMinimum: statement?.isMinimumManual ? statement.minimum : (null as number | null),
  };
};
const form = reactive(buildForm());

const methods = computed(() => [
  { value: 'interest', label: t('creditCards.form.method.interest') },
  { value: 'percent', label: t('creditCards.form.method.percent') },
]);

const interestMethods = computed(() =>
  CARD_INTEREST_METHODS.map((value) => ({ value, label: t(`creditCards.form.interestMethod.${value}`) })),
);

const day = { required, integer, between: between(1, LAST_DAY) };
const rules = {
  form: {
    statementDay: day,
    dueDay: day,
    apr: { required, between: between(CREDIT_CARD_LIMITS.apr.min, CREDIT_CARD_LIMITS.apr.max) },
    minPaymentPercent: {
      required,
      between: between(CREDIT_CARD_LIMITS.minPaymentPercent.min, CREDIT_CARD_LIMITS.minPaymentPercent.max),
    },
    minPaymentFloor: { required, minValue: minValue(0) },
  },
};
const { isFormValid, getFieldErrorMessage, touchField, resetValidation } = useFormValidation(
  { form },
  rules,
  undefined,
  {
    customValidationMessages: {
      integer: t('creditCards.form.errors.day'),
      between: t('creditCards.form.errors.range'),
    },
  },
);

watch(open, (isOpen) => {
  if (!isOpen) return;
  Object.assign(form, buildForm());
  resetValidation();
});

const statementMinimumLabel = computed(() =>
  props.card.statement
    ? t('creditCards.form.statementMinimum', { date: format(parseISO(props.card.statement.closingDate), 'd MMM') })
    : null,
);

const submit = async () => {
  if (isPending.value || !isFormValid()) return;
  try {
    await mutateAsync({
      accountId: props.card.accountId,
      statementDay: form.statementDay!,
      dueDay: form.dueDay!,
      apr: form.apr!,
      interestMethod: form.interestMethod,
      minPaymentPercent: form.minPaymentPercent!,
      minPaymentFloor: form.minPaymentFloor!,
      minPaymentIncludesInterest: form.method === 'interest',
      statementMinimum: form.statementMinimum,
    });
    addSuccessNotification(t('creditCards.form.saved'));
    open.value = false;
  } catch {
    addErrorNotification(t('creditCards.form.saveError'));
  }
};
</script>

<template>
  <ResponsiveDialog v-model:open="open" dialog-content-class="sm:max-w-lg">
    <template #title>{{ name }}</template>
    <template #description>{{ $t('creditCards.form.description') }}</template>

    <form :id="FORM_ID" class="grid gap-5" @submit.prevent="submit">
      <div class="grid grid-cols-2 items-start gap-4">
        <InputField
          v-model="form.statementDay"
          type="number"
          only-positive
          :decimals="0"
          :label="$t('creditCards.form.statementDay')"
          placeholder="1–31"
          :error-message="getFieldErrorMessage('form.statementDay')"
          @blur="touchField('form.statementDay')"
        />
        <InputField
          v-model="form.dueDay"
          type="number"
          only-positive
          :decimals="0"
          :label="$t('creditCards.form.dueDay')"
          placeholder="1–31"
          :error-message="getFieldErrorMessage('form.dueDay')"
          @blur="touchField('form.dueDay')"
        />
      </div>

      <InputField
        v-model="form.apr"
        type="number"
        only-positive
        :decimals="4"
        :label="$t('creditCards.form.apr')"
        placeholder="19.99"
        :error-message="getFieldErrorMessage('form.apr')"
        @blur="touchField('form.apr')"
      >
        <template #iconTrailing><span class="text-muted-foreground text-sm">%</span></template>
      </InputField>

      <fieldset class="grid gap-3">
        <legend class="mb-3 text-sm font-medium">{{ $t('creditCards.form.minimumTitle') }}</legend>
        <PillTabs
          :model-value="form.method"
          :items="methods"
          full-width
          @update:model-value="form.method = $event as MinimumMethod"
        />
        <p class="text-muted-foreground text-sm">{{ $t(`creditCards.form.methodHint.${form.method}`) }}</p>
        <div class="grid grid-cols-2 items-start gap-4">
          <InputField
            v-if="form.method === 'percent'"
            v-model="form.minPaymentPercent"
            type="number"
            only-positive
            :decimals="4"
            :label="$t('creditCards.form.minPercent')"
            placeholder="3"
            :error-message="getFieldErrorMessage('form.minPaymentPercent')"
            @blur="touchField('form.minPaymentPercent')"
          >
            <template #iconTrailing><span class="text-muted-foreground text-sm">%</span></template>
          </InputField>
          <InputField
            v-model="form.minPaymentFloor"
            type="number"
            only-positive
            :decimals="decimals"
            :label="$t('creditCards.form.minFloor')"
            placeholder="10"
            trailing-icon-css-class="px-2"
            :error-message="getFieldErrorMessage('form.minPaymentFloor')"
            @blur="touchField('form.minPaymentFloor')"
          >
            <template #iconTrailing><CurrencyChip :code="card.currencyCode" /></template>
          </InputField>
        </div>

        <template v-if="form.method === 'interest'">
          <p class="mt-2 text-sm font-medium">{{ $t('creditCards.form.interestTitle') }}</p>
          <PillTabs
            :model-value="form.interestMethod"
            :items="interestMethods"
            full-width
            @update:model-value="form.interestMethod = $event as CardInterestMethod"
          />
          <p class="text-muted-foreground text-sm">
            {{ $t(`creditCards.form.interestHint.${form.interestMethod}`) }}
          </p>
        </template>
      </fieldset>

      <InputField
        v-if="statementMinimumLabel"
        v-model="form.statementMinimum"
        type="number"
        only-positive
        :decimals="decimals"
        :label="statementMinimumLabel"
        :placeholder="$t('creditCards.form.calculated')"
        trailing-icon-css-class="px-2"
      >
        <template #iconTrailing><CurrencyChip :code="card.currencyCode" /></template>
      </InputField>
    </form>

    <template #footer>
      <div class="flex justify-end gap-2">
        <Button type="button" variant="ghost" :disabled="isPending" @click="open = false">
          {{ $t('creditCards.form.cancel') }}
        </Button>
        <Button type="submit" :form="FORM_ID" :loading="isPending" :disabled="isPending">
          {{ $t('creditCards.form.save') }}
        </Button>
      </div>
    </template>
  </ResponsiveDialog>
</template>
