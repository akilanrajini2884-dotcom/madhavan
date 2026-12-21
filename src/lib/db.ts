import Dexie, { type EntityTable } from 'dexie';
import type { OCRResponse } from '../types/ai';
import type {
  ConvertedTextBlock,
  ImageObject,
  ShapeObject,
  Stroke,
} from '../types/canvas';
import type { Folder, Notebook, Page, Tag } from '../types/notebook';
import type {
  PdfAnnotation,
  PdfSourceRecord,
  SignatureRecord,
} from '../types/pdf';
import type {
  BlobAssetRecord,
  LocalBlobChunkRecord,
  UploadSessionRecord,
} from '../types/storage';

export interface EditorPrefRecord {
  key: string;
  value: boolean | number | string;
  updatedAt: string;
}

export class InkflowDatabase extends Dexie {
  folders!: EntityTable<Folder, 'id'>;
  notebooks!: EntityTable<Notebook, 'id'>;
  pages!: EntityTable<Page, 'id'>;
  tags!: EntityTable<Tag, 'id'>;
  strokes!: EntityTable<Stroke, 'id'>;
  shapes!: EntityTable<ShapeObject, 'id'>;
  images!: EntityTable<ImageObject, 'id'>;
  textBlocks!: EntityTable<ConvertedTextBlock, 'id'>;
  ocrResults!: EntityTable<OCRResponse, 'requestId'>;
  pdfSources!: EntityTable<PdfSourceRecord, 'id'>;
  pdfAnnotations!: EntityTable<PdfAnnotation, 'id'>;
  signatures!: EntityTable<SignatureRecord, 'id'>;
  editorPrefs!: EntityTable<EditorPrefRecord, 'key'>;
  blobAssets!: EntityTable<BlobAssetRecord, 'id'>;
  localBlobChunks!: EntityTable<LocalBlobChunkRecord, 'id'>;
  uploadSessions!: EntityTable<UploadSessionRecord, 'id'>;

  constructor(name = 'inkflow-db') {
    super(name);

    this.version(1).stores({
      folders: 'id, parentId, order, name, updatedAt',
      notebooks:
        'id, folderId, isPinned, isArchived, *tagIds, lastOpenedAt, updatedAt',
      pages:
        'id, notebookId, [notebookId+order], isBookmarked, pdfSourceId, updatedAt',
      tags: 'id, &name, createdAt',
      strokes: 'id, pageId, [pageId+zIndex], layer, updatedAt',
      shapes: 'id, pageId, [pageId+zIndex], shapeType, updatedAt',
      images: 'id, pageId, [pageId+zIndex], updatedAt',
      textBlocks: 'id, pageId, [pageId+zIndex], language, updatedAt',
      ocrResults: 'requestId, pageId, createdAt',
    });

    this.version(2).stores({
      pdfSources: 'id, notebookId, fileName, createdAt',
      pdfAnnotations: 'id, pageId, kind, updatedAt',
      signatures: 'id, name, createdAt',
    });

    this.version(3).stores({
      editorPrefs: 'key, updatedAt',
    });

    this.version(4).stores({
      blobAssets:
        'id, notebookId, pageId, category, provider, status, remoteKey, updatedAt',
      localBlobChunks: 'id, assetId, [assetId+chunkIndex]',
      uploadSessions: 'id, assetId, status, provider, updatedAt',
    });
  }
}

export const db = new InkflowDatabase();

export interface DatabaseStats {
  folders: number;
  notebooks: number;
  pages: number;
  tags: number;
  strokes: number;
  shapes: number;
  images: number;
  textBlocks: number;
  ocrResults: number;
  pdfSources: number;
  blobAssets: number;
  uploadSessions: number;
}

export function isIndexedDBSupported(): boolean {
  return typeof indexedDB !== 'undefined';
}

export async function getDatabaseStats(): Promise<DatabaseStats> {
  const [
    folders,
    notebooks,
    pages,
    tags,
    strokes,
    shapes,
    images,
    textBlocks,
    ocrResults,
    pdfSources,
    blobAssets,
    uploadSessions,
  ] = await Promise.all([
    db.folders.count(),
    db.notebooks.count(),
    db.pages.count(),
    db.tags.count(),
    db.strokes.count(),
    db.shapes.count(),
    db.images.count(),
    db.textBlocks.count(),
    db.ocrResults.count(),
    db.pdfSources.count(),
    db.blobAssets.count(),
    db.uploadSessions.count(),
  ]);

  return {
    folders,
    notebooks,
    pages,
    tags,
    strokes,
    shapes,
    images,
    textBlocks,
    ocrResults,
    pdfSources,
    blobAssets,
    uploadSessions,
  };
}
