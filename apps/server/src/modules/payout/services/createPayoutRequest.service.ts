import { calculateCreatorPayoutFees } from './creatorPayoutFees';
import { HttpException, HttpStatus } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from 'src/database/db';
import {
  creatorBankAccounts,
  creatorPayoutRequests,
  creatorPayouts,
  creatorPlans,
  plans,
} from 'src/database/schema';
import { logger } from 'src/logger/logger';
import { STATUS } from 'src/utils/constant';
import { MIN_PAYOUT_AMOUNT } from 'src/utils/fees';
import { runInBackground } from 'src/utils/backgroundTask';
import { fail, success } from 'src/utils/sendResponse';
import { notifyAdminPayoutRequest } from './notifyAdminPayoutRequest.service';

export const payoutRequestCalculationService = async (
  creatorId: string,
  amount: number,
  paymentMethodId: string,
) => {
  try {
    if (!creatorId) {
      return fail('Creator ID is required', HttpStatus.BAD_REQUEST);
    }

    if (!paymentMethodId) {
      return fail('Payment method ID is required', HttpStatus.BAD_REQUEST);
    }

    if (!amount || amount <= MIN_PAYOUT_AMOUNT) {
      return fail(
        `Amount must be greater than ${MIN_PAYOUT_AMOUNT} DKK`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const [existingPendingRequest] = await db
      .select({
        id: creatorPayoutRequests.id,
      })
      .from(creatorPayoutRequests)
      .where(
        and(
          eq(creatorPayoutRequests.creatorId, creatorId),
          eq(creatorPayoutRequests.status, STATUS.PENDING),
        ),
      )
      .limit(1);

    if (existingPendingRequest) {
      return fail(
        'You already have a pending payout request',
        HttpStatus.BAD_REQUEST,
      );
    }

    const [creatorPlan] = await db
      .select()
      .from(creatorPlans)
      .where(
        and(
          eq(creatorPlans.creatorId, creatorId),
          eq(creatorPlans.status, 'active'),
        ),
      )
      .orderBy(desc(creatorPlans.createdAt))
      .limit(1);

    if (!creatorPlan) {
      return fail('Creator plan not found', HttpStatus.NOT_FOUND);
    }

    const [plan] = await db
      .select()
      .from(plans)
      .where(eq(plans.id, creatorPlan.planId))
      .limit(1);

    if (!plan) {
      return fail('Plan not found', HttpStatus.NOT_FOUND);
    }

    const planPrice = Number(plan.price ?? 0);

    const {
      platformFeePercentage,
      processingFeePercentage,
      platformFee,
      processingFee,
      payableAmount,
      fixedPlatformFee,
      saleCount,
      purchases,
      rentals,
    } = await calculateCreatorPayoutFees(creatorId, {
      amount: amount,
      basePlanPrice: planPrice,
      transactionFeePct: creatorPlan.customTransactionFeePct,
      platformFeePct: creatorPlan.customKiibeeCutPct,
      fixedPlatformFee: creatorPlan.customKiibeeCutDkk,
      currency: 'DKK',
    });

    const payoutId = randomUUID();
    const payoutRequestId = randomUUID();

    await db.transaction(async (trx) => {
      const [bank] = await trx
        .select({
          bankName: creatorBankAccounts.bankName,
          accountHolderName: creatorBankAccounts.accountHolderName,
          registrationNumber: creatorBankAccounts.registrationNumber,
          accountNumber: creatorBankAccounts.accountNumber,
        })
        .from(creatorBankAccounts)
        .where(
          and(
            eq(creatorBankAccounts.id, paymentMethodId),
            eq(creatorBankAccounts.creatorId, creatorId),
          ),
        )
        .for('update')
        .limit(1);
      if (
        !bank?.accountNumber?.trim() ||
        !bank.accountHolderName?.trim() ||
        !bank.bankName?.trim()
      ) {
        throw new HttpException(
          'A bank account number, account holder name and bank name are required for withdrawals',
          HttpStatus.BAD_REQUEST,
        );
      }
      const [pendingRequest] = await trx
        .select({
          id: creatorPayoutRequests.id,
        })
        .from(creatorPayoutRequests)
        .where(
          and(
            eq(creatorPayoutRequests.creatorId, creatorId),
            eq(creatorPayoutRequests.status, STATUS.PENDING),
          ),
        )
        .limit(1);

      if (pendingRequest) {
        throw new HttpException(
          'You already have a pending payout request',
          HttpStatus.BAD_REQUEST,
        );
      }

      await trx.insert(creatorPayouts).values({
        id: payoutId,
        creatorId,
        bankAccountInfo: JSON.stringify(bank),
        rawAmount: amount.toString(),
        amount: payableAmount.toString(),
        currency: 'DKK',
        status: STATUS.PENDING,
      });

      await trx.insert(creatorPayoutRequests).values({
        id: payoutRequestId,
        creatorId,
        payoutId,
        paymentMethodId,
        rawAmount: amount.toString(),
        processingFee: processingFee.toString(),
        platformFee: platformFee.toString(),
        payableAmount: payableAmount.toString(),
        feeBreakdown: {
          calculationVersion: 2,
          saleCount,
          purchases,
          rentals,
          fixedPlatformFee,
          platformFeePercentage,
          processingFeePercentage,
        },
        currency: 'DKK',
        status: STATUS.PENDING,
      });
    });

    runInBackground(notifyAdminPayoutRequest(payoutId), {
      name: `Payout request notification ${payoutRequestId}`,
    });

    return success(
      {
        payoutId,
        payoutRequestId,
        amount,
        planPrice,
        fixedPlatformFee,
        saleCount,
        purchases,
        rentals,
        platformFeePercentage,
        processingFeePercentage,
        platformFee,
        processingFee,
        payableAmount,
      },
      'Payout request created successfully',
      HttpStatus.CREATED,
    );
  } catch (error) {
    if (error instanceof HttpException) {
      throw error;
    }

    logger.error('Failed to create payout request', error);

    throw new HttpException(
      'Failed to create payout request',
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }
};
