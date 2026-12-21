import type { BoundingBox } from './canvas';

export type SupportedLanguage = 'en' | 'ta' | 'mixed' | 'auto';

export type OCRMode = 'handwriting' | 'math' | 'mixed' | 'diagram';

export interface OCRRequest {
  requestId: string;
  pageId: string;
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  language: SupportedLanguage;
  mode: OCRMode;
  strokeIds?: string[];
  region?: BoundingBox;
  preserveLayout?: boolean;
  promptHint?: string;
}

export interface OCRBlockResult {
  text: string;
  language: 'en' | 'ta' | 'mixed';
  confidence: number;
  type: 'text' | 'heading' | 'math' | 'list' | 'table';
  bbox?: BoundingBox;
  latex?: string;
}

export interface OCRResponse {
  requestId: string;
  pageId: string;
  fullText: string;
  blocks: OCRBlockResult[];
  detectedLanguages: Array<'en' | 'ta'>;
  provider: 'gemini' | 'local';
  model: string;
  processingTimeMs: number;
  error?: string;
  createdAt: string;
}

export type SmartNoteActionType =
  | 'summarize'
  | 'clean_grammar'
  | 'extract_todos'
  | 'translate_ta'
  | 'translate_en'
  | 'generate_flashcards'
  | 'generate_quiz'
  | 'explain_concept'
  | 'convert_to_latex'
  | 'outline';

export interface SmartNoteAction {
  id: string;
  type: SmartNoteActionType;
  label: string;
  description: string;
  targetLanguage?: 'en' | 'ta';
  requiresSelection: boolean;
  iconName: string;
  promptTemplate: string;
}
