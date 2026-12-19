import { sendTemplateEmail } from 'src/lib/sendTemplateEmail';
import { logger } from 'src/logger/logger';
import { escapeHtml } from 'src/utils/escapeHtml';
import { mailSubject, templateName } from 'src/utils/mailServiceConstant';
import { payoutInfoService } from './payoutInfo.service';

export async function notifyAdminPayoutRequest(
  payoutId: string,
): Promise<void> {
  const payout = await payoutInfoService(payoutId);
  const sent = await sendTemplateEmail({
    to: 'info@kiibee.dk',
    subject: mailSubject.PAYOUT_REQUESTED_ADMIN,
    templateName: templateName.PAYOUT_REQUESTED_ADMIN,
    variables: {
      creator: {
        fullName: escapeHtml(payout.creator.fullName || 'Ikke oplyst'),
        email: escapeHtml(payout.creator.email || 'Ikke oplyst'),
      },
      requestId: escapeHtml(payout.id),
      rawAmount: escapeHtml(String(payout.rawAmount)),
      payableAmount: escapeHtml(String(payout.payableAmount)),
      currency: escapeHtml(payout.currency || 'DKK'),
    },
  });
  if (!sent) {
    logger.error(
      `Failed to send admin payout request notification: ${payout.id}`,
    );
  }
}
