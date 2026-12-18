"use client";

import React from "react";
import { useTranslation } from "react-i18next";
import { HERO } from "@/utils/translationKeys";
import { useStoredLoginUser } from "@/hooks/auth/useStoredLoginUser";
import {
  Hero,
  Inner,
  Content,
  Title,
  Subtitle,
  CTAWrap,
  HeroCTAButton,
  Background,
  heroImageStyle,
} from "./styles";
import Image from "@/components/UI/SafeImage";
import hero from "@/assets/images/hero-background.webp";
import { MonoText } from "@/components/UI/Monotext";
import COLORS from "@repo/ui/colors";
import { VARIANT } from "@/utils/Constants";
import { PATHS } from "@/utils/path";
import { IMAGE_SIZES } from "@/utils/landingShared";
import { LANDING_IMAGE_FLAGS } from "@/utils/landingUtils";

export default function HeroSection() {
  const { t } = useTranslation();
  const user = useStoredLoginUser();
  const isLoggedIn = !!user;
  return (
    <Hero>
      <Background>
        <Image
          src={hero}
          alt={t(HERO.heroAlt)}
          fill={LANDING_IMAGE_FLAGS.fill}
          priority={LANDING_IMAGE_FLAGS.priority}
          sizes={IMAGE_SIZES.fullViewport}
          style={heroImageStyle}
        />
      </Background>
      <Inner>
        <Content>
          <Title>
            <MonoText $use="Heading1" color={COLORS.primary.WHITE}>
              {t(HERO.title)}
            </MonoText>
          </Title>

          <Subtitle>
            <MonoText $use="H5_Regular" color={COLORS.primary.WHITE_90}>
              {t(HERO.subtitle)}
            </MonoText>
          </Subtitle>

          <CTAWrap>
            <HeroCTAButton
              asAnchor
              href={isLoggedIn ? PATHS.EXPLORE : PATHS.AUTH_SIGNUP}
              variant={VARIANT.PRIMARY}
            >
              {isLoggedIn ? t("how.cta") : t(HERO.cta)}
            </HeroCTAButton>
          </CTAWrap>
        </Content>
      </Inner>
    </Hero>
  );
}
