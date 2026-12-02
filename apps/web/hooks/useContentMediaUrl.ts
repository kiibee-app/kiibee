"use client";

import { useCallback, useMemo } from "react";
import { useGetAPI } from "@/lib/http/api/getApi";
import { axiosClient } from "@/lib/http/axiosClient";
import { API } from "@/lib/http/api/endpoints";
import {
  CONTENT_MEDIA_QUERY_KEYS,
  type ContentDetailItem,
  type ContentMediaUrlResponse,
  getContentMediaKey,
  getContentType,
  resolveContentPlaybackUrl,
} from "@/utils/contentApi";
import { extractCloudflareStreamVideoId } from "@/utils/media";
import { readStoredLoginUser } from "@/hooks/auth/useLogin";
import { isFreeContentItem } from "@/utils/contentPricingActions";
import { useViewerContentAccess } from "@/hooks/useViewerContentAccess";
import { FORMAT_TYPE } from "@/utils/types";

export function useContentMediaUrl(
  content: ContentDetailItem | undefined,
  warmReader = false,
) {
  const contentType = content && getContentType(content);

  const contentMediaKey = content && getContentMediaKey(content);
  const cloudflareVideoId = extractCloudflareStreamVideoId(contentMediaKey);

  const { hasCollectionAccess: hasChannelAccess } = useViewerContentAccess(
    content?.id ?? "",
    content?.creatorId,
    content?.collectionId,
  );
  const guestFreeContent =
    !readStoredLoginUser()?.id &&
    !hasChannelAccess &&
    content &&
    isFreeContentItem(content) &&
    !content.isPaidCollection;
  const mediaEndpoint =
    contentType === FORMAT_TYPE.VIDEO && cloudflareVideoId
      ? guestFreeContent
        ? API.media.freeVideoStream
        : API.media.videoStream
      : guestFreeContent
        ? API.media.freeFileSignedUrl
        : API.media.fileSignedUrl;

  const canFetchMedia =
    Boolean(contentMediaKey) && contentType !== FORMAT_TYPE.WEB;

  const preloadReader =
    warmReader &&
    (contentType === FORMAT_TYPE.PDF || contentType === FORMAT_TYPE.EPUB);
  // File signatures are issued for four hours. Refresh before they expire.
  const reuseWindow = preloadReader ? 3 * 60 * 60_000 : 60_000;

  const {
    data: mediaResponse,
    isLoading,
    dataUpdatedAt,
    refetch,
  } = useGetAPI<ContentMediaUrlResponse>(
    mediaEndpoint,
    { [CONTENT_MEDIA_QUERY_KEYS.KEY]: contentMediaKey },
    {
      enabled: preloadReader && canFetchMedia,
      staleTime: reuseWindow,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  );

  const previewMediaUrl = useMemo(() => {
    if (!content) return undefined;
    const signedUrl =
      mediaResponse?.url ||
      mediaResponse?.iframeUrl ||
      mediaResponse?.streamUrl;

    return resolveContentPlaybackUrl(content, signedUrl) || undefined;
  }, [content, mediaResponse]);

  const fetchMediaUrl = useCallback(async () => {
    if (!canFetchMedia) return previewMediaUrl;
    const isDocument =
      contentType === FORMAT_TYPE.PDF || contentType === FORMAT_TYPE.EPUB;
    const recordDocumentSession = async () => {
      if (isDocument && content?.accessInfo?.accessType === "rented") {
        await axiosClient.post("/media/rental-stream", {
          contentId: content.id,
        });
      }
    };
    // Reuse a recently issued link when the viewer is reopened.
    if (mediaResponse && Date.now() - dataUpdatedAt < reuseWindow) {
      await recordDocumentSession();
      return previewMediaUrl;
    }

    const result = await refetch();
    if (result.error) throw result.error;
    await recordDocumentSession();
    const signedUrl =
      result.data?.url || result.data?.iframeUrl || result.data?.streamUrl;

    return resolveContentPlaybackUrl(content, signedUrl) || previewMediaUrl;
  }, [
    canFetchMedia,
    content,
    contentType,
    previewMediaUrl,
    mediaResponse,
    dataUpdatedAt,
    refetch,
    reuseWindow,
  ]);

  return {
    contentType,
    previewMediaUrl,
    hasSignedMedia: Boolean(mediaResponse?.url),
    isLoading,
    canFetchMedia,
    fetchMediaUrl,
  } as const;
}
