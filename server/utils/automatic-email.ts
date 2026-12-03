import { prisma } from './prisma';
import { automaticEmailEnabled } from '../../shared/utils/automatic-email-preference';

/** Recipient ID, never sender ID or an untrusted client-provided email address.
 * Read fresh from DB immediately before automatic delivery. A read failure must
 * reject, not silently opt the recipient back in. */
export async function maySendAutomaticEmail(recipientId: number): Promise<boolean> {
  if (!Number.isSafeInteger(recipientId) || recipientId <= 0) {
    throw new Error('Invalid automatic email recipient');
  }
  const row = await prisma.userPreference.findUnique({
    where: { userId: recipientId }, select: { data: true },
  });
  return automaticEmailEnabled(row?.data);
}
