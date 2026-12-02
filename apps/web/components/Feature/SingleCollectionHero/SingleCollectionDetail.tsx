"use client";

import { useChannelOwnerAccess } from "@/hooks/useChannelOwnerAccess";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Image from "@/components/UI/SafeImage";
import { useTranslation } from "react-i18next";
import SingleCollectionHero from "@/components/Feature/SingleCollectionHero";
import CollectionContent from "@/components/Feature/SingleCollectionHero/CollectionContent";
import GenericSpinner from "@/components/UI/GenericSpinner";
import { useTutorialCollectionLookup } from "@/hooks/useTutorialVideos";
import { usePublicCollectionContent } from "@/hooks/usePublicCollectionContent";
import AccessGate, {
  CreatorAccessGrantedModal,
} from "@/components/Feature/AccessGate";
import { useCollectionAccessGate } from "@/hooks/useCollectionAccessGate";
import { useCreatorAccessGate } from "@/hooks/useCreatorAccessGate";
import { useViewerCollectionAccess } from "@/hooks/useViewerContentAccess";
import {
  VARIANT_CONTENT,
  ORDER_TYPES,
  PAYMENT_QUERY_KEY,
  PAYMENT_ITEM_TYPE_QUERY_KEY,
  STATUS_TONE,
  VIEW,
  CONTENT_COLLECTION_QUERY_KEY,
  VIEWER_SECTION,
  VIEWER_SECTION_VALUES,
  ROLE_CREATOR,
  UNDEFINED_STRING,
  REDIRECT_NEXT_QUERY_PARAM,
  ACTION_LOGIN,
  ACTION_SIGNUP,
  REGISTER_SOURCE,
  TYPE_CODE,
  HASH_BUY,
  EVENT_HASHCHANGE,
} from "@/utils/Constants";
import { COLLECTION_ACCESS_STATUS } from "@/utils/viewerRented";
import { useLogout } from "@/hooks/auth/useLogout";
import { axiosClient } from "@/lib/http/axiosClient";
import {
  HeroWrapper,
  TopBar,
  BackButtonWrapper,
} from "@/components/Feature/SingleCollectionHero/styles";
import GenericEmptyState from "@/components/UI/GenericEmptyState";
import { BackButtonIcon } from "@/assets/icons";
import {
  resolveCollectionPricing,
  isPaidCollection,
  getContentDetailPricingActions,
  getPricingLabels,
} from "@/utils/contentPricingActions";
import { useGetAPI } from "@/lib/http/api/getApi";
import { useApiErrorMessage } from "@/lib/http/useApiErrorMessage";
import { API } from "@/lib/http/api/endpoints";
import { useCreateCollectionOrder } from "@/hooks/useCreateCollectionOrder";
import { savePaymentReturnUrl } from "@/utils/paymentReturn";
import {
  type CollectionsApiResponse,
  getCollectionRows,
} from "@/hooks/contents/collectionApi";
import type { PricingAction } from "@/types/collectionsType";
import {
  convertRentDurationToHours,
  calculateRentalExpiryDate,
} from "@/utils/formatDate";
import { resolvePublicMediaUrl } from "@/utils/media";
import { useCreatorPublicProfile } from "@/hooks/creators/useExploreCreators";
import { NAV } from "@/utils/translationKeys";
import { useStoredLoginUser } from "@/hooks/auth/useStoredLoginUser";
import { readStoredLoginUser } from "@/hooks/auth/useLogin";
import PurchaseModal from "@/components/Feature/SingleContentPage/PurchaseModal";
import { LoginRequiredModal, GenericModal } from "@/components/UI/Modals";
import SuccessModalIcon from "@/components/UI/Modals/SuccessModalIcon";
import { MODAL_ALIGN, isBrowser } from "@/utils/ui";
import { toast } from "react-toastify";
import {
  PATHS,
  pathPublicCollection,
  slugifyContentTitle,
  cleanCollectionSlug,
} from "@/utils/path";
import { CREATORS_LABELS, VIEWER_VIEW_VALUES } from "@/utils/SidebarItems";
import { Section } from "@/app/styles";
import logo from "@/assets/icons/Kiibee_logo_mark_black.svg";
import { getPublicCreatorProfilePath } from "@/utils/creatorChannel";

