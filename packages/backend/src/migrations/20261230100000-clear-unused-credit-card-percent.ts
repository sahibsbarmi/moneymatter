import { QueryInterface } from 'sequelize';

// The percent was stored but unused on cards whose minimum includes interest. It now counts on
// them too, so the leftover value is cleared to keep their minimum as it was.
module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.query(
      `UPDATE "CreditCardDetails" SET "minPaymentPercent" = 0 WHERE "minPaymentIncludesInterest";`,
    );
  },

  // The unused value isn't kept, and the previous version doesn't read it.
  down: async (): Promise<void> => {},
};
