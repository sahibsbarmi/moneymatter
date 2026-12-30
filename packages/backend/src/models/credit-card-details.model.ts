import { type CardInterestMethod, DEFAULT_CARD_INTEREST_METHOD, RecordId } from '@bt/shared/types';
import { IdColumn } from '@common/types/id-column';
import { Money } from '@common/types/money';
import { MoneyField } from '@common/types/money-column';
import Accounts from '@models/accounts.model';
import Users from '@models/users.model';
import { BelongsTo, Column, DataType, ForeignKey, Model, Table } from 'sequelize-typescript';

/** Terms of a credit-card account. The account owns the balance, currency and credit limit. */
@Table({ tableName: 'CreditCardDetails', timestamps: true, freezeTableName: true })
export default class CreditCardDetails extends Model {
  @Column(IdColumn())
  declare id: RecordId;

  @ForeignKey(() => Accounts)
  @Column({ type: DataType.UUID, allowNull: false, unique: true })
  accountId!: RecordId;

  @ForeignKey(() => Users)
  @Column({ type: DataType.INTEGER, allowNull: false })
  userId!: number;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  statementDay!: number;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  dueDay!: number;

  // Postgres returns DECIMAL columns as strings; parse at the model boundary.
  @Column({ type: DataType.DECIMAL(7, 4), allowNull: false })
  get apr(): number {
    return Number(this.getDataValue('apr'));
  }
  set apr(val: number | string) {
    this.setDataValue('apr', typeof val === 'number' ? val.toFixed(4) : val);
  }

  @Column({ type: DataType.STRING, allowNull: false, defaultValue: DEFAULT_CARD_INTEREST_METHOD })
  declare interestMethod: CardInterestMethod;

  @Column({ type: DataType.DECIMAL(7, 4), allowNull: false })
  get minPaymentPercent(): number {
    return Number(this.getDataValue('minPaymentPercent'));
  }
  set minPaymentPercent(val: number | string) {
    this.setDataValue('minPaymentPercent', typeof val === 'number' ? val.toFixed(4) : val);
  }

  @MoneyField()
  declare minPaymentFloor: Money;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare minPaymentIncludesInterest: boolean;

  /** The minimum printed on the statement that closed on `statementMinimumFor`; ignored for any other one. */
  @MoneyField({ allowNull: true })
  declare statementMinimum: Money | null;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare statementMinimumFor: string | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => Accounts, { as: 'account', foreignKey: 'accountId' })
  account!: Accounts;

  @BelongsTo(() => Users)
  user!: Users;
}
