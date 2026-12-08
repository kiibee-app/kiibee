import { db } from 'src/database/db';
import { payoutRequestCalculationService } from 'src/modules/payout/services/createPayoutRequest.service';
import { createAdminPayoutRequestService } from 'src/modules/payout/services/createAdminPayoutRequest.service';

jest.mock('src/database/db', () => ({
  db: { select: jest.fn(), transaction: jest.fn() },
}));
jest.mock('src/logger/logger', () => ({ logger: { error: jest.fn() } }));
jest.mock('src/modules/payout/services/creatorPayoutFees', () => ({
  calculateCreatorPayoutFees: jest.fn().mockResolvedValue({
    platformFee: 10,
    processingFee: 5,
    payableAmount: 185,
    saleCount: 1,
    purchases: 1,
    rentals: 0,
  }),
}));

function query(rows: unknown[]) {
  const chain: any = {};
  for (const key of ['from', 'where', 'orderBy', 'for'])
    chain[key] = jest.fn().mockReturnValue(chain);
  chain.limit = jest.fn().mockResolvedValue(rows);
  return chain;
}

describe('withdrawal destination', () => {
  const insert = jest.fn();
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(db.transaction)
      .mockImplementation(async (fn: any) =>
        fn({ select: () => query([]), insert }),
      );
  });
  it('rejects a creator request when the selected bank account is absent', async () => {
    jest
      .mocked(db.select)
      .mockReturnValueOnce(query([]))
      .mockReturnValueOnce(query([{ planId: 'plan' }]))
      .mockReturnValueOnce(query([{ price: 0 }]));
    await expect(
      payoutRequestCalculationService('creator', 200, 'unknown'),
    ).rejects.toThrow(
      'A bank account number, account holder name and bank name are required for withdrawals',
    );
    expect(insert).not.toHaveBeenCalled();
  });
  it('rejects an admin request when the selected bank account is absent', async () => {
    jest
      .mocked(db.select)
      .mockReturnValueOnce(query([{ id: 'creator' }]))
      .mockReturnValueOnce(query([{ planId: 'plan' }]))
      .mockReturnValueOnce(query([{ amount: '500', currency: 'DKK' }]))
      .mockReturnValueOnce(query([{ price: 0 }]));
    await expect(
      createAdminPayoutRequestService('creator', 'unknown', 200, false),
    ).rejects.toThrow(
      'A bank account number, account holder name and bank name are required for withdrawals',
    );
    expect(insert).not.toHaveBeenCalled();
  });
  it('records the selected bank details with a valid creator withdrawal', async () => {
    const bank = {
      bankName: 'Test bank',
      accountHolderName: 'Creator',
      registrationNumber: '1234',
      accountNumber: '1234567890',
    };
    const values = jest.fn().mockResolvedValue(undefined);
    const select = jest
      .fn()
      .mockReturnValueOnce(query([bank]))
      .mockReturnValueOnce(query([]));
    jest
      .mocked(db.transaction)
      .mockImplementation(async (fn: any) =>
        fn({ select, insert: () => ({ values }) }),
      );
    jest
      .mocked(db.select)
      .mockReturnValueOnce(query([]))
      .mockReturnValueOnce(query([{ planId: 'plan' }]))
      .mockReturnValueOnce(query([{ price: 0 }]));
    await payoutRequestCalculationService('creator', 200, 'bank');
    expect(JSON.parse(values.mock.calls[0][0].bankAccountInfo)).toEqual(bank);
    expect(values).toHaveBeenCalledTimes(2);
  });
  it('rejects a bank account without an account holder name', async () => {
    jest.mocked(db.transaction).mockImplementation(async (fn: any) =>
      fn({
        select: () =>
          query([{ accountNumber: '12345678', accountHolderName: '  ' }]),
        insert,
      }),
    );
    jest
      .mocked(db.select)
      .mockReturnValueOnce(query([]))
      .mockReturnValueOnce(query([{ planId: 'plan' }]))
      .mockReturnValueOnce(query([{ price: 0 }]));
    await expect(
      payoutRequestCalculationService('creator', 200, 'bank'),
    ).rejects.toThrow(
      'A bank account number, account holder name and bank name are required for withdrawals',
    );
    expect(insert).not.toHaveBeenCalled();
  });
  it('rejects a bank account without a bank name', async () => {
    jest
      .mocked(db.transaction)
      .mockImplementation(async (fn: any) =>
        fn({
          select: () =>
            query([
              {
                accountNumber: '12345678',
                accountHolderName: 'Creator',
                bankName: ' ',
              },
            ]),
          insert,
        }),
      );
    jest
      .mocked(db.select)
      .mockReturnValueOnce(query([]))
      .mockReturnValueOnce(query([{ planId: 'plan' }]))
      .mockReturnValueOnce(query([{ price: 0 }]));
    await expect(
      payoutRequestCalculationService('creator', 200, 'bank'),
    ).rejects.toThrow(
      'A bank account number, account holder name and bank name are required for withdrawals',
    );
    expect(insert).not.toHaveBeenCalled();
  });
});
