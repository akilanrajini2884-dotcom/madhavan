export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Point {
  x: number;
  y: number;
  pressure: number;
  timestamp: number;
  tiltX?: number;
  tiltY?: number;
}

export type ToolType =
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'lasso'
  | 'shape'
  | 'text'
  | 'image'
  | 'laser'
  | 'pan';

export type PenStyle =
  | 'ballpoint'
  | 'fountain'
  | 'brush'
  | 'marker'
  | 'pencil'
  | 'highlighter'
  | 'calligraphy'
  | 'custom';

export type CorePenStyle =
  | 'ballpoint'
  | 'fountain'
  | 'brush'
  | 'pencil'
  | 'highlighter'
  | 'calligraphy'
  | 'custom';

export type EraserMode = 'stroke' | 'pixel' | 'object';

export interface PenPreset {
  id: string;
  name: string;
  config: PenConfig;
}

export interface PenConfig {
  style: PenStyle;
  color: string;
  size: number;
  opacity: number;
  smoothing: number;
  thinning: number;
  streamline: number;
  taperStart: number;
  taperEnd: number;
  pressureSensitive: boolean;
}

export interface Stroke {
  id: string;
  pageId: string;
  points: Point[];
  tool: Extract<ToolType, 'pen' | 'highlighter'>;
  pen: PenConfig;
  bbox: BoundingBox;
  layer: number;
  zIndex: number;
  createdAt: string;
  updatedAt: string;
}

export type ShapeType =
  | 'line'
  | 'curved-line'
  | 'arrow'
  | 'connector'
  | 'rectangle'
  | 'rounded-rect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'polygon'
  | 'star'
  | 'process'
  | 'decision'
  | 'terminator'
  | 'database';

export interface ShapeObject {
  id: string;
  pageId: string;
  shapeType: ShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  fillColor: string;
  opacity: number;
  zIndex: number;
  points?: number[];
  sides?: number;
  label?: string;
  fromShapeId?: string;
  toShapeId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImageCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageMarkupStroke {
  id: string;
  tool: 'pen' | 'highlighter' | 'pencil' | 'arrow';
  color: string;
  size: number;
  opacity: number;
  /** Points normalized to [0..1] relative to the base image dimensions */
  points: Array<{ x: number; y: number; pressure: number }>;
}

export interface ImageObject {
  id: string;
  pageId: string;
  src: string;
  baseSrc?: string;
  markupStrokes?: ImageMarkupStroke[];
  mimeType: string;
  x: number;
  y: number;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
  rotation: number;
  opacity: number;
  flipX?: boolean;
  flipY?: boolean;
  borderColor?: string;
  borderWidth?: number;
  alt?: string;
  crop?: ImageCrop;
  zIndex: number;
  createdAt: string;
  updatedAt: string;
}

export type HandwritingFontFamily =
  | 'caveat'
  | 'patrick'
  | 'dancing'
  | 'kalam'
  | 'shadows'
  | 'noto-sans-tamil'
  | 'system-sans';

export interface ConvertedTextBlock {
  id: string;
  pageId: string;
  text: string;
  htmlContent?: string;
  language: 'en' | 'ta' | 'mixed';
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: HandwritingFontFamily;
  fontWeight?: 300 | 400 | 500 | 600 | 700;
  color: string;
  backgroundColor?: string;
  lineHeight: number;
  rotation: number;
  align: 'left' | 'center' | 'right';
  sourceStrokeIds: string[];
  linkedStrokeIds?: string[];
  displayMode?: 'original' | 'converted';
  confidence: number;
  katexSource?: string;
  isEdited: boolean;
  zIndex: number;
  createdAt: string;
  updatedAt: string;
}
