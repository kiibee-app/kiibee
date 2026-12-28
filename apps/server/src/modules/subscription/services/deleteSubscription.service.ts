import axios from 'axios';
import { HttpException, HttpStatus } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { db } from 'src/database/db';
import { creatorPlans, plans } from 'src/database/schema';
import { subscriptions } from 'src/database/schema/subscription/subscriptionInvoices.schema';
import { users } from 'src/database/schema/users/users.schema';
import { logger } from 'src/logger/logger';
import { fail } from 'src/utils/sendResponse';
import { externalApi } from 'src/utils/extranalApi';
import { sendTemplateEmail } from 'src/lib/sendTemplateEmail';
import { mailSubject, templateName } from 'src/utils/mailServiceConstant';
import { runInBackground } from 'src/utils/backgroundTask';

const INACTIVE_AGREEMENT_STATES = new Set([
  'STOPPED',
  'CANCELLED',
  'CANCELED',
  'DISABLED',
]);

const extractAgreementCustomerId = (item: any): string | undefined =>
  item?.billingAgreement?.customerId ??
  item?.subscription?.customerId ??
  item?.customer?.id ??
  item?.customerId;

const extractAgreementState = (item: any): string =>
  String(
    item?.billingAgreement?.state ??
      item?.billingAgreement?.status ??
      item?.state ??
      item?.status ??
      '',
  ).toUpperCase();

export const stopOtherCustomerBillingAgreements = async (
  customerId: string,
  options: {
    keepSubscriptionId?: string | null;
    knownSubscriptionIds?: string[];
  } = {},
) => {
  const known = new Set((options.knownSubscriptionIds ?? []).filter(Boolean));
  const stopped: string[] = [];
  const failed: string[] = [];
  const seenAgreementIds = new Set<string>();
  const authHeaders = {
    Accept: 'application/json',
    Authorization: `Bearer ${process.env.EPAY_API_KEY}`,
  };

  let nextUrl: string | undefined = externalApi.getBillingAgreements;
  let pagesFetched = 0;

  while (nextUrl && pagesFetched < 20) {
    pagesFetched += 1;
    const { data: agreements } = await axios.get(nextUrl, {
      headers: authHeaders,
    });
    const items: any[] = Array.isArray(agreements?.items)
      ? agreements.items
      : [];

    for (const item of items) {
      const agreement = item?.billingAgreement ?? item;
      const agreementId = agreement?.id;
      const agreementSubId =
        agreement?.subscriptionId ?? item?.subscription?.id;
      if (!agreementId || seenAgreementIds.has(agreementId)) continue;
      seenAgreementIds.add(agreementId);

      if (
        options.keepSubscriptionId &&
        agreementSubId === options.keepSubscriptionId
      ) {
        continue;
      }

      const belongsToCustomer =
        (agreementSubId && known.has(agreementSubId)) ||
        extractAgreementCustomerId(item) === customerId;
      if (!belongsToCustomer) continue;

      if (INACTIVE_AGREEMENT_STATES.has(extractAgreementState(item))) {
        continue;
      }

      try {
        await axios.post(
          externalApi.stopAgreement(agreementId),
          {},
          { headers: authHeaders },
        );
        stopped.push(agreementId);
        logger.info('ePay duplicate/old billing agreement stopped', {
          customerId,
          agreementId,
          subscriptionId: agreementSubId,
        });
      } catch (error: any) {
        failed.push(agreementId);
        logger.error('Failed to stop ePay billing agreement', {
          customerId,
          agreementId,
          subscriptionId: agreementSubId,
          error: error?.response?.data || error?.message,
        });
      }
    }

    const nextLink =
      agreements?.nextPageUrl ??
      agreements?.next ??
      agreements?.links?.next ??
      undefined;
    nextUrl =
      typeof nextLink === 'string' && nextLink.startsWith('http')
        ? nextLink
        : undefined;
  }

  return { stopped, failed };
};

export const deleteSubscriptionService = async (
  userId: string,
  options: {
    preserveCreatorPlan?: boolean;
    notify?: boolean;
    subscriptionId?: string;
    keepSubscriptionId?: string;
  } = {},
) => {
  try {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      return fail('User not found', HttpStatus.NOT_FOUND);
    }

    const [currentSubscription] = await db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.creatorId, userId),
          options.subscriptionId
            ? eq(subscriptions.id, options.subscriptionId)
            : undefined,
        ),
      )
      .limit(1);

    if (!currentSubscription) {
      return fail(
        'No active paid subscription found for the user',
        HttpStatus.NOT_FOUND,
      );
    }

    const subscriptionId = currentSubscription.agreementId;

    const data = await stopOtherCustomerBillingAgreements(userId, {
      keepSubscriptionId: options.keepSubscriptionId,
      knownSubscriptionIds: subscriptionId ? [subscriptionId] : [],
    });

    if (data.failed.length > 0) {
      return fail(
        'Failed to stop one or more billing agreements',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    if (data.stopped.length === 0 && !options.preserveCreatorPlan) {
      logger.warn('No active billing agreement found to stop on ePay', {
        userId,
        subscriptionId,
      });
    }

    logger.info('ePay subscription stopped', data);

    await db.transaction(async (trx) => {
      await trx
        .update(subscriptions)
        .set({
          isActive: false,
        })
        .where(eq(subscriptions.id, currentSubscription.id));

      if (!options.preserveCreatorPlan)
        await trx
          .delete(creatorPlans)
          .where(eq(creatorPlans.creatorId, userId));
    });

    if (user.email && options.notify !== false) {
      // Find plan name
      let planName = 'Abonnement';
      if (currentSubscription.planId) {
        const [plan] = await db
          .select({ name: plans.name })
          .from(plans)
          .where(eq(plans.id, currentSubscription.planId))
          .limit(1);
        if (plan?.name) {
          planName = plan.name;
        }
      }

      runInBackground(
        sendTemplateEmail({
          to: user.email,
          subject: mailSubject.SUBSCRIPTION_CANCELLED,
          templateName: templateName.SUBSCRIPTION_CANCELLED,
          variables: {
            creator: user,
            planName: planName,
          },
        }),
      );
    }

    return {
      success: true,
      message: 'Subscription cancelled successfully',
      data,
    };
  } catch (error: any) {
    logger.error(
      'Error deleting subscription:',
      error?.response?.data || error,
    );

    if (error instanceof HttpException) {
      throw error;
    }

    return fail(
      error?.response?.data?.message || 'Failed to delete subscription',
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }
};
