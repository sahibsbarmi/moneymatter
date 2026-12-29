import { DataTypes, QueryInterface } from 'sequelize';

module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'CreditCardDetails',
        {
          id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
          accountId: {
            type: DataTypes.UUID,
            allowNull: false,
            unique: true,
            references: { model: 'Accounts', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          userId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: 'Users', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          statementDay: { type: DataTypes.SMALLINT, allowNull: false },
          dueDay: { type: DataTypes.SMALLINT, allowNull: false },
          apr: { type: DataTypes.DECIMAL(7, 4), allowNull: false },
          minPaymentPercent: { type: DataTypes.DECIMAL(7, 4), allowNull: false },
          minPaymentFloor: { type: DataTypes.DECIMAL(36, 18), allowNull: false },
          minPaymentIncludesInterest: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
          statementMinimum: { type: DataTypes.DECIMAL(36, 18), allowNull: true },
          statementMinimumFor: { type: DataTypes.DATEONLY, allowNull: true },
          createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
          updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
        },
        { transaction },
      );
      await queryInterface.addIndex('CreditCardDetails', ['userId'], { transaction });
      await queryInterface.sequelize.query(
        `ALTER TABLE "CreditCardDetails"
           ADD CONSTRAINT "CreditCardDetails_days_check"
             CHECK ("statementDay" BETWEEN 1 AND 31 AND "dueDay" BETWEEN 1 AND 31),
           ADD CONSTRAINT "CreditCardDetails_rates_check"
             CHECK ("apr" >= 0 AND "apr" < 100 AND "minPaymentPercent" BETWEEN 0 AND 100),
           ADD CONSTRAINT "CreditCardDetails_amounts_check"
             CHECK ("minPaymentFloor" >= 0 AND ("statementMinimum" IS NULL OR "statementMinimum" >= 0));`,
        { transaction },
      );
    });
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.dropTable('CreditCardDetails');
  },
};
