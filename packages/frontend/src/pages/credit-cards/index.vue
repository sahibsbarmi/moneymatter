<script setup lang="ts">
import PageWrapper from '@/components/common/page-wrapper.vue';
import CreateAccountDialog from '@/components/dialogs/create-account-dialog.vue';
import { Button } from '@/components/lib/ui/button';
import { useCreditCards } from '@/composable/data-queries/debts';
import { useAccountsStore } from '@/stores';
import { ACCOUNT_CATEGORIES, type AccountModel, type CreditCardApiResponse } from '@bt/shared/types';
import { PlusIcon, WalletCardsIcon } from '@lucide/vue';
import { storeToRefs } from 'pinia';
import { computed, ref } from 'vue';

import CardList from './components/card-list.vue';
import CardTermsDialog from './components/card-terms-dialog.vue';
import CardsSummary from './components/cards-summary.vue';

const { data, isLoading, error, refetch } = useCreditCards();
const { accountsRecord } = storeToRefs(useAccountsStore());

const cards = computed(() =>
  (data.value ?? []).flatMap((card) => {
    const account = accountsRecord.value[card.accountId];
    return account ? [{ card, account }] : [];
  }),
);
const isLoaded = computed(() => !isLoading.value && (!data.value?.length || cards.value.length > 0));

const editing = ref<{ card: CreditCardApiResponse; account: AccountModel } | null>(null);
const isEditorOpen = ref(false);
const edit = (item: { card: CreditCardApiResponse; account: AccountModel }) => {
  editing.value = item;
  isEditorOpen.value = true;
};
</script>

<template>
  <PageWrapper>
    <div class="mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
      <h1 class="text-3xl font-semibold tracking-tight">{{ $t('creditCards.title') }}</h1>

      <CreateAccountDialog v-if="cards.length" :default-category="ACCOUNT_CATEGORIES.creditCard" @created="refetch()">
        <Button>
          <PlusIcon class="size-4" />
          {{ $t('creditCards.addCard') }}
        </Button>
      </CreateAccountDialog>
    </div>

    <div v-if="error" class="py-12 text-center">
      <p class="text-destructive-text mb-4">{{ $t('creditCards.loadError') }}</p>
      <Button @click="refetch()">{{ $t('creditCards.tryAgain') }}</Button>
    </div>

    <div v-else-if="!isLoaded" class="grid gap-6">
      <div class="bg-muted h-24 animate-pulse rounded-xl" />
      <div class="bg-muted h-56 animate-pulse rounded-xl" />
    </div>

    <template v-else-if="cards.length">
      <CardsSummary class="mb-6" :cards="cards.map(({ card }) => card)" />
      <CardList :cards="cards" @edit="edit" />
    </template>

    <div v-else class="py-16 text-center">
      <WalletCardsIcon class="text-muted-foreground mx-auto mb-4 size-10" />
      <h2 class="mb-2 text-xl font-semibold">{{ $t('creditCards.empty.title') }}</h2>
      <p class="text-muted-foreground mx-auto mb-6 max-w-md">{{ $t('creditCards.empty.description') }}</p>
      <CreateAccountDialog :default-category="ACCOUNT_CATEGORIES.creditCard" @created="refetch()">
        <Button size="lg">
          <PlusIcon class="size-4" />
          {{ $t('creditCards.addCard') }}
        </Button>
      </CreateAccountDialog>
    </div>

    <CardTermsDialog v-if="editing" v-model:open="isEditorOpen" :card="editing.card" :name="editing.account.name" />
  </PageWrapper>
</template>
