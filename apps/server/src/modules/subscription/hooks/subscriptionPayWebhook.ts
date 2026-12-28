import { subscriptionVatEmail } from 'src/utils/subscriptionVat';
import { resolveSubscriptionCheckout } from '../services/subscriptionCheckout.service';
import { addBillingMonths } from '../services/subscriptionTerms';
import { settleAdminBillingRequest } from '../services/adminBillingRequest.service';
import { db } from 'src/database/db';
import {
  plans,
  subscriptions,
  subscriptionCheckouts,
  subscriptionPaymentsHistory,
  creatorPlans,
  userCardInfo,
  users,
} from 'src/database/schema';
import { eq, and, desc, or } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import {
  CURRENCY,
  MONTHLY,
  ORDER_STATUS,
  PAYMENT_STATUS,
  STATUS,
  UNKNOWN,
} from 'src/utils/constant';
import { logger } from 'src/logger/logger';
import { runInBackground } from 'src/utils/backgroundTask';
import { sendTemplateEmail } from 'src/lib/sendTemplateEmail';
import { mailSubject, templateName } from 'src/utils/mailServiceConstant';
import { deleteSubscriptionService } from '../services/deleteSubscription.service';
import { capturePayment } from 'src/modules/payment/services/capturePayment.service';

function parseBillingMonths(billingPeriod?: string | null): number {
  const value = billingPeriod?.trim().toLowerCase();
  if (!value) return 1;
  const aliases: Record<string, number> = {
    monthly: 1,
    quarterly: 3,
    semiannual: 6,
    yearly: 12,
    annually: 12,
  };
  if (aliases[value]) return aliases[value];
  const match = value.match(/^(\d+)\s*months?$/);
  const parsed = match ? Number(match[1]) : Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
}

