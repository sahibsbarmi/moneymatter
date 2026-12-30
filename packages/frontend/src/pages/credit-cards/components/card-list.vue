<script setup lang="ts">
import AccountLogo from '@/components/common/account-logo.vue';
import { Button } from '@/components/lib/ui/button';
import { useFormatCurrency } from '@/composable/formatters';
import { useDateLocale } from '@/composable/use-date-locale';
import { ROUTES_NAMES } from '@/routes/constants';
import type { AccountModel, CreditCardApiResponse, CreditCardStatementStatus } from '@bt/shared/types';
import { PencilIcon, PlusIcon } from '@lucide/vue';
import { parseISO } from 'date-fns';

type CardItem = { card: CreditCardApiResponse; account: AccountModel };

defineProps<{ cards: CardItem[] }>();
const emit = defineEmits<{ edit: [item: CardItem] }>();

const { formatAmountByCurrencyCode } = useFormatCurrency();
const { format } = useDateLocale();

const money = ({ amount, card }: { amount: number; card: CreditCardApiResponse }) =>
  formatAmountByCurrencyCode({ amount, currencyCode: card.currencyCode });
const day = (value: string) => format(parseISO(value), 'd MMM');

const MEDIUM_UTILIZATION = 40;
const HIGH_UTILIZATION = 70;
const utilizationClass = (value: number) => {
  if (value >= HIGH_UTILIZATION) return 'text-app-expense-color';
  return value >= MEDIUM_UTILIZATION ? 'text-warning-text' : 'text-muted-foreground';
};

const STATUS_CLASS: Record<CreditCardStatementStatus, string> = {
  due: 'text-muted-foreground',
  'minimum-paid': 'text-muted-foreground',
  paid: 'text-success-text',
  overdue: 'text-destructive-text',
};
</script>

<template>
  <div class="bg-card overflow-x-auto rounded-xl border">
    <table class="w-full min-w-3xl text-sm">
      <thead class="bg-table-header text-muted-foreground">
        <tr class="[&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium [&>th]:whitespace-nowrap">
          <th class="text-left">{{ $t('creditCards.table.card') }}</th>
          <th class="text-right">{{ $t('creditCards.table.owed') }}</th>
          <th class="text-right">{{ $t('creditCards.table.limit') }}</th>
          <th class="text-right">{{ $t('creditCards.table.statement') }}</th>
          <th class="text-right">{{ $t('creditCards.table.minimum') }}</th>
          <th class="text-right">{{ $t('creditCards.table.due') }}</th>
          <th class="text-right">{{ $t('creditCards.table.apr') }}</th>
          <th />
        </tr>
      </thead>
      <tbody class="divide-border divide-y">
        <tr
          v-for="{ card, account } in cards"
          :key="card.accountId"
          class="[&>td]:px-4 [&>td]:py-3 [&>td]:tabular-nums"
        >
          <td>
            <RouterLink
              :to="{ name: ROUTES_NAMES.account, params: { id: card.accountId } }"
              class="flex max-w-60 items-center gap-3 font-medium hover:underline"
            >
              <AccountLogo :account="account" class="size-8 shrink-0" />
              <span class="truncate">{{ account.name }}</span>
            </RouterLink>
          </td>
          <td class="text-right font-medium">{{ money({ amount: card.owed, card }) }}</td>
          <td class="text-right">
            <template v-if="card.utilization !== null">
              {{ money({ amount: card.creditLimit, card }) }}
              <div class="text-xs" :class="utilizationClass(card.utilization)">
                {{ $t('creditCards.table.used', { percent: card.utilization }) }}
              </div>
            </template>
            <template v-else>—</template>
          </td>
          <template v-if="card.statement && card.terms">
            <td class="text-right">
              {{ money({ amount: card.statement.remaining, card }) }}
              <div class="text-muted-foreground text-xs whitespace-nowrap">
                {{
                  $t('creditCards.table.ofStatement', {
                    amount: money({ amount: card.statement.balance, card }),
                    date: day(card.statement.closingDate),
                  })
                }}
              </div>
            </td>
            <td class="text-right">
              {{ money({ amount: card.statement.minimum, card }) }}
              <div v-if="card.statement.paidSince > 0" class="text-muted-foreground text-xs whitespace-nowrap">
                {{
                  $t('creditCards.table.minimumLeft', {
                    amount: money({ amount: card.statement.minimumRemaining, card }),
                  })
                }}
              </div>
            </td>
            <td class="text-right whitespace-nowrap">
              {{ day(card.statement.dueDate) }}
              <div class="text-xs" :class="STATUS_CLASS[card.statement.status]">
                {{ $t(`creditCards.status.${card.statement.status}`) }}
              </div>
            </td>
            <td class="text-right">{{ card.terms.apr }}%</td>
            <td class="text-right">
              <Button
                variant="ghost"
                size="icon-sm"
                :aria-label="$t('creditCards.editTerms', { name: account.name })"
                @click="emit('edit', { card, account })"
              >
                <PencilIcon class="size-4" />
              </Button>
            </td>
          </template>
          <td v-else colspan="5" class="text-right">
            <Button variant="outline" size="sm" @click="emit('edit', { card, account })">
              <PlusIcon class="size-4" />
              {{ $t('creditCards.addTerms') }}
            </Button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
