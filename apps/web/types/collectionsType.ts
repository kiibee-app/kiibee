import { COLLECTION_TABLE_TYPE } from "@/utils/collection";
import { COUPON_DISCOUNT_FIXED_AMOUNT } from "@/utils/common";
import type { ContentType } from "@/utils/content";
import type {
  CollectionAccessType,
  CollectionVisibility,
  CollectionContentVisibilityType,
} from "@/utils/Constants";
import { CreateCouponPayload } from "./couponType";

export type CollectionRow = {
  id: string;
  creatorId?: string;
  name: string;
  contentsCount: number;
  createdAt: string;
  actions: string;
  accessType?: CollectionAccessType;
  description?: string;
  coverImageUrl?: string;
  visibility?: CollectionVisibility;
  isPublished?: boolean;
  buyPrice?: number | null;
  rentPrice?: number | null;
  rentDuration?: string | null;
  hasPassword?: boolean;
  hasWarningItem?: boolean;
  passwordCount?: number;
  isFree?: boolean;
  isPaid?: boolean;
  slug?: string;
  sortOrder?: number;
  manualContentOrder?: boolean;
};

export type CollectionContentType = ContentType;

export type CollectionContentRow = {
  id: string;
  name: string;
  description?: string;
  visibility: CollectionContentVisibilityType;
  isPublished?: boolean;
  createdAt: string;
  contentType: CollectionContentType;
  actions: string;
  title?: string;
  videoUrl?: string;
  accessType?: string;
  isFree?: boolean;
  isPaid?: boolean;
  buyPrice?: number | null;
  rentPrice?: number | null;
  hasPassword?: boolean;
  passwordCount?: number;
};

export type CollectionTableProps =
  | {
      type: typeof COLLECTION_TABLE_TYPE.COLLECTIONS;
      hasGlobalAccessGate?: boolean;
      data: CollectionRow[];
      searchValue?: string;
      onRowClick?: (row: CollectionRow) => void;
      onEdit?: (id: string) => void;
      onDelete?: (id: string) => void;
      onMore?: (id: string) => void;
      onMoveUp?: (id: string) => void;
      onMoveDown?: (id: string) => void;
      onReorder?: (sourceId: string, targetId: string) => void;
      onSettings?: (id: string) => void;
    }
  | {
      type: typeof COLLECTION_TABLE_TYPE.CONTENTS;
      hasGlobalAccessGate?: boolean;
      data: CollectionContentRow[];
      searchValue?: string;
      parentCollection?: CollectionRow | null;
      onRowClick?: (row: CollectionContentRow) => void;
      onEdit?: (id: string) => void;
      onDelete?: (id: string) => void;
      onMore?: (id: string) => void;
      onMoveUp?: (id: string) => void;
      onMoveDown?: (id: string) => void;
      onReorder?: (sourceId: string, targetId: string) => void;
      onOther?: (id: string) => void;
    };

export type PricingAction = {
  label: string;
  subtitle?: string;
  isPurchase: boolean;
};

export function isCollectionContentRow(
  row: CollectionRow | CollectionContentRow,
): row is CollectionContentRow {
  return "contentType" in row;
}

export const INITIAL_COUPON_FORM: CreateCouponPayload = {
  title: "",
  discountType: COUPON_DISCOUNT_FIXED_AMOUNT,
  discountValue: "",
  codes: [],
  collectionIds: [],
  contentIds: [],
  startDate: "",
  endDate: "",
};