export async function handleSubscriptionPayment(body: any) {
  try {
    const transaction = body?.data?.transaction ?? body?.transaction;
    if (!transaction) return;

    const {
      id: transactionId,
      reference,
      amount,
      customerId: rawCustomerId,
      currency,
      state,
      paymentMethodDisplayText,
      paymentMethodExpiry,
      paymentMethodSubType,
      paymentMethodType,
      subscriptionId: rawSubscriptionId,
      textOnStatement,
      paymentMethodId,
    } = transaction;

    const subscriptionId =
      rawSubscriptionId ??
      body?.data?.subscription?.id ??
      body?.subscription?.id;

    if (state === PAYMENT_STATUS.PAYMENT_FAILED) {
      await handleFailedSubscriptionPayment(transaction, {
        subscriptionId,
        customerId: rawCustomerId,
      });
      return;
    }

    if (state !== PAYMENT_STATUS.PAYMENT_SUCCESS) return;

    const existingPayment =
      await db.query.subscriptionPaymentsHistory.findFirst({
        where: (t) => eq(t.transactionId, transactionId),
      });

    if (existingPayment?.status === ORDER_STATUS.COMPLETED) {
      logger.info('⚠️ Duplicate webhook ignored');
      return;
    }

    if (!transactionId) {
      logger.error(
        '⚠️ Missing transaction id in subscription webhook for reference:',
        reference,
      );
      return;
    }

    const existingSubByAgreement = subscriptionId
      ? await db.query.subscriptions.findFirst({
          where: (t) => eq(t.agreementId, subscriptionId),
        })
      : undefined;

    const customerId = rawCustomerId ?? existingSubByAgreement?.creatorId;
    if (!customerId) {
      logger.error(
        '⚠️ Missing customerId in subscription webhook for reference:',
        reference,
        'or subscription:',
        subscriptionId,
      );
      return;
    }

    const checkout = await resolveSubscriptionCheckout(
      reference,
      customerId,
      amount,
      currency ?? CURRENCY.DKK,
    );
    const planReference = checkout?.planId ?? reference;
    const billingMonths =
      checkout?.billingMonths ??
      parseBillingMonths(existingSubByAgreement?.billingPeriod);

    let plan: any;

    try {
      const [foundPlan] = await db
        .select()
        .from(plans)
        .where(eq(plans.id, planReference))
        .limit(1);

      if (foundPlan) {
        plan = foundPlan;
      }
    } catch {
      logger.error(
        'Error fetching plan for subscription payment:',
        reference,
        'or subscription:',
        subscriptionId,
      );
    }

    if (!plan && existingSubByAgreement) {
      const [p] = await db
        .select()
        .from(plans)
        .where(eq(plans.id, existingSubByAgreement.planId))
        .limit(1);
      plan = p;
    }

    if (!plan) {
      logger.error(
        'Plan not found for reference:',
        reference,
        'or subscription:',
        subscriptionId,
      );
      return;
    }

    let captureResult: any;
    try {
      captureResult = await capturePayment({
        transactionId,
        amount,
        idempotencyKey: `capture-${transactionId}`,
      });
    } catch (captureError) {
      logger.error(
        '❌ Subscription payment capture threw error:',
        transactionId,
        captureError,
      );
      await handleFailedSubscriptionPayment(transaction, {
        subscriptionId,
        customerId,
      });
      return;
    }

    if (captureResult?.success === false) {
      logger.error(
        '❌ Subscription payment capture failed:',
        transactionId,
        captureResult.errorCode,
      );
      await handleFailedSubscriptionPayment(transaction, {
        subscriptionId,
        customerId,
      });
      return;
    }

    const existingActiveSubscription =
      existingSubByAgreement?.creatorId === customerId
        ? existingSubByAgreement
        : await db.query.subscriptions.findFirst({
            where: (t) => and(eq(t.creatorId, customerId)),
          });

    if (
      existingActiveSubscription?.agreementId &&
      existingActiveSubscription.agreementId !== subscriptionId
    ) {
      await deleteSubscriptionService(customerId, {
        preserveCreatorPlan: true,
        notify: false,
      });
    }

    const formattedAmount = (amount / 100).toString();
    const processed = await db.transaction(async (tx) => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, customerId))
        .for('update');

      const existingPayment =
        await tx.query.subscriptionPaymentsHistory.findFirst({
          where: (t) => eq(t.transactionId, transactionId),
        });

      if (existingPayment?.status === ORDER_STATUS.COMPLETED) return false;

      const [pendingOffer] = await tx
        .select({
          planId: creatorPlans.planId,
          revision: creatorPlans.customSubscriptionRevision,
          state: creatorPlans.customSubscriptionStatus,
        })
        .from(creatorPlans)
        .where(
          and(
            eq(creatorPlans.creatorId, customerId),
            eq(creatorPlans.status, STATUS.ACTIVE),
            eq(creatorPlans.customSubscriptionStatus, 'pending'),
          ),
        )
        .orderBy(desc(creatorPlans.createdAt))
        .limit(1);
      const hasOtherPendingOffer =
        pendingOffer?.state === 'pending' &&
        !(
          checkout?.customRevision === pendingOffer.revision &&
          checkout?.planId === pendingOffer.planId
        );
      if (!hasOtherPendingOffer) {
        await tx
          .update(creatorPlans)
          .set({ status: STATUS.INACTIVE })
          .where(
            and(
              eq(creatorPlans.creatorId, customerId),
              eq(creatorPlans.status, STATUS.ACTIVE),
            ),
          );

        const [creatorPlan] = await tx
          .select()
          .from(creatorPlans)
          .where(
            and(
              eq(creatorPlans.creatorId, customerId),
              eq(creatorPlans.planId, plan.id),
            ),
          )
          .limit(1);

        const matchesCustomOffer =
          checkout?.customRevision != null &&
          creatorPlan?.customSubscriptionRevision === checkout.customRevision &&
          ['draft', 'pending'].includes(
            creatorPlan?.customSubscriptionStatus ?? '',
          );
        if (creatorPlan) {
          await tx
            .update(creatorPlans)
            .set({
              status: STATUS.ACTIVE,
              manuallyPaid: false,
              manualPaidExpiresAt: null,
              ...(matchesCustomOffer
                ? {
                    customSubscriptionStatus: 'paid',
                    customPreviousSettings: null,
                  }
                : {}),
            })
            .where(eq(creatorPlans.id, creatorPlan.id));
        } else {
          await tx.insert(creatorPlans).values({
            id: randomUUID(),
            creatorId: customerId,
            planId: plan.id,
            status: STATUS.ACTIVE,
          });
        }
      }

      const existingSubscription = await tx.query.subscriptions.findFirst({
        where: (t) => eq(t.creatorId, customerId),
      });

      const baseData = {
        planId: plan.id,
        creatorId: customerId,
        amount: formattedAmount,
        currency,
        status: 'paid' as const,
        isActive: true,
        billingPeriod:
          billingMonths === 1 ? plan.billingCycle : `${billingMonths} months`,
        startAt: new Date(),
        endAt: addBillingMonths(new Date(), billingMonths),
        paymentReference: transactionId,
        agreementId: subscriptionId,
        rawPayload: body,
        processedAt: new Date(),
      };

      const targetSubscriptionId = `sub_${subscriptionId}`;

      if (existingSubscription) {
        await tx
          .update(subscriptions)
          .set({
            nextPaymentAttemptAt: addBillingMonths(new Date(), billingMonths),
            ...baseData,
          })
          .where(eq(subscriptions.creatorId, customerId));
      } else {
        await tx.insert(subscriptions).values({
          id: targetSubscriptionId,
          invoiceNumber: reference,
          ...baseData,
        });
      }

      const paymentData = {
        id: `pay_${transactionId}`,
        subscriptionId: existingSubscription
          ? existingSubscription.id
          : targetSubscriptionId,
        creatorId: customerId,
        transactionId,
        amount: formattedAmount,
        currency,
        status: ORDER_STATUS.COMPLETED,
        paymentMethodType,
        cardNo: paymentMethodDisplayText,
        cardExpiry: paymentMethodExpiry,
        cardType: paymentMethodSubType,
        reference: textOnStatement,
        rawPayload: body,
        processedAt: new Date(),
      };
      if (existingPayment) {
        await tx
          .update(subscriptionPaymentsHistory)
          .set(paymentData)
          .where(eq(subscriptionPaymentsHistory.id, existingPayment.id));
      } else {
        await tx.insert(subscriptionPaymentsHistory).values(paymentData);
      }

      if (!hasOtherPendingOffer)
        await settleAdminBillingRequest(tx, {
          creatorId: customerId,
          planId: plan.id,
          transactionId,
          status: 'completed',
          customRevision: checkout?.customRevision,
          amount: formattedAmount,
          currency: currency ?? CURRENCY.DKK,
        });

      if (checkout && !checkout.paidAt)
        await tx
          .update(subscriptionCheckouts)
          .set({ paidAt: new Date() })
          .where(eq(subscriptionCheckouts.id, checkout.id));
      if (amount > 0 && !hasOtherPendingOffer) {
        await tx
          .update(users)
          .set({ subscriptionUpgradeRequired: false })
          .where(eq(users.id, customerId));
      }
      return true;
    });

    if (!processed) return;

    const [creator] = await db
      .select({ email: users.email, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, customerId))
      .limit(1);

    if (creator?.email) {
      runInBackground(
        sendTemplateEmail({
          to: creator.email,
          subject: mailSubject.SUBSCRIPTION_ACTIVATED,
          templateName: templateName.SUBSCRIPTION_ACTIVATED,
          variables: {
            ...subscriptionVatEmail(checkout),
            creator: {
              fullName: creator.fullName ?? '',
            },
            planName: plan.name ?? 'Abonnement',
            amount: formattedAmount,
            currency: currency ?? CURRENCY.DKK,
          },
        }),
      );
    }

    const existingCard = await db.query.userCardInfo.findFirst({
      where: and(
        eq(userCardInfo.userId, customerId || ''),
        eq(userCardInfo.paymentMethodId, paymentMethodId),
      ),
    });

    if (!existingCard) {
      const firstCard = await db.query.userCardInfo.findFirst({
        where: eq(userCardInfo.userId, customerId),
      });

      await db.insert(userCardInfo).values({
        id: randomUUID(),
        userId: customerId,
        paymentMethodId,
        cardNo: paymentMethodDisplayText,
        expireDate: paymentMethodExpiry,
        cardType: paymentMethodSubType,
        ePaySubscriptionId: subscriptionId || '',
        isDefault: !firstCard,
      });
    }

    logger.info('✅ Subscription processed successfully');
  } catch (error: any) {
    logger.error('❌ webhook error:', error);

    if (error instanceof Error) {
      logger.error('Message:', error.message);
      logger.error('Stack:', error.stack);
    }

    throw error;
  }
}