type Props = {
  collectionId: string;
  creatorId?: string | null;
  creatorSlug?: string | null;
  onBack?: () => void;
  showBack?: boolean;
  embedded?: boolean;
  onSelectContent?: (contentId: string) => void;
};

export default function SingleCollectionDetail({
  collectionId,
  creatorId: publicCreatorId = null,
  creatorSlug = null,
  onBack,
  showBack = true,
  embedded = false,
  onSelectContent,
}: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const id = collectionId;
  const user = useStoredLoginUser();
  const { getErrorMessage } = useApiErrorMessage();

  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [isLoginModalVisible, setLoginModalVisible] = useState(false);
  const [showCreatorModal1, setShowCreatorModal1] = useState(false);
  const [showCreatorModal2, setShowCreatorModal2] = useState(false);
  const [creatorModal2Action, setCreatorModal2Action] = useState<
    typeof ACTION_LOGIN | typeof ACTION_SIGNUP | null
  >(null);
  const { logout, isPending: isLoggingOut } = useLogout();

  const handleConfirmModal2 = async () => {
    const returnUrl =
      typeof window !== UNDEFINED_STRING
        ? window.location.pathname + window.location.search
        : "";
    const redirectUrl =
      creatorModal2Action === ACTION_SIGNUP
        ? `${PATHS.AUTH_SIGNUP_VIEWER}?${REDIRECT_NEXT_QUERY_PARAM}=${encodeURIComponent(returnUrl)}`
        : `${PATHS.AUTH_LOGIN}?${REDIRECT_NEXT_QUERY_PARAM}=${encodeURIComponent(returnUrl)}`;
    await logout(redirectUrl);
  };

  const handleCreatorModal1Confirm = () => {
    setCreatorModal2Action(ACTION_LOGIN);
    setShowCreatorModal2(true);
  };

  const handleCreatorModal1Cancel = () => {
    setCreatorModal2Action(ACTION_SIGNUP);
    setShowCreatorModal2(true);
  };

  const [selectedAction, setSelectedAction] = useState<
    (PricingAction & { rentalExpiresAt?: string }) | null
  >(null);

  const paymentStatus = searchParams?.get(PAYMENT_QUERY_KEY);
  const isPaymentSuccess = paymentStatus === STATUS_TONE.SUCCESS;
  const [dismissedPaymentSuccess, setDismissedPaymentSuccess] = useState(false);

  const { collection: staticSection, isLoading: isTutorialCollectionLoading } =
    useTutorialCollectionLookup(id);

  const viewerId = user?.id ?? readStoredLoginUser()?.id ?? null;
  const { creator: publicCreator } = useCreatorPublicProfile(
    publicCreatorId || creatorSlug,
  );
  const collectionOwnerCreatorId = publicCreatorId || publicCreator?.id;

  const handleOpenDashboard = () => {
    const params = new URLSearchParams({
      [VIEW]: CREATORS_LABELS.CONTENTS,
    });
    if (canonicalCollectionId) {
      params.set(CONTENT_COLLECTION_QUERY_KEY, canonicalCollectionId);
    }
    router.push(`${PATHS.DASHBOARD_CREATOR}?${params.toString()}`);
  };

  const publicCollectionsQuery = useGetAPI<CollectionsApiResponse>(
    collectionOwnerCreatorId
      ? API.collection.getPublicByCreator(collectionOwnerCreatorId)
      : API.collection.getAll,
    undefined,
    {
      enabled: Boolean(id && collectionOwnerCreatorId && !staticSection),
      retry: false,
      refetchOnWindowFocus: false,
    },
  );

  const selectedCollection = useMemo(() => {
    if (!id || !publicCollectionsQuery.data) return undefined;
    const cleanId = cleanCollectionSlug(id, creatorSlug);
    return getCollectionRows(publicCollectionsQuery.data).find(
      (collection) =>
        collection.id === id ||
        collection.slug === id ||
        slugifyContentTitle(collection.name) === id ||
        cleanCollectionSlug(collection.slug, creatorSlug) === id ||
        cleanCollectionSlug(collection.name, creatorSlug) === cleanId ||
        cleanCollectionSlug(collection.slug, creatorSlug) === cleanId,
    );
  }, [id, publicCollectionsQuery.data, creatorSlug]);

  const {
    data: dynamicSection,
    isLoading: isDynamicLoading,
    isError,
  } = usePublicCollectionContent(
    !staticSection ? selectedCollection?.id || (creatorSlug ? null : id) : null,
    viewerId,
  );

  const resolvedCreatorId =
    publicCreatorId || dynamicSection?.creatorId || publicCreator?.id;
  const resolvedCollectionId = dynamicSection?.collectionId || id;
  const canonicalCollectionId =
    selectedCollection?.id ||
    dynamicSection?.collectionId ||
    resolvedCollectionId;
  const canonicalCreatorSlug = publicCreator?.slug || creatorSlug;
  const canonicalCollectionSlug = selectedCollection
    ? slugifyContentTitle(selectedCollection.name)
    : cleanCollectionSlug(id, creatorSlug);
  const isCollectionLookupLoading = Boolean(
    creatorSlug && !staticSection && publicCollectionsQuery.isLoading,
  );
  const isOwner = useChannelOwnerAccess(
    Boolean(user?.id && resolvedCreatorId === user.id),
  );

  useEffect(() => {
    if (embedded || staticSection || !canonicalCreatorSlug) return;

    const canonicalPath = pathPublicCollection(
      canonicalCollectionSlug,
      resolvedCreatorId,
      canonicalCreatorSlug,
    );
    if (pathname === canonicalPath) return;

    const search = searchParams?.toString();
    router.replace(`${canonicalPath}${search ? `?${search}` : ""}`, {
      scroll: false,
    });
  }, [
    canonicalCollectionSlug,
    canonicalCreatorSlug,
    embedded,
    pathname,
    resolvedCreatorId,
    router,
    searchParams,
    staticSection,
  ]);

  const handleBackToChannel = useCallback(() => {
    if (onBack) {
      onBack();
      return;
    }
    const targetSlug =
      canonicalCreatorSlug || creatorSlug || publicCreator?.slug;
    if (targetSlug) {
      router.push(getPublicCreatorProfilePath(targetSlug));
    } else {
      router.push(PATHS.EXPLORE);
    }
  }, [onBack, canonicalCreatorSlug, creatorSlug, publicCreator?.slug, router]);

  const resolvedPricing = useMemo(() => {
    const target =
      selectedCollection ||
      (dynamicSection
        ? {
            accessType: dynamicSection.accessType,
            buyPrice: dynamicSection.buyPrice,
            rentPrice: dynamicSection.rentPrice,
            rentDuration: dynamicSection.rentDuration,
          }
        : undefined);

    if (!target) return undefined;

    const pricingInfo = resolveCollectionPricing(target);

    return {
      accessType: pricingInfo.accessType,
      buyPrice: pricingInfo.buyPrice,
      rentPrice: pricingInfo.rentPrice,
      rentDurationHours: convertRentDurationToHours(pricingInfo.rentDuration),
    };
  }, [selectedCollection, dynamicSection]);

  const isPaid = useMemo(() => {
    return isPaidCollection(resolvedPricing);
  }, [resolvedPricing]);

  const resolvedDescription =
    dynamicSection?.description?.trim() ||
    selectedCollection?.description?.trim() ||
    null;

  const resolvedCreatorName =
    publicCreator?.name || dynamicSection?.creatorName;

  const resolvedCreatorAvatar = useMemo(() => {
    return (
      resolvePublicMediaUrl(
        publicCreator?.profileImageUrl || publicCreator?.mobileCoverImageUrl,
      ) ?? undefined
    );
  }, [publicCreator]);

  const resolvedImage =
    resolvePublicMediaUrl(selectedCollection?.coverImageUrl) ??
    dynamicSection?.heroImage ??
    dynamicSection?.videos?.[0]?.image;

  const {
    gateType: creatorGateType,
    accessBoxText: creatorAccessBoxText,
    paymentOptions: creatorPaymentOptions,
    hasProfilePaymentAccess,
    hasProfileCodeAccess,
    isLoading: isCreatorGateLoading,
    handleSuccess: handleCreatorGateSuccess,
    showAccessGranted,
    closeAccessGranted,
    isLoginModalVisible: isCreatorLoginModalVisible,
    closeLoginModal: closeCreatorLoginModal,
  } = useCreatorAccessGate(!staticSection ? resolvedCreatorId : null);
  const { gateType: collectionGateType, isLoading: isCollectionGateLoading } =
    useCollectionAccessGate(
      !staticSection ? canonicalCollectionId : null,
      resolvedCreatorId,
    );
  const gateType =
    hasProfilePaymentAccess || hasProfileCodeAccess
      ? null
      : (creatorGateType ?? collectionGateType);
  const lockedChannelPath =
    !embedded && creatorGateType === "payment" && canonicalCreatorSlug
      ? getPublicCreatorProfilePath(canonicalCreatorSlug)
      : null;
  useEffect(() => {
    if (lockedChannelPath && !isCreatorGateLoading)
      router.replace(lockedChannelPath);
  }, [lockedChannelPath, isCreatorGateLoading, router]);
  const isGateLoading = isCreatorGateLoading || isCollectionGateLoading;
  const {
    hasAccess: hasCollectionAccess,
    isPurchased,
    isRented,
  } = useViewerCollectionAccess(canonicalCollectionId, resolvedCreatorId);

  const userAccessStatus = isPurchased
    ? COLLECTION_ACCESS_STATUS.PURCHASED
    : isRented
      ? COLLECTION_ACCESS_STATUS.RENTED
      : null;

  const createCollectionOrderMutation = useCreateCollectionOrder();
  const checkoutIdempotencyKeyRef = useRef<string | null>(null);

  const handlePricingActionClick = useCallback(
    (action: PricingAction) => {
      const durationHours = resolvedPricing?.rentDurationHours;
      const rentalExpiresAt = !action.isPurchase
        ? calculateRentalExpiryDate(durationHours)
        : undefined;

      setSelectedAction({ ...action, rentalExpiresAt });
      setShowPurchaseModal(true);
    },
    [resolvedPricing?.rentDurationHours],
  );

  const handlePurchaseConfirm = (
    couponCode?: string,
    subscriptionId?: string,
  ) => {
    if (!selectedAction || !canonicalCollectionId) return;

    if (!user?.id) {
      setLoginModalVisible(true);
      return;
    }

    if (user?.role === ROLE_CREATOR) {
      setShowPurchaseModal(false);
      setShowCreatorModal1(true);
      return;
    }

    savePaymentReturnUrl();
    checkoutIdempotencyKeyRef.current ??= crypto.randomUUID();

    createCollectionOrderMutation.mutate(
      {
        collectionId: canonicalCollectionId,
        itemType: selectedAction.isPurchase
          ? ORDER_TYPES.PURCHASE
          : ORDER_TYPES.RENTAL,
        ...(couponCode ? { couponCode } : {}),
        ...(subscriptionId ? { subscriptionId } : {}),
        idempotencyKey: checkoutIdempotencyKeyRef.current,
      },
      {
        onSuccess: (response) => {
          const paymentUrl = response?.data?.url;
          const orderId = response?.data?.orderId;

          if (
            !paymentUrl &&
            orderId &&
            (response.data.completed || subscriptionId)
          ) {
            setShowPurchaseModal(false);
            setSelectedAction(null);
            checkoutIdempotencyKeyRef.current = null;
            router.push(
              `/payment/success?orderId=${encodeURIComponent(orderId)}`,
            );
            return;
          }

          if (!paymentUrl) {
            const error = new Error("Payment URL missing");
            const message = getErrorMessage(error, "errors.saveChangesFailed");
            toast.error(message);
            return;
          }

          setShowPurchaseModal(false);
          setSelectedAction(null);
          checkoutIdempotencyKeyRef.current = null;
          window.location.assign(paymentUrl);
        },
        onError: (error) => {
          checkoutIdempotencyKeyRef.current = null;
          const message = getErrorMessage(error, "errors.saveChangesFailed");
          toast.error(message);
        },
      },
    );
  };

  const handleClosePurchaseModal = () => {
    setShowPurchaseModal(false);
    setSelectedAction(null);
    checkoutIdempotencyKeyRef.current = null;
    if (isBrowser && window.location.hash === HASH_BUY) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }
  };

  useEffect(() => {
    if (!isBrowser) return;

    const handleHash = () => {
      if (
        window.location.hash === HASH_BUY &&
        resolvedPricing &&
        !hasCollectionAccess &&
        !showPurchaseModal
      ) {
        const pricingActions = getContentDetailPricingActions(
          resolvedPricing,
          t,
          {
            inCollection: true,
            labels: getPricingLabels(t),
          },
        );

        const buyAction =
          pricingActions.find((a) =>
            a.label
              .toLowerCase()
              .includes(t("pricingLabels.buy").toLowerCase()),
          ) || pricingActions[0];

        if (buyAction) {
          handlePricingActionClick({
            label: buyAction.label,
            subtitle: buyAction.subtitle,
            isPurchase: true,
          });
        }
      }
    };

    handleHash();
    window.addEventListener(EVENT_HASHCHANGE, handleHash);
    return () => window.removeEventListener(EVENT_HASHCHANGE, handleHash);
  }, [
    resolvedPricing,
    hasCollectionAccess,
    showPurchaseModal,
    t,
    handlePricingActionClick,
  ]);

  const handleCloseLoginModal = () => setLoginModalVisible(false);

  const handlePaymentSuccessClose = () => {
    setDismissedPaymentSuccess(true);
    const nextParams = new URLSearchParams(searchParams?.toString() || "");
    nextParams.delete(PAYMENT_QUERY_KEY);
    const next = nextParams.toString();

    if (embedded) {
      router.replace(next ? `${pathname}?${next}` : pathname, {
        scroll: false,
      });
      return;
    }

    router.replace(next ? `${pathname}?${next}` : pathname, {
      scroll: false,
    });
  };

  const handlePaymentSuccessConfirm = () => {
    setDismissedPaymentSuccess(true);

    const paymentItemType = searchParams?.get(PAYMENT_ITEM_TYPE_QUERY_KEY);
    const isRental =
      paymentItemType === ORDER_TYPES.RENTAL ||
      (paymentItemType == null && selectedAction?.isPurchase === false);

    queryClient.removeQueries({
      queryKey: [isRental ? API.viewer.rentedData : API.viewer.purchasedData],
      exact: true,
    });

    const params = new URLSearchParams({
      [VIEWER_SECTION]: VIEWER_SECTION_VALUES.COLLECTIONS,
    });

    if (isRental) {
      params.set(VIEW, VIEWER_VIEW_VALUES.CURRENTLY_RENTED);
    }

    if (canonicalCollectionId) {
      params.set(CONTENT_COLLECTION_QUERY_KEY, canonicalCollectionId);
    }

    router.push(`${PATHS.DASHBOARD_VIEWER}?${params.toString()}`);
  };

  const handleSelectContent = (contentId: string) => {
    if (onSelectContent) {
      onSelectContent(contentId);
      return;
    }
    router.push(`/content/${encodeURIComponent(contentId)}`);
  };

  const heroPricing = hasCollectionAccess ? undefined : resolvedPricing;

  const handleCollectionGateSuccess = async (value: string, name?: string) => {
    if (creatorGateType) {
      return handleCreatorGateSuccess(value, name);
    }

    if (
      !canonicalCollectionId ||
      (collectionGateType !== TYPE_CODE && !resolvedCreatorId)
    ) {
      return false;
    }

    const request =
      collectionGateType === TYPE_CODE
        ? axiosClient.post(API.content.verifyCode(canonicalCollectionId), {
            code: value,
          })
        : axiosClient.post(API.creatorUsers.register, {
            creatorId: resolvedCreatorId,
            email: value,
            name,
            source: REGISTER_SOURCE.COLLECTION,
            sourceId: canonicalCollectionId,
          });

    await request;
    window.localStorage.setItem(
      `kiibee:gate:unlocked:collection:${canonicalCollectionId}`,
      "true",
    );
    window.location.reload();
    return true;
  };

  const purchaseModals = (
    <>
      <PurchaseModal
        visible={showPurchaseModal}
        onClose={handleClosePurchaseModal}
        onPurchase={handlePurchaseConfirm}
        onRequireLogin={() => setLoginModalVisible(true)}
        isLoggedIn={Boolean(user?.id)}
        title={dynamicSection?.name ?? selectedCollection?.name ?? ""}
        image={resolvedImage}
        imageAlt={dynamicSection?.name ?? selectedCollection?.name ?? ""}
        creator={resolvedCreatorName}
        contentType="collection"
        priceLabel={selectedAction?.label || ""}
        accessLabel={selectedAction?.subtitle}
        collectionId={canonicalCollectionId || undefined}
        elementCount={
          selectedCollection?.contentsCount ||
          dynamicSection?.videos.length ||
          0
        }
        isCollectionPurchase={Boolean(selectedAction?.isPurchase)}
        rentalDurationHours={resolvedPricing?.rentDurationHours}
        rentalExpiresAt={selectedAction?.rentalExpiresAt}
        loading={createCollectionOrderMutation.isPending}
      />

      <LoginRequiredModal
        visible={isLoginModalVisible || isCreatorLoginModalVisible}
        onClose={() => {
          handleCloseLoginModal();
          closeCreatorLoginModal();
        }}
        message={t("createProfileHome.latestUpload.loginModal.message")}
        onSuccess={() => {
          handleCloseLoginModal();
          closeCreatorLoginModal();
        }}
      />

      <CreatorAccessGrantedModal
        visible={showAccessGranted}
        onClose={closeAccessGranted}
      />

      <GenericModal
        visible={isPaymentSuccess && !gateType && !dismissedPaymentSuccess}
        icon={<SuccessModalIcon />}
        iconMargin="0 auto 8px"
        textAlign={MODAL_ALIGN.CENTER}
        title={t("singleContent.purchaseSuccessModal.title")}
        message={t("singleContent.purchaseSuccessModal.collectionMessage")}
        cancelLabel={t("singleContent.purchaseSuccessModal.goBack")}
        confirmLabel={t("singleContent.purchaseSuccessModal.goToCollection")}
        onCancel={handlePaymentSuccessClose}
        onConfirm={handlePaymentSuccessConfirm}
        onClose={handlePaymentSuccessClose}
        closeOnConfirm={false}
        buttonRow={true}
        size="sm"
        showCloseButton={false}
      />

      <GenericModal
        visible={showCreatorModal1}
        onClose={() => setShowCreatorModal1(false)}
        title={t("creatorPurchaseFlow.modal1.title")}
        message={t("creatorPurchaseFlow.modal1.message")}
        confirmLabel={t("creatorPurchaseFlow.modal1.primaryBtn")}
        cancelLabel={t("creatorPurchaseFlow.modal1.secondaryBtn")}
        onConfirm={handleCreatorModal1Confirm}
        onCancel={handleCreatorModal1Cancel}
        buttonRow={false}
        fullWidthButtons
      />

      <GenericModal
        visible={showCreatorModal2}
        onClose={() => setShowCreatorModal2(false)}
        title={t("creatorPurchaseFlow.modal2.title")}
        confirmLabel={t("creatorPurchaseFlow.modal2.primaryBtn")}
        cancelLabel={t("creatorPurchaseFlow.modal2.secondaryBtn")}
        onConfirm={handleConfirmModal2}
        onCancel={() => {
          setShowCreatorModal1(true);
        }}
        confirmLoading={isLoggingOut}
        confirmDisabled={isLoggingOut}
        buttonRow={true}
        fullWidthButtons
        closeOnConfirm={false}
      />
    </>
  );

  if (isTutorialCollectionLoading && !staticSection) {
    return <GenericSpinner isOverlay size={48} label={t("common.loading")} />;
  }

  if (staticSection) {
    return (
      <Section $embedded={embedded}>
        <SingleCollectionHero
          title={staticSection.title}
          onBack={onBack}
          showBack={showBack}
          embedded={embedded}
        />
        <CollectionContent
          videos={staticSection.tutorials}
          maxWidth={staticSection.gridMaxWidth}
          embedded={embedded}
          collectionId={canonicalCollectionId}
          creatorSlug={canonicalCreatorSlug}
          collectionSlug={canonicalCollectionSlug}
          onSelectVideo={embedded ? handleSelectContent : undefined}
        />
      </Section>
    );
  }

  if (
    lockedChannelPath ||
    isGateLoading ||
    isDynamicLoading ||
    isCollectionLookupLoading
  ) {
    return <GenericSpinner isOverlay size={48} label={t("common.loading")} />;
  }

  if (gateType) {
    return (
      <Section $embedded={embedded}>
        <SingleCollectionHero
          title={dynamicSection?.name ?? selectedCollection?.name ?? ""}
          description={resolvedDescription}
          creatorName={resolvedCreatorName}
          creatorAvatar={resolvedCreatorAvatar}
          image={resolvedImage}
          pricing={resolvedPricing}
          onActionClick={handlePricingActionClick}
          isOwner={isOwner}
          onOpenDashboard={handleOpenDashboard}
          onBack={handleBackToChannel}
          showBack={showBack}
          embedded={embedded}
          accessGate={
            <AccessGate
              type={gateType}
              allowGuestCode={creatorGateType === TYPE_CODE}
              accessBoxText={creatorGateType ? creatorAccessBoxText : undefined}
              paymentOptions={creatorPaymentOptions}
              variant={VARIANT_CONTENT}
              onSuccess={handleCollectionGateSuccess}
            />
          }
        />
        {purchaseModals}
      </Section>
    );
  }

  if (isError || !dynamicSection) {
    return (
      <HeroWrapper $embedded={embedded}>
        <TopBar $embedded={embedded}>
          {showBack ? (
            <BackButtonWrapper onClick={handleBackToChannel}>
              <BackButtonIcon />
            </BackButtonWrapper>
          ) : null}
        </TopBar>
        <GenericEmptyState
          title={t("singleCollection.noContent")}
          icon={
            <Image
              src={logo}
              alt={t(NAV.logoAlt)}
              width={30}
              height={30}
              priority
            />
          }
        />
      </HeroWrapper>
    );
  }

  return (
    <Section $embedded={embedded}>
      <SingleCollectionHero
        title={dynamicSection.name}
        description={resolvedDescription}
        creatorName={resolvedCreatorName}
        creatorAvatar={resolvedCreatorAvatar}
        image={resolvedImage}
        imageFallback={dynamicSection.heroImageFallback}
        pricing={heroPricing}
        onActionClick={
          hasCollectionAccess ? undefined : handlePricingActionClick
        }
        isOwner={isOwner}
        userAccessStatus={userAccessStatus}
        onOpenDashboard={handleOpenDashboard}
        onBack={handleBackToChannel}
        showBack={showBack}
        embedded={embedded}
      />
      <CollectionContent
        videos={dynamicSection.videos}
        embedded={embedded}
        collectionId={canonicalCollectionId}
        creatorSlug={canonicalCreatorSlug}
        collectionSlug={canonicalCollectionSlug}
        isPaidCollection={isPaid}
        onSelectVideo={embedded ? handleSelectContent : undefined}
      />
      {purchaseModals}
    </Section>
  );
}
