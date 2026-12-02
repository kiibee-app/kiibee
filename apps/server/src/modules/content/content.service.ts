import { createContent } from './services/createContent.service';
import { Injectable } from '@nestjs/common';
import { getContentCategoriesService } from './services/getContentCategories.service';
import { getContentTypesService } from './services/getContentTypes.service';
import { assignUserCategoriesService } from './services/assignUserCategories.service';
import { CreateContentDto, UpdateContentDto } from './content.dto';
import { getContentByCollectionIdService } from './services/getContentByCollectionId.service';
import { reorderCollectionContentsService } from './services/reorderCollectionContents.service';
import { updateContentService } from './services/updateContent.service';
import { getContentByIdService } from './services/getContentById.service';
import { deleteContentService } from './services/delete.content.service';
import { rejectContentService } from './services/rejectContent.service';
import { makeContentFreeService } from './services/makeContentFree.service';
import {
  contentAppearanceService,
  getContentAppearanceService,
} from './services/contentAppearance.service';
import { ContentAppearanceDto } from './dto/contentAppearance.dto';
import { RejectContentDto } from './dto/rejectContent.dto';
import {
  createOrUpdateContentSetting,
  getContentSettingByUserId,
} from './services/contentSetting.service';
import { ContentSettingDto } from './dto/contentSetting.dto';
import {
  GetAllContentsFilter,
  getAllContentsService,
  SortField,
} from './services/getAllContents.service';
import { getSingleContentService } from './services/getSingleContent.service';
import { getRelatedCollectionContentService } from './services/getRelatedCollectionContent.service';
import { getPublicCollectionService } from './services/getPublicCollection.service';
import { getAdminCreatorContentsService } from './services/getAdminCreatorContents.service';
import { getAdminContentEngagementService } from './services/getAdminContentEngagement.service';
import { verifyContentAccessCode } from './services/verifyContentAccessCode.service';

@Injectable()
export class ContentService {
  async getContentCategories() {
    return getContentCategoriesService();
  }
  async getContentTypes() {
    return getContentTypesService();
  }
  async assignUserCategories(payload: {
    userId: string;
    categoryIds: string[];
    typeIds: string[];
  }) {
    return assignUserCategoriesService(payload);
  }

  async createContentService(dto: CreateContentDto, creatorId: string) {
    return createContent(dto, creatorId);
  }

  async getContentByCollectionIdService(id: string) {
    return getContentByCollectionIdService(id);
  }

  async reorderCollectionContents(
    collectionId: string,
    contentIds: string[],
    creatorId: string,
  ) {
    return reorderCollectionContentsService(
      collectionId,
      contentIds,
      creatorId,
    );
  }

  async updateContentService(
    contentId: string,
    dto: UpdateContentDto,
    creatorId: string,
  ) {
    return updateContentService(contentId, dto, creatorId);
  }

  async getContentByIdService(contentId: string) {
    return getContentByIdService(contentId);
  }

  async deleteContentService(contentId: string) {
    return deleteContentService(contentId);
  }

  async rejectContentService(contentId: string, dto: RejectContentDto) {
    return rejectContentService(contentId, dto.reason);
  }

  async ContentAppearanceService(userId: string, dto: ContentAppearanceDto) {
    return contentAppearanceService(userId, dto);
  }

  async getContentAppearanceService(userId: string) {
    return getContentAppearanceService(userId);
  }

  async getContentSettingByUserId(userId: string) {
    return getContentSettingByUserId(userId);
  }

  async createOrUpdateContentSetting(userId: string, dto: ContentSettingDto) {
    return createOrUpdateContentSetting(userId, dto);
  }

  async getAllContents(
    limit: number,
    search: string,
    sort: SortField,
    filter: GetAllContentsFilter,
    viewerId?: string,
  ) {
    return getAllContentsService(limit, search, sort, filter, viewerId);
  }

  async getSingleContent(
    contentId: string,
    userId: string,
    creatorSlug?: string,
    collectionSlug?: string,
    cookie?: string,
  ) {
    return getSingleContentService(
      contentId,
      userId,
      creatorSlug,
      collectionSlug,
      cookie,
    );
  }

  async getRelatedCollectionContent(contentId: string, viewerId?: string) {
    return getRelatedCollectionContentService(contentId, viewerId);
  }

  async getPublicCollectionService(
    collectionId: string,
    viewerId?: string,
    cookie?: string,
  ) {
    return getPublicCollectionService(collectionId, viewerId, cookie);
  }

  async getAdminCreatorContents(creatorId: string) {
    return getAdminCreatorContentsService(creatorId);
  }

  async getAdminContentEngagement(contentId: string) {
    return getAdminContentEngagementService(contentId);
  }

  async verifyContentAccessCode(
    contentId: string,
    code: string,
    userId?: string,
    onGuest?: (hash: string, duration: string | null) => void,
  ) {
    return verifyContentAccessCode(contentId, code, userId, onGuest);
  }

  async makeContentFreeService(contentId: string) {
    return makeContentFreeService(contentId);
  }
}
