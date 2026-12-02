import { getProfilePaymentState } from 'src/utils/profilePayment';
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { db } from 'src/database/db';
import { mediaFiles } from 'src/database/schema/content/mediaFiles.schema';
import { collectionItems } from 'src/database/schema/content/collectionItems.schema';
import { userContentAccess } from 'src/database/schema/access/userContentAccess.schema';
import { contentAccessRequests } from 'src/database/schema/marketing/contentAccessRequests.schema';
import { users } from 'src/database/schema/users/users.schema';
import { and, eq, or, isNull, gt, sql } from 'drizzle-orm';
import { ACCESS_TYPE, STATUS, ROLE } from 'src/utils/constant';

@Injectable()
export class CheckMediaAccessGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId = request.user?.userId || request.user?.id;

    const mediaId =
      request.params?.id ||
      request.params?.mediaId ||
      request.params?.contentId ||
      request.body?.id ||
      request.body?.mediaId ||
      request.body?.contentId ||
      request.query?.id ||
      request.query?.mediaId ||
      request.query?.contentId;

    const mediaKey =
      request.params?.key ||
      request.query?.key ||
      request.query?.uid ||
      request.body?.key;

    if (!mediaId && !mediaKey) {
      throw new BadRequestException('Media ID or key is required');
    }

    const whereClause = mediaId
      ? eq(mediaFiles.id, mediaId)
      : eq(mediaFiles.fileKey, mediaKey!);

    const mediaFile = await db.query.mediaFiles.findFirst({
      where: whereClause,
      columns: {
        id: true,
        creatorId: true,
        accessType: true,
        isDeleted: true,
        isPublished: true,
        visibility: true,
      },
    });

    if (!mediaFile) {
      throw new NotFoundException('Media not found');
    }

    if (!userId) {
      const profile = await getProfilePaymentState(
        mediaFile.creatorId,
        undefined,
        request.headers.cookie,
      );
      if (
        !mediaFile.isDeleted &&
        mediaFile.isPublished &&
        mediaFile.visibility === 'public' &&
        profile.codeRequired &&
        profile.hasAccess
      ) {
        request.mediaFile = mediaFile;
        return true;
      }
      throw new UnauthorizedException('Authentication required');
    }

    if (String(request.user?.role || '').toLowerCase() === ROLE.ADMIN) {
      request.mediaFile = mediaFile;
      return true;
    }

    if (mediaFile.creatorId === userId) {
      request.mediaFile = mediaFile;
      return true;
    }

    const [creator] = await db
      .select({ isDeleted: users.isDeleted })
      .from(users)
      .where(eq(users.id, mediaFile.creatorId))
      .limit(1);
    if (!creator || creator.isDeleted)
      throw new NotFoundException('Creator not found');
    const profile = await getProfilePaymentState(mediaFile.creatorId, userId);
    if (profile.required || profile.codeRequired) {
      if (!profile.hasAccess)
        throw new ForbiddenException(
          'A channel pass is required to access this content',
        );
      if (mediaFile.isDeleted) throw new NotFoundException('Media not found');
      request.mediaFile = mediaFile;
      return true;
    }

    const now = new Date();
    const directAccessRows = await db
      .select({ id: userContentAccess.id })
      .from(userContentAccess)
      .where(
        and(
          eq(userContentAccess.userId, userId),
          eq(userContentAccess.mediaFileId, mediaFile.id),
          or(
            isNull(userContentAccess.rentExpiresAt),
            gt(userContentAccess.rentExpiresAt, now),
          ),
        ),
      )
      .limit(1);

    const hasDirectAccess = directAccessRows.length > 0;

    const collectionAccessRows = await db
      .select({ id: userContentAccess.id })
      .from(userContentAccess)
      .innerJoin(
        collectionItems,
        eq(collectionItems.collectionId, userContentAccess.collectionId),
      )
      .where(
        and(
          eq(userContentAccess.userId, userId),
          isNull(userContentAccess.mediaFileId),
          eq(collectionItems.mediaFileId, mediaFile.id),
          or(
            isNull(userContentAccess.rentExpiresAt),
            gt(userContentAccess.rentExpiresAt, now),
          ),
        ),
      )
      .limit(1);

    const hasCollectionAccess = collectionAccessRows.length > 0;

    const emailAccessRows =
      mediaFile.accessType === ACCESS_TYPE.EMAIL_GATED
        ? await db
            .select({ id: contentAccessRequests.id })
            .from(contentAccessRequests)
            .innerJoin(
              users,
              sql`lower(${users.email}) = lower(${contentAccessRequests.viewerEmail})`,
            )
            .where(
              and(
                eq(users.id, userId),
                eq(contentAccessRequests.contentId, mediaFile.id),
                eq(contentAccessRequests.status, STATUS.APPROVED),
              ),
            )
            .limit(1)
        : [];

    const hasEmailAccess = emailAccessRows.length > 0;

    const hasImmediateAccess =
      mediaFile.accessType === ACCESS_TYPE.FREE ||
      (mediaFile.isDeleted &&
        (hasDirectAccess || hasCollectionAccess || hasEmailAccess));

    if (hasImmediateAccess) {
      request.mediaFile = mediaFile;
      return true;
    }

    if (mediaFile.isDeleted) {
      throw new NotFoundException('Media not found');
    }

    if (!hasDirectAccess && !hasCollectionAccess && !hasEmailAccess) {
      throw new ForbiddenException(
        'Access denied. You do not have permission to access this media.',
      );
    }

    request.mediaFile = mediaFile;
    return true;
  }
}
