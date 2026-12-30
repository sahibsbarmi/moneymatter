import { DataTypes, QueryInterface } from 'sequelize';

module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn(
        'CreditCardDetails',
        'interestMethod',
        { type: DataTypes.STRING, allowNull: false, defaultValue: 'daily' },
        { transaction },
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE "CreditCardDetails"
           ADD CONSTRAINT "CreditCardDetails_interestMethod_check" CHECK ("interestMethod" IN ('daily', 'monthly'));`,
        { transaction },
      );
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.removeColumn('CreditCardDetails', 'interestMethod');
  },
};
