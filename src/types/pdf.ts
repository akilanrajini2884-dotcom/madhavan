export interface PdfSourceRecord {
  id: string;
  notebookId: string;
  fileName: string;
  byteLength: number;
  pageCount: number;
  data: ArrayBuffer;
  createdAt: string;
}

export type PdfAnnotationKind =
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'comment';

export interface PdfAnnotation {
  id: string;
  pageId: string;
  kind: PdfAnnotationKind;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  opacity: number;
  text?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SignatureRecord {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  createdAt: string;
}

export interface PdfProgress {
  stage: 'reading' | 'parsing' | 'storing' | 'rendering' | 'exporting' | 'done';
  current: number;
  total: number;
  message: string;
}
