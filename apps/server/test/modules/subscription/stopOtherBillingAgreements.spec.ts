import axios from 'axios';
import { stopOtherCustomerBillingAgreements } from 'src/modules/subscription/services/deleteSubscription.service';

jest.mock('axios');

describe('stopOtherCustomerBillingAgreements', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EPAY_BASE_URL = 'https://payments.epay.eu';
    process.env.EPAY_API_KEY = 'test-key';
  });

  it('stops all other active agreements for the customer across pages and keeps the new one', async () => {
    jest
      .mocked(axios.get)
      .mockResolvedValueOnce({
        data: {
          items: [
            {
              billingAgreement: {
                id: 'ag-old-active',
                subscriptionId: 'sub-old',
                state: 'ACTIVE',
                customerId: 'cust-1',
              },
            },
            {
              billingAgreement: {
                id: 'ag-new-active',
                subscriptionId: 'sub-new',
                state: 'ACTIVE',
                customerId: 'cust-1',
              },
            },
            {
              billingAgreement: {
                id: 'ag-other-customer',
                subscriptionId: 'sub-other',
                state: 'ACTIVE',
                customerId: 'cust-2',
              },
            },
          ],
          nextPageUrl:
            'https://payments.epay.eu/public/api/v1/subscriptions/billing/agreements?page=2',
        },
      } as never)
      .mockResolvedValueOnce({
        data: {
          items: [
            {
              billingAgreement: {
                id: 'ag-known-no-cust',
                subscriptionId: 'sub-known',
                state: 'PENDING',
              },
            },
            {
              billingAgreement: {
                id: 'ag-already-stopped',
                subscriptionId: 'sub-stopped',
                state: 'STOPPED',
                customerId: 'cust-1',
              },
            },
          ],
        },
      } as never);

    jest.mocked(axios.post).mockResolvedValue({ data: {} } as never);

    const result = await stopOtherCustomerBillingAgreements('cust-1', {
      keepSubscriptionId: 'sub-new',
      knownSubscriptionIds: ['sub-known'],
    });

    expect(result).toEqual({
      stopped: ['ag-old-active', 'ag-known-no-cust'],
      failed: [],
    });
    expect(axios.post).toHaveBeenCalledTimes(2);
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/agreements/ag-old-active/stop'),
      {},
      expect.any(Object),
    );
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/agreements/ag-known-no-cust/stop'),
      {},
      expect.any(Object),
    );
  });

  it('keeps stopping remaining agreements if one stop fails', async () => {
    jest.mocked(axios.get).mockResolvedValueOnce({
      data: {
        items: [
          {
            billingAgreement: {
              id: 'ag-fail',
              subscriptionId: 'sub-1',
              state: 'ACTIVE',
              customerId: 'cust-1',
            },
          },
          {
            billingAgreement: {
              id: 'ag-ok',
              subscriptionId: 'sub-2',
              state: 'ACTIVE',
              customerId: 'cust-1',
            },
          },
        ],
      },
    } as never);

    jest
      .mocked(axios.post)
      .mockRejectedValueOnce(new Error('epay error'))
      .mockResolvedValueOnce({ data: {} } as never);

    const result = await stopOtherCustomerBillingAgreements('cust-1', {
      keepSubscriptionId: 'sub-new',
    });

    expect(result).toEqual({ stopped: ['ag-ok'], failed: ['ag-fail'] });
  });
});
