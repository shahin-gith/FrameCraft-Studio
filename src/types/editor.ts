export type PresetCategory =
  | 'Passport'
  | 'YouTube'
  | 'Facebook'
  | 'Google Play'
  | 'Instagram & Social'
  | 'Official & Web';

export type FilterCategory = 'All' | PresetCategory | 'Custom';

export type ExportFormat = 'jpg' | 'png' | 'webp';

export type SizeUnit = 'KB' | 'MB';

export type FilterId =
  | 'none'
  | 'vivid'
  | 'warm'
  | 'cool'
  | 'bw'
  | 'high-contrast'
  | 'vintage'
  | 'cinematic'
  | 'golden-hour'
  | 'teal-orange'
  | 'crisp-studio'
  | 'matte-fade'
  | 'noir';

export interface SafeZoneGuide {
  width: number;
  height: number;
  label: string;
  shape?: 'rect' | 'circle';
}

export interface Preset {
  id: string;
  category: PresetCategory;
  name: string;
  subtitle?: string;
  slug: string;
  width: number;
  height: number;
  aspectLabel: string;
  maxSizeValue: number;
  maxSizeUnit: SizeUnit;
  maxBytes: number;
  recommendedFormat: ExportFormat;
  recommendedBgColor?: string;
  safeZone?: SafeZoneGuide;
}

export interface Adjustments {
  brightness: number; // -100 to 100
  contrast: number;   // -100 to 100
  saturation: number; // -100 to 100
  exposure: number;   // -100 to 100
  sharpness: number;  // 0 to 100
  blur: number;       // 0 to 20
  highlights: number; // -100 to 100
  shadows: number;    // -100 to 100
  vibrance: number;   // -100 to 100
  temperature: number;// -100 to 100 (cool to warm)
  tint: number;       // -100 to 100 (green to magenta)
  vignette: number;   // 0 to 100
  fade: number;       // 0 to 60
  grain: number;      // 0 to 40
}

export interface TransformState {
  rotate90: 0 | 90 | 180 | 270;
  straighten: number; // -45 to 45
  flipH: boolean;
  flipV: boolean;
}

export interface CropRect {
  x: number;      // 0..1 normalized
  y: number;      // 0..1 normalized
  width: number;  // 0..1 normalized
  height: number; // 0..1 normalized
}

export interface BgSeedPoint {
  x: number; // 0..1 normalized in original image space
  y: number; // 0..1 normalized in original image space
}

export interface BgBrushStroke {
  mode: 'erase' | 'restore';
  radiusNorm: number; // relative to image long edge
  points: BgSeedPoint[];
}

export interface BgRemovalState {
  enabled: boolean;
  tolerance: number;   // 10 to 90
  feather: number;     // 0 to 6
  bgColor: string;     // 'transparent' or hex color like '#FFFFFF'
  extraSeeds: BgSeedPoint[];
  strokes: BgBrushStroke[];
}

export type PhotocardFontFamily =
  | 'Plus Jakarta Sans'
  | 'Oswald'
  | 'Playfair Display'
  | 'JetBrains Mono';

export type PhotocardShapeKind =
  | 'rect'
  | 'rounded-rect'
  | 'circle'
  | 'divider'
  | 'frame-border';

export type PhotocardBadgeVariant =
  | 'breaking'
  | 'live'
  | 'sale'
  | 'new'
  | 'subscribe'
  | 'watch-now'
  | 'top-list'
  | 'verified'
  | 'quote-mark'
  | 'hot';

export interface PhotocardLayerBase {
  id: string;
  name: string;
  x: number;        // 0..1 normalized left
  y: number;        // 0..1 normalized top
  width: number;    // 0..1 normalized width
  height: number;   // 0..1 normalized height
  rotation: number; // degrees -180 to 180
  opacity: number;  // 0..1
  visible: boolean;
  locked: boolean;
}

export interface TextPhotocardLayer extends PhotocardLayerBase {
  type: 'text';
  text: string;
  fontFamily: PhotocardFontFamily;
  fontSizeRatio: number; // relative to output short edge (e.g. 0.055 = ~59px on 1080)
  fontWeight: 600 | 700 | 800;
  color: string;
  align: 'left' | 'center' | 'right';
  bgColor: string | null;
  bgPadding: number;
  bgRadius: number;
  strokeColor: string | null;
  strokeWidth: number;
  shadow: boolean;
  lineHeight: number;
  uppercase?: boolean;
}

