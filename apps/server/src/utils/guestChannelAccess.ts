import { createHash } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { channelCodeHashes } from './channelCodeAccess';

const cookieName = (creatorId: string) => `kiibee_channel_${creatorId}`;
const fingerprint = (hash: string) =>
  createHash('sha256').update(hash).digest('hex');

export function createGuestChannelCookie(
  creatorId: string,
  hash: string,
  duration: string | null,
): string {
  const months = duration ? Number(duration.split('_')[0]) : null;
  if (months !== null && (!Number.isFinite(months) || months <= 0))
    throw new Error('Invalid channel access duration');
  const seconds = months === null ? undefined : months * 30 * 86400;
  const token = jwt.sign(
    { purpose: 'guest-channel', creatorId, hash: fingerprint(hash) },
    process.env.JWT_ACCESS_SECRET!,
    seconds ? { expiresIn: seconds } : {},
  );
  const cookiePolicy =
    process.env.NODE_ENV === 'production'
      ? 'SameSite=None; Secure'
      : 'SameSite=Lax';
  return `${cookieName(creatorId)}=${token}; Path=/; HttpOnly; ${cookiePolicy}${seconds ? `; Max-Age=${seconds}` : ''}`;
}

export function hasGuestChannelAccess(
  header: string | undefined,
  creatorId: string,
  stored: string | null,
): boolean {
  if (!header || !stored) return false;
  const value = header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName(creatorId)}=`))
    ?.slice(cookieName(creatorId).length + 1);
  if (!value) return false;
  try {
    const payload = jwt.verify(
      value,
      process.env.JWT_ACCESS_SECRET!,
    ) as jwt.JwtPayload;
    return (
      payload.purpose === 'guest-channel' &&
      payload.creatorId === creatorId &&
      channelCodeHashes(stored).some(
        (hash) => fingerprint(hash) === payload.hash,
      )
    );
  } catch {
    return false;
  }
}
