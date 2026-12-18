"use client";

import { useState, useEffect, useRef } from "react";
import Image from "@/components/UI/SafeImage";
import { useTranslation } from "react-i18next";
import { CREATORS } from "@/utils/translationKeys";
import { creatorOnboardingSteps } from "@/utils/steps";
import { EVENT_SCROLL, EVENT_RESIZE } from "@/utils/Constants";
import breakpoints from "@repo/ui/breakpoints";
import { DA } from "@/utils/common";
import { normalizeAppLanguage } from "@/utils/language";
import {
  Section,
  HeaderWrapper,
  Container,
  ImageContainer,
  StickyImageWrapper,
  ImageWrapper,
  ContentContainer,
  Title,
  StepsContainer,
  StepWrapper,
  MobileStepImage,
  StepTitle,
  StepDescription,
  StepList,
  ListItem,
  Bullet,
  Spacer,
  stepImageStyle,
  STEP_IMAGE_SIZES,
} from "./styles";

export default function HowToGetStarted() {
  const { t, i18n } = useTranslation();
  const currentLang = normalizeAppLanguage(
    i18n.resolvedLanguage || i18n.language,
  );
  const isDanish = currentLang === DA;

  const [activeIndex, setActiveIndex] = useState(0);
  const [stepMinHeight, setStepMinHeight] = useState(0);
  const sectionRefs = useRef<(HTMLElement | null)[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sticky = stickyRef.current;
    if (!sticky) return;

    const syncHeight = () => {
      const height = Math.round(sticky.getBoundingClientRect().height);
      setStepMinHeight((prev) => (prev === height ? prev : height));
    };

    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(sticky);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const desktop = window.matchMedia(`(min-width: ${breakpoints.tablet})`);
    let inView = false;
    let frame = 0;

    const updateActive = () => {
      frame = 0;
      if (!inView || !desktop.matches) return;
      const stickyBox = stickyRef.current?.getBoundingClientRect();
      const imageMid = stickyBox
        ? stickyBox.top + stickyBox.height / 2
        : window.innerHeight / 2;

      let next = 0;
      let closest = Number.POSITIVE_INFINITY;

      sectionRefs.current.forEach((el, index) => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const stepMid = rect.top + rect.height / 2;
        const distance = Math.abs(stepMid - imageMid);
        if (distance < closest) {
          closest = distance;
          next = index;
        }
      });

      setActiveIndex((prev) => (prev === next ? prev : next));
    };

    const onScroll = () => {
      if (!frame && inView && desktop.matches) {
        frame = requestAnimationFrame(updateActive);
      }
    };

    const observer = new IntersectionObserver(([entry]) => {
      inView = Boolean(entry?.isIntersecting);
      if (inView) onScroll();
    });
    observer.observe(container);
    desktop.addEventListener("change", onScroll);
    window.addEventListener(EVENT_SCROLL, onScroll, { passive: true });
    window.addEventListener(EVENT_RESIZE, onScroll);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      desktop.removeEventListener("change", onScroll);
      window.removeEventListener(EVENT_SCROLL, onScroll);
      window.removeEventListener(EVENT_RESIZE, onScroll);
    };
  }, []);

  const setRef = (index: number) => (el: HTMLElement | null) => {
    sectionRefs.current[index] = el;
  };

  return (
    <Section>
      <HeaderWrapper>
        <Title>{t(CREATORS.howToGetStarted.title)}</Title>
      </HeaderWrapper>

      <Container ref={containerRef}>
        <ImageContainer>
          <StickyImageWrapper ref={stickyRef}>
            {creatorOnboardingSteps.map((step, index) => {
              const stepImg =
                isDanish && step.imageDa ? step.imageDa : step.image;

              return (
                <ImageWrapper key={step.id} $active={activeIndex === index}>
                  <Image
                    key={`${step.id}-${currentLang}`}
                    src={stepImg}
                    alt={t(step.titleKey)}
                    fill
                    sizes={STEP_IMAGE_SIZES.desktop}
                    quality={95}
                    style={stepImageStyle}
                    priority={index === 0}
                  />
                </ImageWrapper>
              );
            })}
          </StickyImageWrapper>
        </ImageContainer>

        <ContentContainer>
          <StepsContainer>
            {creatorOnboardingSteps.map((step, index) => {
              const listItems = step.listKey
                ? (t(step.listKey, { returnObjects: true }) as string[])
                : null;
              const stepImg =
                isDanish && step.imageDa ? step.imageDa : step.image;

              return (
                <StepWrapper
                  key={step.id}
                  ref={setRef(index)}
                  $minHeight={stepMinHeight}
                >
                  <MobileStepImage>
                    <Image
                      key={`${step.id}-${currentLang}`}
                      src={stepImg}
                      alt={t(step.titleKey)}
                      fill
                      sizes={STEP_IMAGE_SIZES.mobile}
                      quality={95}
                      style={stepImageStyle}
                    />
                  </MobileStepImage>

                  <StepTitle>{t(step.titleKey)}</StepTitle>

                  <StepDescription>{t(step.descriptionKey)}</StepDescription>

                  {listItems && Array.isArray(listItems) && (
                    <StepList>
                      {listItems.map((item, i) => (
                        <ListItem key={i}>
                          <Bullet />
                          <span>{item}</span>
                        </ListItem>
                      ))}
                    </StepList>
                  )}
                </StepWrapper>
              );
            })}
          </StepsContainer>

          <Spacer />
        </ContentContainer>
      </Container>
    </Section>
  );
}
