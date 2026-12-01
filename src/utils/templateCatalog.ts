import {
  BadgePhotocardLayer,
  CardElementDropPayload,
  PhotocardBadgeVariant,
  PhotocardFontFamily,
  PhotocardLayer,
  PhotocardShapeKind,
  PhotocardTemplate,
  ScrimOverlay,
  ShapePhotocardLayer,
  TemplateCategory,
  TextPhotocardLayer,
} from '../types/editor';

export type TemplateFilterCategory = 'All' | 'Trending' | TemplateCategory;

export function filterTemplates(
  templates: PhotocardTemplate[],
  query: string,
  category: TemplateFilterCategory
): PhotocardTemplate[] {
  const q = query.trim().toLowerCase();
  return templates.filter((t) => {
    if (category === 'Trending' && !t.isTrending) return false;
    if (category !== 'All' && category !== 'Trending' && t.category !== category) {
      return false;
    }
    if (!q) return true;
    const haystack = `${t.name} ${t.category} ${t.headlineText} ${t.badgeText} ${t.width}x${t.height} ${t.tags.join(' ')}`.toLowerCase();
    return haystack.includes(q);
  });
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function materializeTemplate(template: PhotocardTemplate): {
  layers: PhotocardLayer[];
  scrimOverlay: ScrimOverlay;
} {
  const { palette, layoutStyle, headlineText, subText, badgeText, handleText } = template;
  const isWide = template.width / Math.max(1, template.height) >= 1.5;
  const isTall = template.height / Math.max(1, template.width) >= 1.4;

  const layers: PhotocardLayer[] = [];
  let scrimOverlay: ScrimOverlay = {
    type: 'bottom',
    color: palette.scrimColor,
    opacity: 0.78,
  };

  const makeText = (
    name: string,
    text: string,
    x: number,
    y: number,
    width: number,
    height: number,
    opts?: Partial<TextPhotocardLayer>
  ): TextPhotocardLayer => ({
    id: makeId('txt'),
    type: 'text',
    name,
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text,
    fontFamily: 'Plus Jakarta Sans',
    fontSizeRatio: isWide ? 0.068 : 0.052,
    fontWeight: 800,
    color: palette.text,
    align: 'left',
    bgColor: null,
    bgPadding: 14,
    bgRadius: 10,
    strokeColor: null,
    strokeWidth: 0,
    shadow: true,
    lineHeight: 1.15,
    ...opts,
  });

  const makeShape = (
    name: string,
    shape: PhotocardShapeKind,
    x: number,
    y: number,
    width: number,
    height: number,
    opts?: Partial<ShapePhotocardLayer>
  ): ShapePhotocardLayer => ({
    id: makeId('shp'),
    type: 'shape',
    name,
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    shape,
    fillColor: palette.primary,
    strokeColor: null,
    strokeWidth: 0,
    borderRadius: 14,
    ...opts,
  });

  const makeBadge = (
    name: string,
    label: string,
    variant: PhotocardBadgeVariant,
    x: number,
    y: number,
    width: number,
    height: number,
    opts?: Partial<BadgePhotocardLayer>
  ): BadgePhotocardLayer => ({
    id: makeId('bdg'),
    type: 'badge',
    name,
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    variant,
    label,
    bgColor: palette.badgeBg,
    textColor: palette.badgeText,
    accentColor: palette.accent,
    ...opts,
  });

  switch (layoutStyle) {
    case 'news-lower-third': {
      scrimOverlay = { type: 'bottom', color: palette.scrimColor, opacity: 0.72 };
      layers.push(
        makeShape('Lower Card Bar', 'rounded-rect', 0.05, isTall ? 0.68 : 0.62, 0.9, isTall ? 0.27 : 0.32, {
          fillColor: palette.primary,
          opacity: 0.94,
          borderRadius: 16,
        }),
        makeShape('Accent Stripe', 'rect', 0.05, isTall ? 0.68 : 0.62, 0.9, 0.016, {
          fillColor: palette.accent,
          borderRadius: 0,
        }),
        makeBadge('Category Badge', badgeText, 'breaking', 0.08, isTall ? 0.635 : 0.56, isWide ? 0.22 : 0.32, 0.065),
        makeText('Headline', headlineText, 0.085, isTall ? 0.72 : 0.67, 0.83, 0.16, {
          fontSizeRatio: isWide ? 0.068 : 0.048,
          color: palette.text,
          shadow: false,
        }),
        makeText('Subtext', subText, 0.085, isTall ? 0.87 : 0.84, 0.62, 0.06, {
          fontSizeRatio: 0.024,
          fontWeight: 600,
          color: palette.accent,
          shadow: false,
        }),
        makeText('Page Handle', handleText, 0.68, isTall ? 0.87 : 0.84, 0.24, 0.05, {
          fontSizeRatio: 0.022,
          fontWeight: 700,
          align: 'right',
          color: palette.text,
          opacity: 0.9,
          shadow: false,
        })
      );
      break;
    }

    case 'breaking-alert': {
      scrimOverlay = { type: 'bottom', color: palette.scrimColor, opacity: 0.85 };
      layers.push(
        makeShape('Top Alert Strip', 'rect', 0, 0, 1, 0.085, {
          fillColor: palette.badgeBg,
          borderRadius: 0,
        }),
        makeText('Top Strip Text', `${badgeText} · LIVE UPDATE`, 0.06, 0.018, 0.88, 0.05, {
          fontSizeRatio: 0.028,
          align: 'center',
          color: palette.badgeText,
          fontFamily: 'Oswald',
          uppercase: true,
          shadow: false,
        }),
        makeText('Alert Headline', headlineText, 0.07, 0.62, 0.86, 0.2, {
          fontFamily: 'Oswald',
          fontSizeRatio: isWide ? 0.078 : 0.06,
          uppercase: true,
          color: '#FFFFFF',
          strokeColor: '#000000',
          strokeWidth: 4,
        }),
        makeText('Alert Subtext', subText, 0.07, 0.83, 0.62, 0.08, {
          fontSizeRatio: 0.025,
          fontWeight: 600,
          color: palette.accent,
        }),
        makeText('Source Handle', handleText, 0.68, 0.85, 0.25, 0.05, {
          fontSizeRatio: 0.022,
          align: 'right',
          color: '#FFFFFF',
        })
      );
      break;
    }

    case 'quote-editorial': {
      scrimOverlay = { type: 'full', color: palette.scrimColor, opacity: 0.65 };
      layers.push(
        makeShape('Outer Editorial Frame', 'frame-border', 0.06, 0.06, 0.88, 0.88, {
          fillColor: 'transparent',
          strokeColor: palette.accent,
          strokeWidth: 4,
          borderRadius: 18,
          opacity: 0.85,
        }),
        makeBadge('Quote Mark', 'QUOTE', 'quote-mark', 0.42, 0.14, 0.16, 0.075),
        makeText('Quote Body', headlineText, 0.11, 0.3, 0.78, 0.34, {
          fontFamily: 'Playfair Display',
          fontSizeRatio: isWide ? 0.065 : 0.052,
          align: 'center',
          color: '#FFFFFF',
          lineHeight: 1.25,
        }),
        makeShape('Accent Line', 'divider', 0.38, 0.68, 0.24, 0.01, {
          fillColor: palette.accent,
        }),
        makeText('Quote Footer', subText, 0.12, 0.72, 0.76, 0.08, {
          fontSizeRatio: 0.026,
          fontWeight: 600,
          align: 'center',
          color: '#E2E8F0',
        }),
        makeText('Handle', handleText, 0.25, 0.83, 0.5, 0.06, {
          fontSizeRatio: 0.024,
          align: 'center',
          color: palette.accent,
        })
      );
      break;
    }

    case 'yt-viral-headline': {
      scrimOverlay = { type: 'left-split', color: palette.scrimColor, opacity: 0.75 };
      layers.push(
        makeBadge('Hook Tag', badgeText, 'hot', 0.05, 0.08, 0.24, 0.09, {
          rotation: -3,
        }),
        makeText('Big Impact Title', headlineText, 0.05, 0.24, 0.58, 0.36, {
          fontFamily: 'Oswald',
          fontSizeRatio: 0.115,
          uppercase: true,
          color: palette.accent,
          strokeColor: '#000000',
          strokeWidth: 10,
          lineHeight: 1.05,
        }),
        makeText('Sub Hook Pill', subText, 0.05, 0.66, 0.56, 0.13, {
          fontFamily: 'Oswald',
          fontSizeRatio: 0.055,
          uppercase: true,
          color: palette.badgeText,
          bgColor: palette.badgeBg,
          bgPadding: 14,
          bgRadius: 10,
          shadow: false,
        }),
        makeText('Tag', handleText, 0.05, 0.85, 0.32, 0.06, {
          fontFamily: 'JetBrains Mono',
          fontSizeRatio: 0.028,
          color: '#FFFFFF',
        })
      );
      break;
    }

    case 'yt-vs-split': {
      scrimOverlay = { type: 'bottom', color: palette.scrimColor, opacity: 0.65 };
      layers.push(
        makeShape('Center Split Line', 'divider', 0.495, 0, 0.01, 1, {
          fillColor: palette.accent,
        }),
        makeBadge('VS Badge', 'VS', 'live', 0.43, 0.36, 0.14, 0.12),
        makeText('Headline Banner', headlineText, 0.08, 0.07, 0.84, 0.16, {
          fontFamily: 'Oswald',
          fontSizeRatio: 0.088,
          align: 'center',
          uppercase: true,
          color: '#FFFFFF',
          bgColor: palette.primary,
          bgPadding: 14,
          bgRadius: 12,
        }),
        makeText('Bottom Hook', subText, 0.1, 0.78, 0.8, 0.13, {
          fontSizeRatio: 0.044,
          align: 'center',
          color: palette.accent,
          strokeColor: '#000000',
          strokeWidth: 6,
        })
      );
      break;
    }

    case 'yt-podcast-card': {
      scrimOverlay = { type: 'bottom', color: palette.scrimColor, opacity: 0.82 };
      layers.push(
        makeShape('Frame Border', 'frame-border', 0.025, 0.035, 0.95, 0.93, {
          fillColor: 'transparent',
          strokeColor: palette.accent,
          strokeWidth: 5,
          borderRadius: 18,
        }),
        makeBadge('Episode Tag', badgeText, 'watch-now', 0.06, 0.09, isWide ? 0.24 : 0.34, 0.075),
        makeText('Podcast Quote', headlineText, 0.06, 0.56, 0.88, 0.22, {
          fontFamily: 'Oswald',
          fontSizeRatio: isWide ? 0.078 : 0.056,
          color: '#FFFFFF',
          strokeColor: '#000000',
          strokeWidth: 6,
        }),
        makeText('Guest / Ep Info', subText, 0.06, 0.8, 0.64, 0.08, {
          fontSizeRatio: 0.027,
          fontWeight: 600,
          color: palette.accent,
        }),
        makeText('Channel', handleText, 0.7, 0.82, 0.24, 0.06, {
          fontSizeRatio: 0.024,
          align: 'right',
          color: '#FFFFFF',
        })
      );
      break;
    }

    case 'insta-minimal-frame': {
      scrimOverlay = { type: 'bottom', color: palette.scrimColor, opacity: 0.62 };
      layers.push(
        makeShape('Clean Border', 'frame-border', 0.045, 0.045, 0.91, 0.91, {
          fillColor: 'transparent',
          strokeColor: '#FFFFFF',
          strokeWidth: 3,
          borderRadius: 20,
          opacity: 0.65,
        }),
        makeBadge('Top Label', badgeText, 'verified', 0.08, 0.09, isWide ? 0.22 : 0.34, 0.065),
        makeText('Main Title', headlineText, 0.08, 0.62, 0.84, 0.18, {
          fontSizeRatio: isWide ? 0.065 : 0.052,
          color: '#FFFFFF',
        }),
        makeText('Subtitle', subText, 0.08, 0.81, 0.62, 0.07, {
          fontSizeRatio: 0.026,
          fontWeight: 600,
          color: palette.accent,
        }),
        makeText('Handle', handleText, 0.68, 0.82, 0.24, 0.06, {
          fontSizeRatio: 0.024,
          align: 'right',
          color: '#FFFFFF',
        })
      );
      break;
    }

    case 'story-hook-top': {
      scrimOverlay = { type: 'top', color: palette.scrimColor, opacity: 0.68 };
      layers.push(
        makeBadge('Story Tag', badgeText, 'new', 0.32, 0.08, 0.36, 0.05),
        makeText('Viral Hook Card', headlineText, 0.08, 0.16, 0.84, 0.17, {
          fontFamily: 'Oswald',
          fontSizeRatio: 0.062,
          align: 'center',
          color: palette.text,
          bgColor: palette.primary,
          bgPadding: 18,
          bgRadius: 16,
          shadow: false,
        }),
        makeText('Bottom Caption', subText, 0.1, 0.78, 0.8, 0.08, {
          fontSizeRatio: 0.03,
          align: 'center',
          color: '#FFFFFF',
          bgColor: 'rgba(15,23,42,0.75)',
          bgPadding: 12,
          bgRadius: 10,
        }),
        makeText('Handle', handleText, 0.25, 0.89, 0.5, 0.05, {
          fontSizeRatio: 0.025,
          align: 'center',
          color: palette.accent,
        })
      );
      break;
    }

    case 'flash-sale-banner': {
      scrimOverlay = { type: 'bottom', color: palette.scrimColor, opacity: 0.78 };
      layers.push(
        makeShape('Sale Ribbon Band', 'rounded-rect', 0.06, 0.58, 0.88, 0.34, {
          fillColor: palette.primary,
          opacity: 0.94,
          borderRadius: 20,
        }),
        makeBadge('Discount Badge', badgeText, 'sale', 0.09, 0.53, 0.34, 0.075, {
          rotation: -2,
        }),
        makeText('Offer Title', headlineText, 0.1, 0.63, 0.8, 0.15, {
          fontFamily: 'Oswald',
          fontSizeRatio: 0.066,
          uppercase: true,
          color: palette.accent,
          shadow: false,
        }),
        makeText('Promo Details', subText, 0.1, 0.79, 0.8, 0.06, {
          fontSizeRatio: 0.026,
          color: palette.text,
          shadow: false,
        }),
        makeText('Store Link', handleText, 0.1, 0.86, 0.8, 0.04, {
          fontFamily: 'JetBrains Mono',
          fontSizeRatio: 0.022,
          color: palette.accent,
          shadow: false,
        })
      );
      break;
    }

    case 'product-spotlight': {
      scrimOverlay = { type: 'top', color: palette.scrimColor, opacity: 0.6 };
      layers.push(
        makeBadge('Product Badge', badgeText, 'new', 0.07, 0.07, 0.32, 0.065),
        makeText('Product Name', headlineText, 0.07, 0.16, 0.86, 0.15, {
          fontSizeRatio: 0.054,
          color: '#FFFFFF',
        }),
        makeShape('Bottom CTA Bar', 'rounded-rect', 0.07, 0.77, 0.86, 0.16, {
          fillColor: palette.primary,
          opacity: 0.92,
          borderRadius: 16,
        }),
        makeText('Details', subText, 0.1, 0.79, 0.8, 0.06, {
          fontSizeRatio: 0.024,
          color: palette.text,
          shadow: false,
        }),
        makeText('CTA Button', handleText, 0.1, 0.86, 0.8, 0.05, {
          fontSizeRatio: 0.024,
          color: palette.accent,
          fontFamily: 'JetBrains Mono',
          shadow: false,
        })
      );
      break;
    }

    case 'sports-matchday': {
      scrimOverlay = { type: 'bottom', color: palette.scrimColor, opacity: 0.86 };
      layers.push(
        makeShape('Top Score Header', 'rect', 0, 0, 1, 0.09, {
          fillColor: palette.primary,
          borderRadius: 0,
        }),
        makeText('Match Tag', `${badgeText} · OFFICIAL`, 0.06, 0.02, 0.88, 0.05, {
          fontFamily: 'Oswald',
          fontSizeRatio: 0.032,
          align: 'center',
          color: palette.accent,
          shadow: false,
        }),
        makeText('Match Headline', headlineText, 0.07, 0.62, 0.86, 0.2, {
          fontFamily: 'Oswald',
          fontSizeRatio: 0.065,
          uppercase: true,
          color: '#FFFFFF',
        }),
        makeText('Match Stat', subText, 0.07, 0.83, 0.64, 0.07, {
          fontSizeRatio: 0.025,
          color: palette.accent,
        }),
        makeText('Channel', handleText, 0.72, 0.84, 0.21, 0.05, {
          fontSizeRatio: 0.022,
          align: 'right',
          color: '#FFFFFF',
        })
      );
      break;
    }

    case 'festival-greeting': {
      scrimOverlay = { type: 'full', color: palette.scrimColor, opacity: 0.6 };
      layers.push(
        makeShape('Double Gold Border', 'frame-border', 0.05, 0.05, 0.9, 0.9, {
          fillColor: 'transparent',
          strokeColor: palette.accent,
          strokeWidth: 5,
          borderRadius: 24,
        }),
        makeBadge('Greeting Pill', badgeText, 'verified', 0.3, 0.13, 0.4, 0.07),
        makeText('Greeting Headline', headlineText, 0.1, 0.34, 0.8, 0.26, {
          fontFamily: 'Playfair Display',
          fontSizeRatio: 0.064,
          align: 'center',
          color: palette.accent,
          lineHeight: 1.2,
        }),
        makeText('Blessing Message', subText, 0.12, 0.64, 0.76, 0.12, {
          fontSizeRatio: 0.028,
          fontWeight: 600,
          align: 'center',
          color: '#FFFFFF',
        }),
        makeText('Sender Signature', handleText, 0.25, 0.82, 0.5, 0.06, {
          fontSizeRatio: 0.026,
          align: 'center',
          color: palette.accent,
        })
      );
      break;
    }

    case 'polaroid-card': {
      scrimOverlay = { type: 'none', color: palette.scrimColor, opacity: 0 };
      layers.push(
        makeShape('Polaroid Bottom Strip', 'rect', 0, 0.74, 1, 0.26, {
          fillColor: '#FFFFFF',
          borderRadius: 0,
          opacity: 0.96,
        }),
        makeShape('Polaroid Frame Edge', 'frame-border', 0.02, 0.02, 0.96, 0.96, {
          fillColor: 'transparent',
          strokeColor: '#FFFFFF',
          strokeWidth: 18,
          borderRadius: 4,
        }),
        makeBadge('Tag', badgeText, 'new', 0.06, 0.06, isWide ? 0.22 : 0.3, 0.065),
        makeText('Polaroid Title', headlineText, 0.06, 0.77, 0.88, 0.11, {
          fontFamily: 'Playfair Display',
          fontSizeRatio: isWide ? 0.05 : 0.04,
          color: '#0F172A',
          shadow: false,
        }),
        makeText('Caption & Handle', `${subText}  ${handleText}`, 0.06, 0.89, 0.88, 0.06, {
          fontSizeRatio: 0.023,
          fontWeight: 600,
          color: '#475569',
          shadow: false,
        })
      );
      break;
    }

    case 'countdown-launch': {
      scrimOverlay = { type: 'full', color: palette.scrimColor, opacity: 0.72 };
      layers.push(
        makeShape('Accent Corner Box', 'rounded-rect', 0.06, 0.08, 0.88, 0.84, {
          fillColor: 'transparent',
          strokeColor: palette.accent,
          strokeWidth: 3,
          borderRadius: 20,
        }),
        makeBadge('Event Badge', badgeText, 'live', 0.1, 0.13, 0.34, 0.065),
        makeText('Headline', headlineText, 0.1, 0.32, 0.8, 0.26, {
          fontFamily: 'Oswald',
          fontSizeRatio: isWide ? 0.072 : 0.058,
          uppercase: true,
          color: '#FFFFFF',
        }),
        makeText('Schedule / Steps', subText, 0.1, 0.62, 0.8, 0.14, {
          fontSizeRatio: 0.028,
          color: '#E2E8F0',
        }),
        makeText('Action Footer', handleText, 0.1, 0.8, 0.8, 0.07, {
          fontSizeRatio: 0.028,
          color: palette.badgeText,
          bgColor: palette.badgeBg,
          bgPadding: 12,
          bgRadius: 10,
          align: 'center',
          shadow: false,
        })
      );
      break;
    }

    case 'review-rating':
    default: {
      scrimOverlay = { type: 'bottom', color: palette.scrimColor, opacity: 0.76 };
      layers.push(
        makeBadge('Verified Badge', badgeText, 'verified', 0.07, 0.08, 0.34, 0.065),
        makeShape('Review Card Box', 'rounded-rect', 0.06, 0.56, 0.88, 0.36, {
          fillColor: palette.primary,
          opacity: 0.94,
          borderRadius: 18,
        }),
        makeText('Stars & Quote', headlineText, 0.1, 0.6, 0.8, 0.19, {
          fontSizeRatio: 0.04,
          color: palette.text,
          shadow: false,
        }),
        makeText('Sub Details', subText, 0.1, 0.8, 0.8, 0.06, {
          fontSizeRatio: 0.024,
          color: palette.accent,
          shadow: false,
        }),
        makeText('Handle', handleText, 0.1, 0.86, 0.8, 0.04, {
          fontSizeRatio: 0.022,
          color: palette.text,
          opacity: 0.85,
          shadow: false,
        })
      );
      break;
    }
  }

  return { layers, scrimOverlay };
}

export function createQuickElementLayer(
  payload: Exclude<CardElementDropPayload, { kind: 'template' }>,
  dropX = 0.5,
  dropY = 0.5
): PhotocardLayer {
  const clampCoord = (v: number, size: number) =>
    Math.max(0.02, Math.min(1 - size - 0.02, v - size / 2));

  if (payload.kind === 'text') {
    const configs: Record<
      'headline' | 'subtext' | 'quote' | 'handle',
      {
        name: string;
        text: string;
        w: number;
        h: number;
        fontFamily: PhotocardFontFamily;
        fontSizeRatio: number;
        color: string;
        bgColor: string | null;
      }
    > = {
      headline: {
        name: 'Headline Text',
        text: 'YOUR BOLD HEADLINE HERE',
        w: 0.74,
        h: 0.14,
        fontFamily: 'Oswald',
        fontSizeRatio: 0.065,
        color: '#FFFFFF',
        bgColor: null,
      },
      subtext: {
        name: 'Subheadline',
        text: 'Add clear supporting message or details here',
        w: 0.66,
        h: 0.09,
        fontFamily: 'Plus Jakarta Sans',
        fontSizeRatio: 0.032,
        color: '#FDE047',
        bgColor: null,
      },
      quote: {
        name: 'Quote Block',
        text: '“Great design makes complex ideas effortless.”',
        w: 0.72,
        h: 0.16,
        fontFamily: 'Playfair Display',
        fontSizeRatio: 0.048,
        color: '#FFFFFF',
        bgColor: 'rgba(15, 23, 42, 0.72)',
      },
      handle: {
        name: '@Handle Tag',
        text: '@YourPageName',
        w: 0.34,
        h: 0.07,
        fontFamily: 'JetBrains Mono',
        fontSizeRatio: 0.028,
        color: '#FFFFFF',
        bgColor: '#6366F1',
      },
    };
    const cfg = configs[payload.preset];
    return {
      id: makeId('txt'),
      type: 'text',
      name: cfg.name,
      x: clampCoord(dropX, cfg.w),
      y: clampCoord(dropY, cfg.h),
      width: cfg.w,
      height: cfg.h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: cfg.text,
      fontFamily: cfg.fontFamily,
      fontSizeRatio: cfg.fontSizeRatio,
      fontWeight: 800,
      color: cfg.color,
      align: 'center',
      bgColor: cfg.bgColor,
      bgPadding: 14,
      bgRadius: 12,
      strokeColor: payload.preset === 'headline' ? '#000000' : null,
      strokeWidth: payload.preset === 'headline' ? 5 : 0,
      shadow: true,
      lineHeight: 1.15,
    };
  }

  if (payload.kind === 'shape') {
    const isLine = payload.shape === 'divider';
    const isFrame = payload.shape === 'frame-border';
    const w = isFrame ? 0.9 : isLine ? 0.6 : 0.76;
    const h = isFrame ? 0.9 : isLine ? 0.015 : 0.22;
    return {
      id: makeId('shp'),
      type: 'shape',
      name: payload.name,
      x: isFrame ? 0.05 : clampCoord(dropX, w),
      y: isFrame ? 0.05 : clampCoord(dropY, h),
      width: w,
      height: h,
      rotation: 0,
      opacity: isFrame ? 0.9 : 0.92,
      visible: true,
      locked: false,
      shape: payload.shape,
      fillColor: isFrame ? 'transparent' : payload.fillColor,
      strokeColor: isFrame ? payload.fillColor : null,
      strokeWidth: isFrame ? 6 : 0,
      borderRadius: payload.shape === 'rounded-rect' ? 16 : 0,
    };
  }

  // Badge layer
  const w = 0.28;
  const h = 0.085;
  return {
    id: makeId('bdg'),
    type: 'badge',
    name: `Badge: ${payload.label}`,
    x: clampCoord(dropX, w),
    y: clampCoord(dropY, h),
    width: w,
    height: h,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    variant: payload.variant,
    label: payload.label,
    bgColor: payload.bgColor,
    textColor: payload.textColor,
    accentColor: '#FACC15',
  };
}

export function createOverlayImageLayer(
  name: string,
  dataUrl: string,
  aspectRatio = 1,
  dropX = 0.5,
  dropY = 0.5
): PhotocardLayer {
  const w = 0.24;
  const h = Math.max(0.08, Math.min(0.45, w / Math.max(0.25, aspectRatio)));
  return {
    id: makeId('img'),
    type: 'image',
    name,
    x: Math.max(0.02, Math.min(0.98 - w, dropX - w / 2)),
    y: Math.max(0.02, Math.min(0.98 - h, dropY - h / 2)),
    width: w,
    height: h,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    dataUrl,
    borderRadius: 12,
  };
}
