"use client";

import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { MonoText } from "@/components/UI/Monotext";
import { PATHS } from "@/utils/path";
import TutorialCard from "@/components/Feature/TutorialVideos/TutorialCard";
import Skeleton from "@/components/UI/Skeleton";
import { useExploreContent } from "@/hooks/feed/useExploreContent";
import { CATEGORY_ALL, EXPLORE_PAGE_SIZE } from "@/utils/Constants";
import { balanceCategoryContent } from "@/utils/balanceCategoryContent";
import { getCategoryLabel } from "@/utils/category";
import {
  Section,
  HeaderSection,
  Title,
  Subtitle,
  FilterBar,
  FilterPill,
  GridContainer,
  BottomCtaSection,
  BrowseAllButton,
} from "./styles";
import { HIDDEN_LANDING_CATEGORIES } from "@/utils/common";
import { FORMAT_TYPE } from "@/utils/types";

export default function ExploreCategories() {
  const { t } = useTranslation();
  const [activeCategory, setActiveCategory] = useState<string>(CATEGORY_ALL);
  const { tutorials, isLoading, isError, refetch } = useExploreContent({
    section: "catalog",
  });
  const nonWebTutorials = useMemo(
    () => tutorials.filter((item) => item.formatType !== FORMAT_TYPE.WEB),
    [tutorials],
  );

  const categoriesList = useMemo(() => {
    const uniqueCategories = new Set<string>();
    nonWebTutorials.forEach((item) => {
      if (
        item.category &&
        !HIDDEN_LANDING_CATEGORIES.has(item.category.trim().toLowerCase())
      ) {
        uniqueCategories.add(item.category);
      }
    });
    return [CATEGORY_ALL, ...Array.from(uniqueCategories)];
  }, [nonWebTutorials]);

  const resolvedActiveCategory = useMemo(() => {
    return categoriesList.includes(activeCategory)
      ? activeCategory
      : CATEGORY_ALL;
  }, [categoriesList, activeCategory]);

  const filteredItems = useMemo(() => {
    const byCategory =
      resolvedActiveCategory === CATEGORY_ALL
        ? nonWebTutorials
        : nonWebTutorials.filter(
            (item) => item.category === resolvedActiveCategory,
          );

    return balanceCategoryContent(byCategory, EXPLORE_PAGE_SIZE);
  }, [nonWebTutorials, resolvedActiveCategory]);

  if (isLoading && nonWebTutorials.length === 0) {
    return (
      <Section id="landing-top-categories">
        <HeaderSection>
          <Title>
            <MonoText $use="Heading2">{t("exploreCategories.title")}</MonoText>
          </Title>
          <Subtitle>
            <MonoText $use="H4_Medium">
              {t("exploreCategories.subtitle")}
            </MonoText>
          </Subtitle>
        </HeaderSection>
        <GridContainer>
          {Array.from({ length: EXPLORE_PAGE_SIZE }).map((_, i) => (
            <Skeleton.Card key={i} />
          ))}
        </GridContainer>
      </Section>
    );
  }

  return (
    <Section id="landing-top-categories">
      <HeaderSection>
        <Title>
          <MonoText $use="Heading2">{t("exploreCategories.title")}</MonoText>
        </Title>
        <Subtitle>
          <MonoText $use="H4_Medium">
            {t("exploreCategories.subtitle")}
          </MonoText>
        </Subtitle>
      </HeaderSection>

      {nonWebTutorials.length === 0 ? (
        <div role={isError ? "alert" : "status"}>
          <MonoText $use="Body_Medium">
            {t(
              isError
                ? "exploreCategories.loadError"
                : "exploreCategories.empty",
            )}
          </MonoText>
          {isError && (
            <BrowseAllButton onClick={() => void refetch()}>
              {t("contentPageError.retry")}
            </BrowseAllButton>
          )}
        </div>
      ) : (
        <>
          <FilterBar>
            {categoriesList.map((catKey) => {
              const isActive = resolvedActiveCategory === catKey;
              const sanitizedId = catKey
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-");
              return (
                <FilterPill
                  key={catKey}
                  id={`category-filter-pill-${sanitizedId}`}
                  $active={isActive}
                  onClick={() => setActiveCategory(catKey)}
                >
                  <MonoText $use="Body_Medium">
                    {getCategoryLabel(catKey, t)}
                  </MonoText>
                </FilterPill>
              );
            })}
          </FilterBar>

          <GridContainer>
            {filteredItems.map((tutorial) => (
              <TutorialCard key={tutorial.id} tutorial={tutorial} />
            ))}
          </GridContainer>
        </>
      )}

      <BottomCtaSection>
        <BrowseAllButton
          id="browse-all-creators-btn"
          asAnchor
          href={PATHS.EXPLORE_EVERYTHING}
        >
          <MonoText $use="Body_Medium">
            {t("exploreCategories.browseAll")}
          </MonoText>
        </BrowseAllButton>
      </BottomCtaSection>
    </Section>
  );
}
