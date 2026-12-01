"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "next/navigation";
import { GenericModal } from "@/components/UI/Modals";
import ConfirmationModal from "@/components/UI/ConfirmationModal";
import {
  ContentPanel,
  ContentsScrollArea,
  ContentsTabsSlot,
  HeaderRow,
  PageHeader,
  PageShell,
  Title,
} from "./styles";
import ContentsHeaderAction from "./ContentsHeaderAction";
import GenericTabs from "@/components/UI/GenericTabs";
import { CONTENTS as CONTENTS_KEYS } from "@/utils/translationKeys";
import AuthBackButton from "../Auth/AuthBackButton";
import CreateCollectionModal from "./Collections/CreateCollectionModal";
import UploadKindModal from "./UploadKindModal";
import ContentTabPanel from "./ContentTabPanel";
import CouponFlowModals from "./coupon/CouponFlowModals";
import ContentTypeModal from "./ContentTypeModal";
import ContentUploadModal from "./ContentUploadModal";
import { useContentsViewState } from "@/hooks/contents/useContentsViewState";
import { useGetAPI } from "@/lib/http/api/getApi";
import { API } from "@/lib/http/api/endpoints";
import { CouponListResponse } from "@/types/couponType";
import { findElement } from "@/utils/searchHelper";
import { useContentsDataState } from "@/hooks/contents/useContentsDataState";
import { useContentsModalFlows } from "@/hooks/contents/useContentsModalFlows";
import DeleteModals from "./CollectionDeleteModal";
import SuccessModalIcon from "@/components/UI/Modals/SuccessModalIcon";
import {
  ADD_CONTENT_TABS,
  APPEARANCE,
  COUPONS,
  ContentTab,
  SETTINGS,
  isValidUrl,
} from "@/utils/common";
import { FORMAT_TYPE } from "@/utils/types";
import {
  ADMISSION_REQUIREMENTS,
  ADMISSION_REQUIREMENT_VALUES,
  checkHasPriceOrCode,
  validatePasswordInput,
} from "@/utils/admissionRequirements";
import { ADMISSION_TYPE } from "@/utils/paymentRequirements";
import {
  CONTENT_MODAL_KEY_FALLBACK,
  CONTENT_UPLOAD_MODE,
} from "@/utils/content";
import { ContentFormProvider, useContentForm } from "./ContentFormContext";
import { AppearanceFormProvider } from "./Appearance/AppearanceFormContext";
import { useContentFormActions } from "@/hooks/contents/useContentFormActions";
import { useContentsUrlState } from "@/hooks/contents/useContentsUrlState";
import { useContentSettings } from "@/hooks/contents/useContentSettings";
import { useAutoMatchedQuery } from "@/hooks/useAutoMatchedQuery";
import { useFreeContentAlert } from "@/hooks/useFreeContentAlert";
import { getStoredGlobalPaymentSettings } from "@/utils/contentPricingActions";
import {
  SCROLL_OPTIONS,
  UI_TITLE_FALLBACK,
  CONTENT_ITEM_QUERY_KEY,
} from "@/utils/Constants";

function ContentsUploadTitle({ fallback }: { fallback: string }) {
  const { formState } = useContentForm();
  return <>{formState.title || fallback}</>;
}

