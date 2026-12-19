import fs from 'fs';
import path from 'path';
import { db } from 'src/database/db';
import { sendTemplateEmail } from 'src/lib/sendTemplateEmail';
import { renderTemplate } from 'src/lib/renderTemplate';
import { payoutRequestCalculationService } from 'src/modules/payout/services/createPayoutRequest.service';
import { payoutInfoService } from 'src/modules/payout/services/payoutInfo.service';
import { notifyAdminPayoutRequest } from 'src/modules/payout/services/notifyAdminPayoutRequest.service';

jest.mock('src/database/db', () => ({
  db: { select: jest.fn(), transaction: jest.fn() },
}));
jest.mock('src/lib/sendTemplateEmail', () => ({
  sendTemplateEmail: jest.fn().mockResolvedValue(true),
}));
jest.mock('src/modules/payout/services/payoutInfo.service', () => ({
  payoutInfoService: jest.fn(),
}));
jest.mock('src/modules/payout/services/creatorPayoutFees', () => ({
  calculateCreatorPayoutFees: jest.fn().mockResolvedValue({
    platformFee: 20,
    processingFee: 10,
    payableAmount: 970,
  }),
}));
jest.mock('src/logger/logger', () => ({
  logger: { info: jest.fn(), error: jest.fn() },
}));

function query(rows: unknown[]) {
  const chain: Record<string, jest.Mock> = {};
  for (const method of ['from', 'where', 'orderBy', 'for']) {
    chain[method] = jest.fn().mockReturnValue(chain);
  }
  chain.limit = jest.fn().mockResolvedValue(rows);
  return chain;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(sendTemplateEmail).mockResolvedValue(true);
  jest.mocked(payoutInfoService).mockResolvedValue({
    id: 'request-id',
    rawAmount: '1000',
    payableAmount: '970',
    currency: 'DKK',
    creator: { fullName: '<Creator & Co>', email: 'creator@example.com' },
  } as Awaited<ReturnType<typeof payoutInfoService>>);
});

it('notifies the admin only after the payout request transaction commits', async () => {
  const select = jest.mocked(db.select);
  select
    .mockReturnValueOnce(query([]) as any)
    .mockReturnValueOnce(query([{ planId: 'plan' }]) as any)
    .mockReturnValueOnce(query([{ price: '0' }]) as any);
  const txSelect = jest
    .fn()
    .mockReturnValueOnce(
      query([
        {
          bankName: 'Bank',
          accountHolderName: 'Creator',
          accountNumber: '1234',
        },
      ]),
    )
    .mockReturnValueOnce(query([]));
  jest.mocked(db.transaction).mockImplementation(async (callback) => {
    const result = await callback({
      select: txSelect,
      insert: jest
        .fn()
        .mockReturnValue({ values: jest.fn().mockResolvedValue([]) }),
    } as any);
    expect(sendTemplateEmail).not.toHaveBeenCalled();
    return result;
  });
  await payoutRequestCalculationService('creator', 1000, 'bank');
  expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
  const options = jest.mocked(sendTemplateEmail).mock.calls[0][0];
  expect(options.to).toBe('info@kiibee.dk');
  const html = renderTemplate(
    fs.readFileSync(
      path.join(__dirname, '../../../src/templates/payoutRequestedAdmin.html'),
      'utf8',
    ),
    options.variables!,
  );
  expect(html).toContain('&lt;Creator &amp; Co&gt;');
  expect(html).toContain('creator@example.com');
  expect(html).toContain('1000 DKK');
  expect(html).toMatch(/970\s+DKK/);
  expect(html).not.toContain('{{');
});

it('does not notify for an existing pending request', async () => {
  jest.mocked(db.select).mockReturnValue(query([{ id: 'pending' }]) as any);
  await expect(
    payoutRequestCalculationService('creator', 1000, 'bank'),
  ).rejects.toThrow('You already have a pending payout request');
  expect(sendTemplateEmail).not.toHaveBeenCalled();
  expect(db.transaction).not.toHaveBeenCalled();
});

it('does not notify when saving the request fails', async () => {
  jest
    .mocked(db.select)
    .mockReturnValueOnce(query([]) as any)
    .mockReturnValueOnce(query([{ planId: 'plan' }]) as any)
    .mockReturnValueOnce(query([{ price: '0' }]) as any);
  jest
    .mocked(db.transaction)
    .mockRejectedValueOnce(new Error('Database failure'));
  await expect(
    payoutRequestCalculationService('creator', 1000, 'bank'),
  ).rejects.toThrow('Failed to create payout request');
  expect(sendTemplateEmail).not.toHaveBeenCalled();
});

it('handles a failed email delivery without throwing', async () => {
  jest.mocked(sendTemplateEmail).mockResolvedValueOnce(false);
  await expect(notifyAdminPayoutRequest('payout')).resolves.toBeUndefined();
});
