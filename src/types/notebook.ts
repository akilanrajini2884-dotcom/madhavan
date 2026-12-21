export type PaperTemplate =
  | 'blank'
  | 'ruled'
  | 'college-ruled'
  | 'grid'
  | 'dotted'
  | 'cornell'
  | 'meeting'
  | 'daily-planner'
  | 'weekly-planner'
  | 'monthly-planner'
  | 'study-notes'
  | 'exam-prep'
  | 'project-plan'
  | 'todo-list'
  | 'music'
  | 'custom';

export interface PageTemplateConfig {
  lineColor?: string;
  lineSpacing?: number;
  margin?: number;
  backgroundImage?: string | null;
  backgroundImageOpacity?: number;
}

export type PageOrientation = 'portrait' | 'landscape';

export type PageSize = 'a4' | 'letter' | 'legal' | 'a5' | 'infinite';

export interface Tag {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface Folder {
  id: string;
  name: string;
  color: string;
  icon: string;
  parentId: string | null;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface Notebook {
  id: string;
  title: string;
  folderId: string | null;
  coverColor: string;
  coverPattern: 'solid' | 'gradient' | 'lined' | 'grid' | 'minimal';
  defaultTemplate: PaperTemplate;
  defaultTemplateConfig?: PageTemplateConfig;
  defaultPageSize: PageSize;
  defaultOrientation: PageOrientation;
  tagIds: string[];
  isPinned: boolean;
  isArchived: boolean;
  isFavorite?: boolean;
  isShared?: boolean;
  isTrashed?: boolean;
  trashedAt?: string | null;
  kind?: 'notebook' | 'note';
  pageCount: number;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
  syncedAt: string | null;
}

export interface Page {
  id: string;
  notebookId: string;
  title: string;
  order: number;
  template: PaperTemplate;
  templateConfig?: PageTemplateConfig;
  size: PageSize;
  orientation: PageOrientation;
  width: number;
  height: number;
  backgroundColor: string;
  isBookmarked: boolean;
  pdfSourceId: string | null;
  pdfPageNumber: number | null;
  thumbnailDataUrl: string | null;
  searchableText: string;
  createdAt: string;
  updatedAt: string;
  syncedAt: string | null;
}