function CreatorsContentsInner() {
  const { t } = useTranslation();
  const { formState } = useContentForm();
  const [postCreateContentId, setPostCreateContentId] = useState<string | null>(
    null,
  );
  const [showPostCreateModal, setShowPostCreateModal] = useState(false);
  const {
    activeTab,
    visibleTabs,
    getTabLabelKey,
    selectedCollection,
    setSelectedCollection,
    isCollectionContentMode,
    searchValue,
    setSearchValue,
    openSearch,
    setOpenSearch,
    handleTabChange,
    setActiveTabAndQuery,
    isUploadMode,
  } = useContentsViewState();
  const {
    collections,
    collectionsReady,
    setCollections,
    resetAfterRefetch,
    collectionContents,
    showDeleteConfirm,
    setShowDeleteConfirm,
    showDeleteSuccess,
    setShowDeleteSuccess,
    openDelete,
    handleConfirmDelete,
    setContentsMap,
  } = useContentsDataState(selectedCollection);

  const hasFreeContent = useMemo(() => {
    const globalSetting = getStoredGlobalPaymentSettings();
    const isGlobalPayment = Boolean(
      (globalSetting?.rentalAmount && Number(globalSetting.rentalAmount) > 0) ||
      (globalSetting?.purchaseAmount &&
        Number(globalSetting.purchaseAmount) > 0) ||
      checkHasPriceOrCode(globalSetting),
    );

    if (isGlobalPayment) return false;

    if (selectedCollection) {
      if (checkHasPriceOrCode(selectedCollection)) return false;
    }

    return (collectionContents ?? []).some((item) => {
      const isWeb =
        String(item.contentType ?? "").toLowerCase() === FORMAT_TYPE.WEB;
      return (
        item.isPublished === true &&
        item.visibility.toLowerCase() === "public" &&
        !isWeb &&
        !checkHasPriceOrCode(item)
      );
    });
  }, [collectionContents, selectedCollection]);

  useFreeContentAlert(hasFreeContent);

  const needsCouponSearchData =
    searchValue.trim().length >= 2 || activeTab === COUPONS;

  const { data: couponResponse } = useGetAPI<CouponListResponse>(
    API.coupon.getAll,
    undefined,
    {
      enabled: needsCouponSearchData,
    },
  );

  const CONTENTS_TABS_INDEX = useMemo(() => {
    const colNames = collections.map((c) => c.name);
    const contentNames = collectionContents.map((c) => c.name);
    const collectionsKeywords = [
      t("contents.tabs.collections"),
      t("contents.tabs.contents"),
      t(CONTENTS_KEYS.title),
      t(CONTENTS_KEYS.actions.search),
      t(CONTENTS_KEYS.actions.createCollection),
      t(CONTENTS_KEYS.actions.upload),
      t(CONTENTS_KEYS.actions.createCoupon),
      t(CONTENTS_KEYS.actions.deleteContent),
      t(CONTENTS_KEYS.actions.addContent),
      t("contents.emptyCollection.title"),
      t("contents.emptyCollection.description"),
      ...colNames,
      ...contentNames,
    ];

    const appearanceKeywords = [
      t("contents.tabs.appearance"),
      t(CONTENTS_KEYS.appearance.textColor),
      t(CONTENTS_KEYS.appearance.textColorHint),
      t(CONTENTS_KEYS.appearance.buttonColor),
      t(CONTENTS_KEYS.appearance.buttonColorHint),
      t(CONTENTS_KEYS.appearance.logo.title),
      t(CONTENTS_KEYS.appearance.logo.subtitle),
      t(CONTENTS_KEYS.appearance.description.label),
      t(CONTENTS_KEYS.appearance.description.hint),
      t(CONTENTS_KEYS.appearance.layouts.title),
      t(CONTENTS_KEYS.appearance.layouts.subtitle),
      t(CONTENTS_KEYS.appearance.coverImage.title),
      t(CONTENTS_KEYS.appearance.coverImage.subtitle),
      t(CONTENTS_KEYS.appearance.receipt),
      t(CONTENTS_KEYS.appearance.receiptHint),
    ];

    const settingsKeywords = [
      t("contents.tabs.settings"),
      t("contents.admissionRequirements.title"),
      t("contents.admissionRequirements.description"),
      ...ADMISSION_REQUIREMENTS.map((opt) => t(opt.labelKey)),
    ];

    const coupTitles = (couponResponse?.data ?? []).flatMap((item) => [
      item.title || "",
      ...(item.codes ?? []),
    ]);
    const couponsKeywords = [
      t("contents.tabs.coupons"),
      t("contents.couponsCard.title"),
      t("contents.couponsCard.description"),
      t("contents.couponDetails.title"),
      t("contents.couponDetails.fields.title"),
      t("contents.couponDetails.placeholders.title"),
      t("contents.couponDetails.discountValue"),
      t("contents.couponDetails.discountHelp"),
      t("contents.couponDetails.discountType.fixedAmount"),
      t("contents.couponDetails.discountType.percentage"),
      t("contents.couponCodes.title"),
      t("contents.couponCodes.description"),
      t("contents.couponCodes.fields.discountCodes"),
      t("contents.couponCodes.placeholders.codes"),
      t("contents.couponCodes.helper"),
      t("contents.couponApplicableProducts.title"),
      t("contents.couponApplicableProducts.description"),
      ...coupTitles,
    ];

    return [
      {
        tab: "collections",
        keywords: collectionsKeywords.map((k) => k.toLowerCase()),
      },
      {
        tab: "appearance",
        keywords: appearanceKeywords.map((k) => k.toLowerCase()),
      },
      {
        tab: "settings",
        keywords: settingsKeywords.map((k) => k.toLowerCase()),
      },
      {
        tab: "coupons",
        keywords: couponsKeywords.map((k) => k.toLowerCase()),
      },
    ];
  }, [t, collections, collectionContents, couponResponse]);
  const { lastAutoMatchedQueryRef, handleSearchChange } =
    useAutoMatchedQuery(setSearchValue);

  useEffect(() => {
    if (selectedCollection) return;
    if (!searchValue || searchValue.trim().length < 2) return;

    const query = searchValue.trim().toLowerCase();
    const searchChanged = lastAutoMatchedQueryRef.current !== query;

    if (searchChanged) {
      lastAutoMatchedQueryRef.current = query;

      const activeTabKeywords = CONTENTS_TABS_INDEX.find(
        (item) => item.tab === activeTab,
      );
      const activeContainsQuery = activeTabKeywords?.keywords.some((keyword) =>
        keyword.toLowerCase().includes(query),
      );

      if (!activeContainsQuery) {
        const matchedTabItem = CONTENTS_TABS_INDEX.find((item) =>
          item.keywords.some((keyword) =>
            keyword.toLowerCase().includes(query),
          ),
        );
        if (!matchedTabItem) return;
        setActiveTabAndQuery(matchedTabItem.tab as typeof activeTab);
      }
    }

    let attempts = 0;
    const interval = setInterval(() => {
      const container = document.getElementById("contents-content-area");
      const element = container ? findElement(container, query) : null;
      if (element) {
        element.scrollIntoView(SCROLL_OPTIONS);
        return clearInterval(interval);
      }
      if (++attempts > 10) {
        clearInterval(interval);
      }
    }, 100);

    return () => clearInterval(interval);
  }, [
    searchValue,
    activeTab,
    selectedCollection,
    lastAutoMatchedQueryRef,
    setActiveTabAndQuery,
    CONTENTS_TABS_INDEX,
  ]);
  const {
    createCollectionFlow,
    uploadKindFlow,
    contentTypeFlow,
    couponForm,
    setCouponForm,
    isCouponSuccess,
    couponFlow,
    closeCouponFlow,
    handleBackFromCouponPreview,
    handleCouponSubmit,
    showDiscardModal,
    openDiscardModal,
    closeDiscardModal,
    handleCreateClick,
    handleEditCollection,
    openCouponEdit,
    requestCloseCouponFlow,
    isCouponDiscardPending,
  } = useContentsModalFlows(
    activeTab,
    collections,
    isCollectionContentMode,
    setCollections,
    resetAfterRefetch,
    setSelectedCollection,
    collectionsReady,
  );

  const contentSettings = useContentSettings();
  const [removedPasswordIndexes, setRemovedPasswordIndexes] = useState<
    number[]
  >([]);
  const [passwordDraft, setPasswordDraft] = useState("");

  const contentSettingAccessType =
    contentSettings.data?.data?.accessType ?? undefined;
  const hasGlobalAccessGate = contentSettings.data?.data
    ? checkHasPriceOrCode(contentSettings.data.data)
    : contentSettings.isLoading
      ? checkHasPriceOrCode(getStoredGlobalPaymentSettings())
      : false;

  const {
    uploadedFile,
    uploadedPreview,
    editingContent,
    showSaveSuccessModal,
    setShowSaveSuccessModal,
    isSaving,
    collectionAccessType,
    setCollectionAccessType,
    collectionPasswords,
    setCollectionPasswords,
    collectionDescription,
    setCollectionDescription,
    collectionRentalAmount,
    setCollectionRentalAmount,
    collectionPurchaseAmount,
    setCollectionPurchaseAmount,
    collectionAccessDuration,
    setCollectionAccessDuration,
    hasUnsavedChanges,
    hasGeneralUnsavedChanges,
    hasMetadataUnsavedChanges,
    hasPaymentUnsavedChanges,
    hasSettingsUnsavedChanges,
    hasUploadUnsavedChanges,
    handleUploadSuccess,
    handleBackToBaseStateOnly,
    resetUploadState,
    handleHeaderSave,
    handleHeaderCancel,
    cancelAppearance,
    handleEditContent,
    closeContentUpload,
    handleContentUploadBack,
  } = useContentFormActions({
    activeTab,
    isUploadMode,
    selectedCollection,
    setSelectedCollection,
    setCollections,
    collections,
    collectionContents,
    setActiveTabAndQuery,
    openDiscardModal,
    createCollectionFlow,
    contentTypeFlow,
    contentSettingAccessType,
    contentSettingPasswordCount: contentSettings.data?.data?.passwordCount,
    profilePaymentSettings: contentSettings.data?.data,
    removedPasswordIndexes,
    clearRemovedPasswordIndexes: () => setRemovedPasswordIndexes([]),
    passwordDraft,
    saveContentSetting: contentSettings.updateSetting,
    setContentsMap,
  });

  const [hasPasswordError, setHasPasswordError] = useState(false);
  const [pendingAppearanceTab, setPendingAppearanceTab] =
    useState<ContentTab | null>(null);

  useEffect(() => {
    if (activeTab !== SETTINGS) {
      setHasPasswordError(false);
      setPasswordDraft("");
    }
  }, [activeTab]);

  const searchParams = useSearchParams();
  const queryContentId = searchParams?.get(CONTENT_ITEM_QUERY_KEY);

  const handleCreate = useCallback(() => {
    resetUploadState();
    handleCreateClick();
  }, [handleCreateClick, resetUploadState]);

  const clearSelectedCollectionContentsOverride = useCallback(() => {
    const id = selectedCollection?.id;
    if (!id) return;

    setContentsMap((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, [selectedCollection?.id, setContentsMap]);

  const {
    handleBack,
    handleBackToCollection,
    handleEditContent: handleEditContentWithUrl,
    handleSelectCollection,
    syncContentIdToUrl,
    isStartingEditRef,
  } = useContentsUrlState({
    collections,
    selectedCollection,
    setSelectedCollection,
    onEditContent: (id) => void handleEditContent(id),
    onBackStateOnly: handleBackToBaseStateOnly,
    activeTab,
  });

  useEffect(() => {
    if (queryContentId) {
      if (postCreateContentId && queryContentId !== postCreateContentId) {
        setPostCreateContentId(null);
        setShowPostCreateModal(false);
      }
      return;
    }

    if (editingContent && !isStartingEditRef.current && !postCreateContentId) {
      resetUploadState();
    }
  }, [
    queryContentId,
    editingContent,
    isStartingEditRef,
    postCreateContentId,
    resetUploadState,
  ]);

  const handleSaveSuccessClose = () => {
    setShowSaveSuccessModal(false);
    setPostCreateContentId(null);
    if (activeTab !== APPEARANCE) {
      handleBack();
    }
  };

  const handleDiscardOrBack = useCallback(() => {
    if (hasUploadUnsavedChanges) {
      openDiscardModal();
    } else {
      handleBack();
    }
  }, [hasUploadUnsavedChanges, openDiscardModal, handleBack]);

  const handleUploadBackClick = handleDiscardOrBack;

  const handleCancel = useCallback(() => {
    if (isUploadMode) {
      handleDiscardOrBack();
    } else {
      handleHeaderCancel();
    }
  }, [isUploadMode, handleDiscardOrBack, handleHeaderCancel]);

  const handleAppearanceAwareTabChange = useCallback(
    (tabKey: ContentTab) => {
      if (
        activeTab === APPEARANCE &&
        hasUnsavedChanges &&
        tabKey !== APPEARANCE
      ) {
        setPendingAppearanceTab(tabKey);
        openDiscardModal();
        return;
      }
      handleTabChange(tabKey);
    },
    [activeTab, hasUnsavedChanges, handleTabChange, openDiscardModal],
  );

  const handleCloseDiscardModal = useCallback(() => {
    setPendingAppearanceTab(null);
    closeDiscardModal();
  }, [closeDiscardModal]);

  const handleConfirmDiscard = useCallback(() => {
    if (isCouponDiscardPending) {
      closeCouponFlow();
    }
    if (isUploadMode) {
      setPostCreateContentId(null);
      handleBack();
    }
    if (activeTab === APPEARANCE && hasUnsavedChanges) {
      cancelAppearance();
      if (pendingAppearanceTab) {
        handleTabChange(pendingAppearanceTab);
      }
    }
    setPendingAppearanceTab(null);
    closeDiscardModal();
  }, [
    isCouponDiscardPending,
    closeCouponFlow,
    isUploadMode,
    handleBack,
    activeTab,
    hasUnsavedChanges,
    cancelAppearance,
    pendingAppearanceTab,
    handleTabChange,
    closeDiscardModal,
  ]);

  const handleDeleteSuccessClose = useCallback(() => {
    if (!isUploadMode && !editingContent?.id) return;
    setPostCreateContentId(null);
    resetUploadState();
    handleBack();
  }, [editingContent?.id, handleBack, isUploadMode, resetUploadState]);

  const hasExistingPassword = selectedCollection
    ? Boolean(selectedCollection.hasPassword)
    : Boolean(contentSettings.data?.data?.hasPassword);

  const activeSelectedCollection = useMemo(() => {
    if (!selectedCollection) return null;
    return (
      collections.find(
        (c) =>
          c.id === selectedCollection.id ||
          c.name.trim().toLowerCase() ===
            selectedCollection.name.trim().toLowerCase(),
      ) ?? selectedCollection
    );
  }, [collections, selectedCollection]);

  return (
    <PageShell>
      <PageHeader>
        <HeaderRow>
          {selectedCollection && (
            <AuthBackButton
              marginBottom="0px"
              onClick={
                isUploadMode ? handleUploadBackClick : handleBackToCollection
              }
            />
          )}
          <Title>
            {isUploadMode ? (
              <ContentsUploadTitle fallback={UI_TITLE_FALLBACK} />
            ) : selectedCollection ? (
              selectedCollection.name
            ) : (
              t(CONTENTS_KEYS.title)
            )}
          </Title>
        </HeaderRow>

        <ContentsHeaderAction
          activeTab={activeTab}
          onCreate={handleCreate}
          onCancel={handleCancel}
          onCreateCoupon={couponFlow.open}
          onSave={handleHeaderSave}
          isSaveDisabled={
            (activeTab === APPEARANCE && !hasUnsavedChanges) ||
            (activeTab === SETTINGS &&
              !hasSettingsUnsavedChanges &&
              !passwordDraft.trim()) ||
            (activeTab === SETTINGS && hasPasswordError) ||
            (activeTab === SETTINGS &&
              collectionAccessType === ADMISSION_REQUIREMENT_VALUES.password &&
              !hasExistingPassword &&
              !collectionPasswords.trim() &&
              !passwordDraft.trim()) ||
            (activeTab === SETTINGS &&
              collectionAccessType === ADMISSION_REQUIREMENT_VALUES.password &&
              !!collectionPasswords.trim() &&
              validatePasswordInput(collectionPasswords)) ||
            (activeTab === ADD_CONTENT_TABS.GENERAL &&
              !hasGeneralUnsavedChanges) ||
            (activeTab === ADD_CONTENT_TABS.GENERAL &&
              formState.contentTypeId === FORMAT_TYPE.WEB &&
              (!formState.webLink?.trim() || !isValidUrl(formState.webLink))) ||
            (activeTab === ADD_CONTENT_TABS.METADATA &&
              !hasMetadataUnsavedChanges) ||
            (activeTab === ADD_CONTENT_TABS.PAYMENT &&
              !hasPaymentUnsavedChanges) ||
            (activeTab === ADD_CONTENT_TABS.PAYMENT &&
              formState.admissionRequirement === ADMISSION_TYPE.SET_PASSWORD &&
              !formState.hasPassword &&
              !formState.password.trim()) ||
            (activeTab === ADD_CONTENT_TABS.PAYMENT &&
              formState.admissionRequirement === ADMISSION_TYPE.SET_PASSWORD &&
              !!formState.password.trim() &&
              validatePasswordInput(formState.password))
          }
          isSaving={isSaving}
          isCollectionContentMode={isCollectionContentMode}
        />
      </PageHeader>

      <ContentsScrollArea data-lenis-prevent="">
        <ContentsTabsSlot>
          <GenericTabs
            tabs={visibleTabs.map((tab) => ({
              key: tab.key,
              label: t(getTabLabelKey(tab)),
            }))}
            activeTab={activeTab}
            onTabChange={handleAppearanceAwareTabChange}
            search={
              isUploadMode
                ? undefined
                : {
                    open: openSearch,
                    value: searchValue,
                    placeholder: t(CONTENTS_KEYS.actions.search),
                    onToggle: () => setOpenSearch((prev) => !prev),
                    onChange: handleSearchChange,
                    ariaLabel: t(CONTENTS_KEYS.actions.search),
                  }
            }
          />
        </ContentsTabsSlot>
        <ContentPanel id="contents-content-area">
          <ContentTabPanel
            activeTab={activeTab}
            selectedCollection={activeSelectedCollection}
            collectionContents={collectionContents}
            collections={collections}
            searchValue={searchValue}
            editingContentId={editingContent?.id ?? null}
            isNewContent={postCreateContentId === editingContent?.id}
            setCollections={setCollections}
            setContentsMap={setContentsMap}
            setActiveTab={setActiveTabAndQuery}
            setSelectedCollection={handleSelectCollection}
            onDelete={openDelete}
            onEditCollection={handleEditCollection}
            onEditContent={handleEditContentWithUrl}
            onEditCoupon={openCouponEdit}
            uploadedFile={uploadedFile}
            uploadedPreview={uploadedPreview}
            hasGlobalAccessGate={hasGlobalAccessGate}
            collectionAccessType={collectionAccessType}
            setCollectionAccessType={setCollectionAccessType}
            collectionPasswords={collectionPasswords}
            setCollectionPasswords={setCollectionPasswords}
            collectionDescription={collectionDescription}
            setCollectionDescription={setCollectionDescription}
            collectionRentalAmount={collectionRentalAmount}
            setCollectionRentalAmount={setCollectionRentalAmount}
            collectionPurchaseAmount={collectionPurchaseAmount}
            setCollectionPurchaseAmount={setCollectionPurchaseAmount}
            collectionAccessDuration={collectionAccessDuration}
            setCollectionAccessDuration={setCollectionAccessDuration}
            onPasswordValidationChange={(hasError, draft) => {
              setHasPasswordError(hasError);
              setPasswordDraft(draft ?? "");
            }}
            collectionHasPassword={hasExistingPassword}
            removedPasswordIndexes={removedPasswordIndexes}
            onRemoveSavedPassword={(index) =>
              setRemovedPasswordIndexes((current) =>
                current.includes(index) ? current : [...current, index],
              )
            }
            passwordCount={
              selectedCollection?.passwordCount ??
              contentSettings.data?.data?.passwordCount
            }
          />
        </ContentPanel>
      </ContentsScrollArea>

      {uploadKindFlow.showUploadKindModal && (
        <UploadKindModal
          visible={uploadKindFlow.showUploadKindModal}
          onClose={uploadKindFlow.close}
          onContinue={(kind) => {
            void uploadKindFlow.continueWithKind(kind);
          }}
        />
      )}

      {createCollectionFlow.showCreateModal && (
        <CreateCollectionModal
          visible={createCollectionFlow.showCreateModal}
          collectionName={createCollectionFlow.collectionName}
          collectionDescription={createCollectionFlow.collectionDescription}
          onChangeCollectionName={createCollectionFlow.setCollectionName}
          onChangeCollectionDescription={
            createCollectionFlow.setCollectionDescription
          }
          onClose={createCollectionFlow.closeCreate}
          onConfirm={createCollectionFlow.completeCreate}
        />
      )}

      {contentTypeFlow.showContentTypeModal && (
        <ContentTypeModal
          visible={contentTypeFlow.showContentTypeModal}
          onClose={contentTypeFlow.close}
          onBack={contentTypeFlow.backFromTypeSelect}
          onContinue={contentTypeFlow.continueWithType}
        />
      )}

      {contentTypeFlow.showContentUploadModal && (
        <ContentUploadModal
          key={
            editingContent?.id ??
            contentTypeFlow.selectedContentType ??
            CONTENT_MODAL_KEY_FALLBACK
          }
          visible={contentTypeFlow.showContentUploadModal}
          mode={
            editingContent
              ? CONTENT_UPLOAD_MODE.EDIT
              : CONTENT_UPLOAD_MODE.CREATE
          }
          contentId={editingContent?.id}
          initialTitle={editingContent?.name}
          initialDescription={editingContent?.description}
          contentType={
            editingContent?.contentType ?? contentTypeFlow.selectedContentType
          }
          collectionId={selectedCollection?.id ?? null}
          onClose={closeContentUpload}
          onBack={handleContentUploadBack}
          onUploadSuccess={(tab, file, preview, createdId, details) => {
            contentTypeFlow.commitUploadKind();
            clearSelectedCollectionContentsOverride();
            handleUploadSuccess(tab, file, preview, createdId, details);
            if (createdId) {
              setPostCreateContentId(createdId);
              syncContentIdToUrl(createdId, tab);
            }
          }}
        />
      )}

      {createCollectionFlow.showSuccessModal && (
        <GenericModal
          visible={createCollectionFlow.showSuccessModal}
          icon={<SuccessModalIcon />}
          iconMargin="0 auto 8px"
          title={t("contents.createCollectionSuccessModal.title")}
          message={t("contents.createCollectionSuccessModal.message")}
          confirmLabel={t("contents.createCollectionSuccessModal.done")}
          onClose={createCollectionFlow.closeSuccess}
          onConfirm={createCollectionFlow.closeSuccess}
          size="sm"
          spacing="xs"
          showCloseButton={false}
        />
      )}

      {showDiscardModal && (
        <ConfirmationModal
          isOpen={showDiscardModal}
          onClose={handleCloseDiscardModal}
          title={t("settings.notifications.discardModal.title")}
          body={t("settings.notifications.discardModal.message")}
          cancelLabel={t("settings.notifications.discardModal.goBack")}
          confirmLabel={t("settings.notifications.discardModal.discard")}
          onConfirm={handleConfirmDiscard}
          size="sm"
          spacing="md"
          fullWidthButtons
          buttonRow
          showCloseButton={false}
        />
      )}

      {showPostCreateModal && (
        <ConfirmationModal
          isOpen={showPostCreateModal}
          onClose={() => setShowPostCreateModal(false)}
          title={t("contents.postCreateBackModal.title")}
          body={t("contents.postCreateBackModal.message")}
          cancelLabel={t("contents.postCreateBackModal.cancel")}
          confirmLabel={t("contents.postCreateBackModal.confirm")}
          onConfirm={() => {
            setPostCreateContentId(null);
            setShowPostCreateModal(false);
            handleBack();
          }}
          size="sm"
          spacing="md"
          fullWidthButtons
          buttonRow
          showCloseButton={false}
        />
      )}

      {showSaveSuccessModal && (
        <GenericModal
          visible={showSaveSuccessModal}
          icon={<SuccessModalIcon />}
          iconMargin="0 auto 8px"
          title={t("settings.notifications.successModal.title")}
          message={t("settings.notifications.successModal.message")}
          confirmLabel={t("settings.notifications.successModal.done")}
          onClose={handleSaveSuccessClose}
          onConfirm={handleSaveSuccessClose}
          size="sm"
          spacing="xs"
          showCloseButton={false}
        />
      )}

      <CouponFlowModals
        collections={collections}
        couponFlow={couponFlow}
        couponForm={couponForm}
        setCouponForm={setCouponForm}
        closeCouponFlow={closeCouponFlow}
        requestCloseCouponFlow={requestCloseCouponFlow}
        handleBackFromCouponPreview={handleBackFromCouponPreview}
        handleCouponSubmit={handleCouponSubmit}
        isCouponSuccess={isCouponSuccess}
      />

      <DeleteModals
        showDeleteConfirm={showDeleteConfirm}
        setShowDeleteConfirm={setShowDeleteConfirm}
        showDeleteSuccess={showDeleteSuccess}
        setShowDeleteSuccess={setShowDeleteSuccess}
        onConfirmDelete={handleConfirmDelete}
        onSuccessClose={handleDeleteSuccessClose}
      />
    </PageShell>
  );
}

export default function CreatorsContents() {
  return (
    <ContentFormProvider>
      <AppearanceFormProvider>
        <CreatorsContentsInner />
      </AppearanceFormProvider>
    </ContentFormProvider>
  );
}
