import { localStorage } from '@clickflow/core/env';
import {
  type BrandLogo,
  brandColorFrom,
  DEFAULT_BRAND_COLOR,
  defaultFooterLine,
  makeBrandLogo,
} from '@clickflow/core/export/branding';
import { recolorTargets } from '@clickflow/core/guides/service';
import { invalidateFrameSettings } from '@clickflow/core/screenshot/render';
import {
  DEFAULT_TARGET_ARROW_COLOR,
  DEFAULT_TARGET_ARROW_LENGTH_CM,
  DEFAULT_TARGET_COLOR,
  MAX_TARGET_ARROW_LENGTH_CM,
  MIN_TARGET_ARROW_LENGTH_CM,
} from '@clickflow/core/screenshot/types';
import { useEffect, useState } from 'react';

const BRANDING_KEYS = [
  'targetColor',
  'targetArrow',
  'targetArrowColor',
  'targetArrowLength',
  'brandColor',
  'brandLogo',
  'brandFooter',
  'brandAttribution',
] as const;

export interface BrandingSettingsState {
  targetColor: string;
  targetArrow: boolean;
  targetArrowColor: string;
  targetArrowLength: number;
  brandColor: string;
  brandLogo: BrandLogo | null;
  brandFooter: string;
  brandAttribution: boolean;
  setTargetColor: (color: string) => void;
  toggleArrow: () => void;
  setArrowColor: (color: string) => void;
  setArrowLength: (cm: number) => void;
  setBrandColor: (color: string) => void;
  pickLogo: (file: File | undefined) => Promise<void>;
  removeLogo: () => void;
  setBrandFooter: (footer: string) => void;
  toggleAttribution: () => void;
}

export function useBrandingSettings(onDirty?: (patch: Record<string, unknown>) => void): BrandingSettingsState {
  const [targetColor, setColor] = useState<string>(DEFAULT_TARGET_COLOR);
  const [targetArrow, setArrow] = useState(false);
  const [targetArrowColor, setArrowColorState] = useState<string>(DEFAULT_TARGET_ARROW_COLOR);
  const [targetArrowLength, setArrowLengthState] = useState<number>(DEFAULT_TARGET_ARROW_LENGTH_CM);
  const [brandColor, setBrand] = useState<string>(DEFAULT_BRAND_COLOR);
  const [brandLogo, setLogo] = useState<BrandLogo | null>(null);
  const [brandFooter, setFooter] = useState('');
  const [brandAttribution, setAttribution] = useState(true);

  useEffect(() => {
    localStorage.get(BRANDING_KEYS).then((stored) => {
      if (stored.targetColor) setColor(stored.targetColor);
      if (stored.targetArrow === true) setArrow(true);
      if (typeof stored.targetArrowColor === 'string' && stored.targetArrowColor.trim()) {
        setArrowColorState(stored.targetArrowColor);
      }
      if (typeof stored.targetArrowLength === 'number' && Number.isFinite(stored.targetArrowLength)) {
        setArrowLengthState(stored.targetArrowLength);
      }
      const brand = brandColorFrom(stored);
      setBrand(brand);
      if (stored.brandColor === undefined) void localStorage.set({ brandColor: brand });
      if (stored.brandLogo) setLogo(stored.brandLogo);
      setFooter(typeof stored.brandFooter === 'string' ? stored.brandFooter : defaultFooterLine());
      if (stored.brandAttribution === false) setAttribution(false);
    });
  }, []);

  const save = (patch: Record<string, unknown>) => {
    invalidateFrameSettings();
    void localStorage.set(patch as never);
    onDirty?.(patch);
  };

  const clampLength = (cm: number) =>
    Math.min(MAX_TARGET_ARROW_LENGTH_CM, Math.max(MIN_TARGET_ARROW_LENGTH_CM, Math.round(cm * 10) / 10));

  return {
    targetColor,
    targetArrow,
    targetArrowColor,
    targetArrowLength,
    brandColor,
    brandLogo,
    brandFooter,
    brandAttribution,
    setTargetColor: (color) => {
      setColor(color);
      save({ targetColor: color });
      void recolorTargets(color).catch(() => undefined);
    },
    toggleArrow: () => {
      const next = !targetArrow;
      setArrow(next);
      save({ targetArrow: next });
    },
    setArrowColor: (color) => {
      setArrowColorState(color);
      save({ targetArrowColor: color });
    },
    setArrowLength: (cm) => {
      const next = clampLength(cm);
      setArrowLengthState(next);
      save({ targetArrowLength: next });
    },
    setBrandColor: (color) => {
      setBrand(color);
      save({ brandColor: color });
    },
    pickLogo: async (file) => {
      if (!file) return;
      const logo = await makeBrandLogo(file);
      setLogo(logo);
      save({ brandLogo: logo });
    },
    removeLogo: () => {
      setLogo(null);
      save({ brandLogo: null });
    },
    setBrandFooter: (footer) => {
      setFooter(footer);
      save({ brandFooter: footer });
    },
    toggleAttribution: () => {
      setAttribution(!brandAttribution);
      save({ brandAttribution: !brandAttribution });
    },
  };
}