async function handleFailedSubscriptionPayment(
  transaction: any,
  fallbacks: { subscriptionId?: string; customerId?: string } = {},
) {
  try {
    const {
      id: transactionId,
      reference,
      amount,
      customerId: rawCustomerId,
      currency,
      subscriptionId: rawSubscriptionId,
      paymentMethodDisplayText,
      paymentMethodExpiry,
      paymentMethodSubType,
      paymentMethodType,
    } = transaction;

    const subscriptionId = rawSubscriptionId ?? fallbacks.subscriptionId;
    const existingSubByAgreement = subscriptionId
      ? await db.query.subscriptions.findFirst({
          where: (t) => eq(t.agreementId, subscriptionId),
        })
      : undefined;
    const customerId =
      rawCustomerId ??
      fallbacks.customerId ??
      existingSubByAgreement?.creatorId;

    if (!customerId) {
      logger.error(
        'Missing customerId for failed subscription payment:',
        reference,
        'or subscription:',
        subscriptionId,
      );
      return;
    }

    const checkout = await resolveSubscriptionCheckout(
      reference,
      customerId,
      amount,
      currency ?? CURRENCY.DKK,
    );
    const planReference = checkout?.planId ?? reference;

    logger.warn(
      `Subscription payment FAILED for customer ${customerId}, reference ${reference}`,
    );

    const existingPayment =
      await db.query.subscriptionPaymentsHistory.findFirst({
        where: (t) => eq(t.transactionId, transactionId),
      });

    if (existingPayment) {
      logger.info('⚠️ Duplicate failure webhook ignored');
      return;
    }

    const existingSub = await db.query.subscriptions.findFirst({
      where: (t) => eq(t.creatorId, customerId),
    });

    // A failed replacement checkout must not expire a different agreement.
    const failedExpiredRenewal =
      existingSub &&
      subscriptionId &&
      existingSub.agreementId === subscriptionId &&
      existingSub.endAt &&
      existingSub.endAt < new Date();

    if (failedExpiredRenewal) {
      await db
        .update(subscriptions)
        .set({
          status: PAYMENT_STATUS.OVERDUE,
          isActive: false,
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.id, existingSub.id));

      await db
        .update(creatorPlans)
        .set({ status: STATUS.INACTIVE })
        .where(
          and(
            eq(creatorPlans.creatorId, customerId),
            eq(creatorPlans.planId, existingSub.planId),
            eq(creatorPlans.status, STATUS.ACTIVE),
            eq(creatorPlans.manuallyPaid, false),
            // Keep pending custom offers available for another payment attempt.
            or(
              eq(creatorPlans.customSubscriptionRevision, 0),
              eq(creatorPlans.customSubscriptionStatus, 'paid'),
            ),
          ),
        );
    }

    const formattedAmount = (amount / 100).toString();

    let subscriptionIdForHistory: string;

    if (existingSub && existingSub.endAt && existingSub.endAt < new Date()) {
      subscriptionIdForHistory = existingSub.id;
    } else {
      subscriptionIdForHistory =
        existingSub?.id ?? `sub_${subscriptionId ?? reference}`;

      if (!existingSub) {
        let planIdForNewSub: string | null = null;

        try {
          const [foundPlan] = await db
            .select()
            .from(plans)
            .where(eq(plans.id, planReference))
            .limit(1);

          if (foundPlan) {
            planIdForNewSub = foundPlan.id;
          }
        } catch {
          logger.error(
            'Error fetching plan for failed subscription payment:',
            reference,
          );
        }

        if (!planIdForNewSub && existingSubByAgreement?.planId) {
          const [p] = await db
            .select()
            .from(plans)
            .where(eq(plans.id, existingSubByAgreement.planId))
            .limit(1);

          if (p?.id) {
            planIdForNewSub = p.id;
          }
        }

        if (!planIdForNewSub) {
          logger.warn(
            'Plan not found for failed subscription payment, skipping subscription record creation',
          );
        } else {
          await db.insert(subscriptions).values({
            id: subscriptionIdForHistory,
            planId: planIdForNewSub,
            creatorId: customerId,
            amount: (amount / 100).toString(),
            currency: currency ?? CURRENCY.DKK,
            status: PAYMENT_STATUS.OVERDUE,
            invoiceNumber: reference,
            billingPeriod: MONTHLY,
            startAt: new Date(),
            endAt: new Date(),
            isActive: false,
            paymentReference: transactionId,
            agreementId: subscriptionId ?? null,
            rawPayload: transaction,
            processedAt: new Date(),
          });
        }
      }
    }

    await db.insert(subscriptionPaymentsHistory).values({
      id: `pay_${transactionId}`,
      subscriptionId: subscriptionIdForHistory,
      creatorId: customerId,
      transactionId,
      amount: formattedAmount,
      currency,
      status: ORDER_STATUS.FAILED,
      paymentMethodType,
      cardNo: paymentMethodDisplayText,
      cardExpiry: paymentMethodExpiry,
      cardType: paymentMethodSubType,
      rawPayload: transaction,
      processedAt: new Date(),
    });

    // ePay's subscription reference is the assigned plan ID.
    if (reference) {
      await settleAdminBillingRequest(db, {
        creatorId: customerId,
        planId: planReference,
        transactionId,
        status: 'failed',
        customRevision: checkout?.customRevision,
        amount: formattedAmount,
        currency: currency ?? CURRENCY.DKK,
      });
    }

    const [creator] = await db
      .select({ email: users.email, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, customerId))
      .limit(1);

    if (creator?.email) {
      runInBackground(
        sendTemplateEmail({
          to: creator.email,
          subject: mailSubject.SUBSCRIPTION_PAYMENT_FAILED,
          templateName: templateName.SUBSCRIPTION_PAYMENT_FAILED,
          variables: {
            creator: {
              fullName: creator.fullName ?? '',
            },
            amount: formattedAmount,
            currency: currency ?? CURRENCY.DKK,
            paymentMethod: paymentMethodDisplayText ?? 'N/A',
          },
        }),
      );
    }

    const adminEmail =
      process.env.ADMIN_EMAIL ?? process.env.SENDER_EMAIL ?? '';

    if (adminEmail) {
      runInBackground(
        sendTemplateEmail({
          to: adminEmail,
          subject: mailSubject.SUBSCRIPTION_PAYMENT_FAILED_ADMIN,
          templateName: templateName.SUBSCRIPTION_PAYMENT_FAILED_ADMIN,
          variables: {
            creator: {
              fullName: creator?.fullName ?? UNKNOWN,
              email: creator?.email ?? UNKNOWN,
            },
            amount: formattedAmount,
            currency: currency ?? CURRENCY.DKK,
            paymentMethod: paymentMethodDisplayText ?? 'N/A',
            customerId,
          },
        }),
      );
    }
  } catch (error: any) {
    logger.error('Failed subscription payment handler error:', error);

    if (error instanceof Error) {
      logger.error('Message:', error.message);
      logger.error('Stack:', error.stack);
    }
  }
}