export interface ShapePhotocardLayer extends PhotocardLayerBase {
  type: 'shape';
  shape: PhotocardShapeKind;
  fillColor: string;
  strokeColor: string | null;
  strokeWidth: number;
  borderRadius: number;
}

export interface BadgePhotocardLayer extends PhotocardLayerBase {
  type: 'badge';
  variant: PhotocardBadgeVariant;
  label: string;
  bgColor: string;
  textColor: string;
  accentColor: string;
}

export interface ImagePhotocardLayer extends PhotocardLayerBase {
  type: 'image';
  dataUrl: string;
  borderRadius: number;
}

export type PhotocardLayer =
  | TextPhotocardLayer
  | ShapePhotocardLayer
  | BadgePhotocardLayer
  | ImagePhotocardLayer;

export interface ScrimOverlay {
  type: 'none' | 'bottom' | 'top' | 'left-split' | 'full';
  color: string;
  opacity: number; // 0 to 0.95
}

export type TemplateCategory =
  | 'Facebook'
  | 'YouTube'
  | 'Instagram'
  | 'TikTok & Reels'
  | 'Business & Sale'
  | 'News & Quotes'
  | 'Greetings & Events';

export type TemplateLayoutStyle =
  | 'news-lower-third'
  | 'breaking-alert'
  | 'quote-editorial'
  | 'yt-viral-headline'
  | 'yt-vs-split'
  | 'yt-podcast-card'
  | 'insta-minimal-frame'
  | 'story-hook-top'
  | 'flash-sale-banner'
  | 'product-spotlight'
  | 'sports-matchday'
  | 'festival-greeting'
  | 'polaroid-card'
  | 'countdown-launch'
  | 'review-rating';

export interface TemplatePalette {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  badgeBg: string;
  badgeText: string;
  scrimColor: string;
}

export interface PhotocardTemplate {
  id: string;
  name: string;
  subtitle: string;
  category: TemplateCategory;
  presetId: string;
  width: number;
  height: number;
  aspectLabel: string;
  isTrending: boolean;
  tags: string[];
  layoutStyle: TemplateLayoutStyle;
  palette: TemplatePalette;
  headlineText: string;
  subText: string;
  badgeText: string;
  handleText: string;
}

export interface EditorState {
  adjustments: Adjustments;
  transform: TransformState;
  filter: FilterId;
  crop: CropRect;
  cropAspectLocked: boolean;
  activePresetId: string | null;
  activeTemplateId: string | null;
  outputWidth: number;
  outputHeight: number;
  bgRemoval: BgRemovalState;
  layers: PhotocardLayer[];
  scrimOverlay: ScrimOverlay;
}

export interface ImageSourceMeta {
  name: string;
  naturalWidth: number;
  naturalHeight: number;
  originalBytes: number;
  mimeType: string;
  isBlankCard?: boolean;
}

export type LeftSidebarTab = 'presets' | 'templates';

export type DesktopInspectorTab = 'card' | 'removebg' | 'adjust' | 'save';

export type MobileSheetTab = 'presets' | 'card' | 'removebg' | 'adjust' | 'save' | null;

export type CanvasToolMode = 'layers' | 'crop' | 'pick-bg' | 'erase-bg' | 'restore-fg';

export type CardElementDropPayload =
  | { kind: 'text'; preset: 'headline' | 'subtext' | 'quote' | 'handle' }
  | { kind: 'shape'; shape: PhotocardShapeKind; name: string; fillColor: string }
  | { kind: 'badge'; variant: PhotocardBadgeVariant; label: string; bgColor: string; textColor: string }
  | { kind: 'template'; templateId: string };

export interface ExportSettings {
  format: ExportFormat;
  quality: number;
  targetSizeEnabled: boolean;
  targetSizeValue: number;
  targetSizeUnit: SizeUnit;
}

export type BatchApplyScope =
  | 'preset'
  | 'bg'
  | 'adjustments'
  | 'transform'
  | 'card'
  | 'export'
  | 'all';

export interface BatchPhotoItemState {
  id: string;
  meta: ImageSourceMeta;
  editorState: EditorState;
  exportSettings: ExportSettings;
}
