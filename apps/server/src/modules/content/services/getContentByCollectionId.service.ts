import { HttpException, HttpStatus } from '@nestjs/common';
import { db } from 'src/database/db';
import { collectionItems, contentTypes, mediaFiles } from 'src/database/schema';
import { logger } from 'src/logger/logger';
import { fail, success } from 'src/utils/sendResponse';
import { and, eq, desc, asc } from 'drizzle-orm';

export const getContentByCollectionIdService = async (collectionId: string) => {
  try {
    if (!collectionId) {
      return fail('Collection ID is required', HttpStatus.BAD_REQUEST);
    }

    const contentItems = await db
      .select({
        id: mediaFiles.id,
        title: mediaFiles.title,
        slug: mediaFiles.slug,
        description: mediaFiles.description,
        visibility: mediaFiles.visibility,
        isPublished: mediaFiles.isPublished,
        createdAt: mediaFiles.createdAt,
        accessType: mediaFiles.accessType,
        buyPrice: mediaFiles.buyPrice,
        rentPrice: mediaFiles.rentPrice,
        hasPassword: mediaFiles.passwordHash,

        contentTypeName: contentTypes.name,
        contentUrl: mediaFiles.contentUrl,
        sortOrder: collectionItems.sortOrder,
      })
      .from(mediaFiles)
      .innerJoin(
        collectionItems,
        eq(collectionItems.mediaFileId, mediaFiles.id),
      )
      .leftJoin(contentTypes, eq(contentTypes.id, mediaFiles.contentTypeId))
      .where(
        and(
          eq(collectionItems.collectionId, collectionId),
          eq(mediaFiles.isDeleted, false),
        ),
      )
      .orderBy(asc(collectionItems.sortOrder), desc(mediaFiles.createdAt));

    const responseData = contentItems.map((item) => ({
      id: item.id,
      title: item.title,
      slug: item.slug,
      description: item.description,
      contentType: item.contentTypeName || 'Unknown',
      contentUrl: item.contentUrl,
      accessType: item.accessType,
      buyPrice: item.buyPrice,
      rentPrice: item.rentPrice,
      hasPassword: Boolean(item.hasPassword),
      isPublished: item.isPublished,
      visibility:
        item.visibility.charAt(0).toUpperCase() + item.visibility.slice(1),
      createdAt: item.createdAt,
      sortOrder: item.sortOrder,
    }));

    return success(responseData, 'Content items retrieved successfully');
  } catch (error) {
    logger.error('Failed to fetch content:', error);

    if (error instanceof HttpException) {
      throw error;
    }

    return fail('Failed to fetch content', HttpStatus.INTERNAL_SERVER_ERROR);
  }
};
