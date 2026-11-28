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
  | 'vintage';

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

export interface EditorState {
  adjustments: Adjustments;
  transform: TransformState;
  filter: FilterId;
  crop: CropRect;
  cropAspectLocked: boolean;
  activePresetId: string | null;
  outputWidth: number;
  outputHeight: number;
  bgRemoval: BgRemovalState;
}

export interface ImageSourceMeta {
  name: string;
  naturalWidth: number;
  naturalHeight: number;
  originalBytes: number;
  mimeType: string;
}

export type DesktopInspectorTab = 'removebg' | 'adjust' | 'save';

export type MobileSheetTab = 'presets' | 'removebg' | 'crop' | 'adjust' | 'save' | null;

export type CanvasToolMode = 'crop' | 'pick-bg' | 'erase-bg' | 'restore-fg';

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
  | 'export'
  | 'all';

export interface BatchPhotoItemState {
  id: string;
  meta: ImageSourceMeta;
  editorState: EditorState;
  exportSettings: ExportSettings;
}

