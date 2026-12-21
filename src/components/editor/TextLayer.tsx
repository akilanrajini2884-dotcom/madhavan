import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { TableKit } from '@tiptap/extension-table';
import { mergeAttributes, Node as TiptapNode } from '@tiptap/core';
import katex from 'katex';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  Eraser,
  Eye,
  GripHorizontal,
  Heading1,
  Heading2,
  Highlighter,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Omega,
  Palette,
  PenTool,
  Sigma,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
} from 'lucide-react';
import {
  ALL_EDITOR_FONTS,
  getFontCssFamily,
  HANDWRITING_FONTS,
  SPECIAL_CHAR_GROUPS,
} from '../../lib/fonts';
import type { ConvertedTextBlock, HandwritingFontFamily } from '../../types/canvas';

/**
 * Custom TipTap inline node that renders mathematical formulas via KaTeX
 * and persists cleanly inside HTML stored in Dexie.
 */
const MathFormulaNode = TiptapNode.create({
  name: 'mathFormula',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      latex: {
        default: 'E = mc^2',
        parseHTML: (element) => element.getAttribute('data-latex') ?? '',
        renderHTML: (attributes) => ({ 'data-latex': attributes.latex }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="math-formula"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const latex = String(HTMLAttributes['data-latex'] ?? '');
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'math-formula',
        class: 'katex-block',
      }),
      latex,
    ];
  },

  addNodeView() {
    return ({ node }) => {
      const span = document.createElement('span');
      span.setAttribute('data-type', 'math-formula');
      span.setAttribute('data-latex', String(node.attrs.latex ?? ''));
      span.className = 'katex-block';
      span.contentEditable = 'false';

      const render = (latex: string) => {
        try {
          span.innerHTML = katex.renderToString(latex, {
            throwOnError: false,
            displayMode: false,
          });
        } catch {
          span.textContent = latex;
        }
      };
      render(String(node.attrs.latex ?? ''));

      return {
        dom: span,
        update(updatedNode) {
          if (updatedNode.type.name !== 'mathFormula') return false;
          const nextLatex = String(updatedNode.attrs.latex ?? '');
          span.setAttribute('data-latex', nextLatex);
          render(nextLatex);
          return true;
        },
      };
    };
  },
});

const FONT_SIZES = ['12px', '14px', '16px', '18px', '22px', '26px', '32px', '40px'];
const TEXT_COLORS = ['#0f172a', '#1e3a8a', '#4f46e5', '#059669', '#dc2626', '#d97706', '#7c3aed'];
const BG_SWATCHES = [
  { label: 'Clear', value: 'transparent' },
  { label: 'Cream', value: '#fef9c3' },
  { label: 'Mint', value: '#dcfce7' },
  { label: 'Sky', value: '#e0f2fe' },
  { label: 'Rose', value: '#ffe4e6' },
  { label: 'White', value: '#ffffff' },
];

interface TextBlockCardProps {
  block: ConvertedTextBlock;
  isActive: boolean;
  zoom: number;
  stageOriginX: number;
  stageOriginY: number;
  passthroughPointer?: boolean;
  onActivate: (id: string) => void;
  onUpdate: (block: ConvertedTextBlock, persist?: boolean) => void;
  onDelete: (id: string) => void;
}

function TextBlockCard({
  block,
  isActive,
  zoom,
  stageOriginX,
  stageOriginY,
  passthroughPointer = false,
  onActivate,
  onUpdate,
  onDelete,
}: TextBlockCardProps) {
  const [showMathInput, setShowMathInput] = useState(false);
  const [mathDraft, setMathDraft] = useState('\\int_0^1 x^2\\,dx = \\frac{1}{3}');
  const [showSpecialChars, setShowSpecialChars] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkDraft, setLinkDraft] = useState('https://');
  const [showStyleBar, setShowStyleBar] = useState(false);

  const blockRef = useRef(block);
  useEffect(() => {
    blockRef.current = block;
  }, [block]);

  const dragRef = useRef<{
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    originW: number;
    originH: number;
  } | null>(null);

  const initialHtml =
    block.htmlContent ??
    `<p>${(block.text || '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('\n', '</p><p>')}</p>`;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: {
          openOnClick: false,
          autolink: true,
        },
      }),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({ table: { resizable: false } }),
      MathFormulaNode,
    ],
    content: initialHtml,
    editorProps: {
      attributes: {
        class:
          (block.linkedStrokeIds?.length ?? block.sourceStrokeIds.length) > 0
            ? 'inkflow-tiptap inkflow-tiptap-inline w-full'
            : 'inkflow-tiptap min-h-[48px] w-full',
      },
    },
    onUpdate: ({ editor: ed }) => {
      const current = blockRef.current;
      onUpdate(
        {
          ...current,
          text: ed.getText(),
          htmlContent: ed.getHTML(),
          isEdited: true,
          updatedAt: new Date().toISOString(),
        },
        true,
      );
    },
  });

  const handleDragStart = (
    event: ReactPointerEvent,
    mode: 'move' | 'resize',
  ) => {
    event.stopPropagation();
    onActivate(block.id);
    dragRef.current = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      originX: block.x,
      originY: block.y,
      originW: block.width,
      originH: block.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleDragMove = (event: ReactPointerEvent) => {
    if (!dragRef.current) return;
    event.stopPropagation();
    const dx = (event.clientX - dragRef.current.startX) / zoom;
    const dy = (event.clientY - dragRef.current.startY) / zoom;

    if (dragRef.current.mode === 'move') {
      onUpdate(
        {
          ...blockRef.current,
          x: dragRef.current.originX + dx,
          y: dragRef.current.originY + dy,
        },
        false,
      );
    } else {
      onUpdate(
        {
          ...blockRef.current,
          width: Math.max(180, dragRef.current.originW + dx),
          height: Math.max(80, dragRef.current.originH + dy),
        },
        false,
      );
    }
  };

  const handleDragEnd = (event: ReactPointerEvent) => {
    if (!dragRef.current) return;
    event.stopPropagation();
    dragRef.current = null;
    onUpdate(
      { ...blockRef.current, updatedAt: new Date().toISOString() },
      true,
    );
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const hasLinkedStrokes =
    (block.linkedStrokeIds?.length ?? block.sourceStrokeIds.length) > 0;
  const displayMode = block.displayMode ?? 'converted';
  const isShowingOriginal = hasLinkedStrokes && displayMode === 'original';

  const insertMath = () => {
    if (!editor || !mathDraft.trim()) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'mathFormula',
        attrs: { latex: mathDraft.trim() },
      })
      .run();
    setShowMathInput(false);
  };

  const applyLink = () => {
    if (!editor) return;
    const url = linkDraft.trim();
    if (!url || url === 'https://') {
      editor.chain().focus().unsetLink().run();
    } else {
      editor.chain().focus().setLink({ href: url }).run();
    }
    setShowLinkInput(false);
  };

  return (
    <div
      data-converted-box="true"
      style={{
        left: `${stageOriginX + block.x * zoom}px`,
        top: `${stageOriginY + block.y * zoom}px`,
        width: `${block.width}px`,
        minHeight: hasLinkedStrokes ? `${Math.max(20, block.height)}px` : `${block.height}px`,
        transform: `scale(${zoom}) rotate(${block.rotation}deg)`,
        transformOrigin: '0 0',
        backgroundColor: isShowingOriginal
          ? 'transparent'
          : (block.backgroundColor ?? 'rgba(255,255,255,0.01)'),
      }}
      onPointerDown={(e) => {
        // Only keep clicks inside an already-open Converted box from closing it;
        // do NOT open the toolbar accidentally when tapping/writing near text.
        if (isActive) {
          e.stopPropagation();
        }
      }}
      onWheel={(e) => e.stopPropagation()}
      className={`absolute z-20 flex flex-col rounded-lg transition ${
        passthroughPointer && !isActive ? 'pointer-events-none select-none' : ''
      } ${
        isActive
          ? 'border border-accent bg-surface/85 shadow-lg ring-1 ring-accent/40 backdrop-blur-[2px]'
          : isShowingOriginal
            ? 'border border-dashed border-accent/40 bg-accent/5'
            : 'border border-transparent'
      }`}
    >
      {/* Floating toolbar anchored ABOVE the text so opening/closing it NEVER shifts text downward */}
      {(isActive || isShowingOriginal) && (
      <div
        className="absolute right-0 bottom-full left-0 z-30 mb-1 min-w-[240px] overflow-hidden rounded-xl border border-border bg-surface/98 shadow-xl backdrop-blur-md"
      >
      <div
        className="flex items-center justify-between gap-1 border-b border-border/60 bg-surface/95 px-2 py-1 text-[11px]"
      >
        <button
          type="button"
          onPointerDown={(e) => handleDragStart(e, 'move')}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          title="Drag to move text block"
          className="inline-flex cursor-grab items-center gap-1 rounded px-1 py-0.5 text-fg-subtle hover:bg-surface-muted hover:text-fg active:cursor-grabbing"
        >
          <GripHorizontal className="h-3.5 w-3.5" />
          <span>{hasLinkedStrokes ? 'Converted' : 'Text'}</span>
        </button>

        <div className="flex items-center gap-1">
          {hasLinkedStrokes && (
            <button
              type="button"
              onClick={() =>
                onUpdate(
                  {
                    ...block,
                    displayMode: isShowingOriginal ? 'converted' : 'original',
                    updatedAt: new Date().toISOString(),
                  },
                  true,
                )
              }
              title="Toggle between Original Handwriting and Converted Text"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-bg px-1.5 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent-soft"
            >
              {isShowingOriginal ? (
                <>
                  <Eye className="h-3 w-3" />
                  Show Text
                </>
              ) : (
                <>
                  <PenTool className="h-3 w-3" />
                  Original Ink
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onDelete(block.id)}
            title="Erase this converted text (Undo restores it)"
            aria-label="Erase converted text"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-rose-500 hover:bg-rose-500/20"
          >
            <Eraser className="h-3 w-3" />
            <span>Erase</span>
          </button>

          <button
            type="button"
            onClick={() => onDelete(block.id)}
            title="Delete text block"
            aria-label="Delete text block"
            className="cursor-pointer rounded p-0.5 text-fg-subtle hover:bg-rose-500/10 hover:text-rose-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Rich TipTap Toolbar (shown when block is active & displaying text) */}
      {isActive && !isShowingOriginal && editor && (
        <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-surface px-1.5 py-1 text-[11px]">
          <button
            type="button"
            title="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive('bold') ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive('italic') ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Underline"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive('underline') ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <UnderlineIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Strikethrough"
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive('strike') ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </button>

          <span className="mx-0.5 h-3.5 w-px bg-border" />

          <button
            type="button"
            title="Heading 1"
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive('heading', { level: 1 }) ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <Heading1 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Heading 2"
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive('heading', { level: 2 }) ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>

          <span className="mx-0.5 h-3.5 w-px bg-border" />

          <button
            type="button"
            title="Bullet list"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive('bulletList') ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Numbered list"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive('orderedList') ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Checklist"
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive('taskList') ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Insert 3×3 Table"
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
            className="cursor-pointer rounded p-1 text-fg-muted hover:bg-surface-muted"
          >
            <TableIcon className="h-3.5 w-3.5" />
          </button>

          <span className="mx-0.5 h-3.5 w-px bg-border" />

          <button
            type="button"
            title="Align Left"
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive({ textAlign: 'left' }) ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Align Center"
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive({ textAlign: 'center' }) ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <AlignCenter className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Align Right"
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
            className={`cursor-pointer rounded p-1 ${editor.isActive({ textAlign: 'right' }) ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <AlignRight className="h-3.5 w-3.5" />
          </button>

          <span className="mx-0.5 h-3.5 w-px bg-border" />

          <button
            type="button"
            title="Highlight"
            onClick={() =>
              editor.chain().focus().toggleHighlight({ color: '#fef08a' }).run()
            }
            className={`cursor-pointer rounded p-1 ${editor.isActive('highlight') ? 'bg-amber-200 text-amber-900' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <Highlighter className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Hyperlink"
            onClick={() => {
              setShowLinkInput((v) => !v);
              setShowMathInput(false);
              setShowSpecialChars(false);
            }}
            className={`cursor-pointer rounded p-1 ${editor.isActive('link') ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <LinkIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Insert KaTeX math equation"
            onClick={() => {
              setShowMathInput((v) => !v);
              setShowLinkInput(false);
              setShowSpecialChars(false);
            }}
            className={`cursor-pointer rounded p-1 ${showMathInput ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <Sigma className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Special characters & Tamil letters"
            onClick={() => {
              setShowSpecialChars((v) => !v);
              setShowMathInput(false);
              setShowLinkInput(false);
            }}
            className={`cursor-pointer rounded p-1 ${showSpecialChars ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <Omega className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Font, color & background options"
            onClick={() => setShowStyleBar((v) => !v)}
            className={`cursor-pointer rounded p-1 ${showStyleBar ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-surface-muted'}`}
          >
            <Palette className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Font / Color / Background / Handwriting Style Bar */}
      {isActive && !isShowingOriginal && showStyleBar && editor && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-muted/60 px-2 py-1.5 text-[11px]">
          <select
            value={block.fontFamily}
            onChange={(e) => {
              const nextFamily = e.target.value as HandwritingFontFamily;
              const css = getFontCssFamily(nextFamily);
              editor.chain().focus().setFontFamily(css).run();
              onUpdate(
                { ...block, fontFamily: nextFamily, updatedAt: new Date().toISOString() },
                true,
              );
            }}
            aria-label="Font family"
            className="h-6 cursor-pointer rounded border border-border bg-surface px-1.5 text-[11px] text-fg"
          >
            {ALL_EDITOR_FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          <select
            value={`${block.fontSize}px`}
            onChange={(e) => {
              const size = e.target.value;
              editor.chain().focus().setFontSize(size).run();
              onUpdate(
                {
                  ...block,
                  fontSize: parseInt(size, 10) || 16,
                  updatedAt: new Date().toISOString(),
                },
                true,
              );
            }}
            aria-label="Font size"
            className="h-6 cursor-pointer rounded border border-border bg-surface px-1 text-[11px] text-fg"
          >
            {FONT_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-0.5">
            {TEXT_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                title={`Text color ${color}`}
                onClick={() => {
                  editor.chain().focus().setColor(color).run();
                  onUpdate(
                    { ...block, color, updatedAt: new Date().toISOString() },
                    true,
                  );
                }}
                style={{ backgroundColor: color }}
                className="h-4 w-4 cursor-pointer rounded-full border border-black/15"
              />
            ))}
          </div>

          <div className="flex items-center gap-0.5 border-l border-border pl-2">
            {BG_SWATCHES.map((bg) => (
              <button
                key={bg.label}
                type="button"
                title={`Block background: ${bg.label}`}
                onClick={() =>
                  onUpdate(
                    {
                      ...block,
                      backgroundColor: bg.value,
                      updatedAt: new Date().toISOString(),
                    },
                    true,
                  )
                }
                style={{
                  backgroundColor:
                    bg.value === 'transparent' ? 'transparent' : bg.value,
                }}
                className="h-4 w-4 cursor-pointer rounded border border-border-strong"
              />
            ))}
          </div>

          {hasLinkedStrokes && (
            <div className="flex w-full flex-wrap items-center gap-1 pt-1">
              <span className="text-[10px] text-fg-subtle">Quick Style:</span>
              {HANDWRITING_FONTS.map((hf) => (
                <button
                  key={hf.id}
                  type="button"
                  onClick={() => {
                    editor.chain().focus().setFontFamily(hf.cssFamily).run();
                    onUpdate(
                      {
                        ...block,
                        fontFamily: hf.id,
                        updatedAt: new Date().toISOString(),
                      },
                      true,
                    );
                  }}
                  style={{ fontFamily: hf.cssFamily }}
                  className={`cursor-pointer rounded border px-1.5 py-0.5 text-xs ${
                    block.fontFamily === hf.id
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-surface text-fg'
                  }`}
                >
                  {hf.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Link Input */}
      {isActive && !isShowingOriginal && showLinkInput && (
        <div className="flex items-center gap-1.5 border-b border-border bg-surface-muted/50 px-2 py-1.5 text-xs">
          <input
            type="url"
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyLink();
            }}
            placeholder="https://example.com"
            className="h-6 flex-1 rounded border border-border bg-bg px-2 text-xs text-fg focus:border-accent focus:outline-none"
          />
          <button
            type="button"
            onClick={applyLink}
            className="cursor-pointer rounded bg-accent px-2 py-1 text-[11px] font-semibold text-accent-fg"
          >
            Set Link
          </button>
        </div>
      )}

      {/* KaTeX Math Equation Input */}
      {isActive && !isShowingOriginal && showMathInput && (
        <div className="space-y-1.5 border-b border-border bg-surface-muted/50 px-2 py-2 text-xs">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={mathDraft}
              onChange={(e) => setMathDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') insertMath();
              }}
              placeholder="LaTeX, e.g. \frac{a}{b} + \sqrt{x}"
              className="h-6 flex-1 rounded border border-border bg-bg px-2 font-mono text-xs text-fg focus:border-accent focus:outline-none"
            />
            <button
              type="button"
              onClick={insertMath}
              className="cursor-pointer rounded bg-accent px-2 py-1 text-[11px] font-semibold text-accent-fg"
            >
              Insert
            </button>
          </div>
          <div
            className="rounded border border-border bg-paper px-2 py-1 text-center text-sm"
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(mathDraft || ' ', {
                throwOnError: false,
                displayMode: false,
              }),
            }}
          />
        </div>
      )}

      {/* Special Characters Picker */}
      {isActive && !isShowingOriginal && showSpecialChars && editor && (
        <div className="max-h-36 space-y-2 overflow-y-auto border-b border-border bg-surface-muted/50 px-2 py-2 text-xs">
          {SPECIAL_CHAR_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="mb-1 text-[10px] font-semibold text-fg-subtle uppercase">
                {group.label}
              </div>
              <div className="flex flex-wrap gap-1">
                {group.chars.map((char) => (
                  <button
                    key={char}
                    type="button"
                    onClick={() => editor.chain().focus().insertContent(char).run()}
                    className="h-6 min-w-6 cursor-pointer rounded border border-border bg-surface px-1 text-xs text-fg hover:border-accent hover:bg-accent-soft"
                  >
                    {char}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      </div>
      )}

      {/* Editor Content (or transparent placeholder when viewing original ink) */}
      {isShowingOriginal ? (
        <div className="flex flex-1 items-end justify-end p-2">
          <span className="rounded bg-surface/90 px-1.5 py-0.5 text-[10px] font-medium text-fg-subtle shadow-xs">
            Showing linked original handwriting
          </span>
        </div>
      ) : (
        <div
          style={{
            fontFamily: getFontCssFamily(block.fontFamily),
            fontSize: `${block.fontSize}px`,
            color: block.color,
            fontWeight: block.fontWeight ?? 400,
            lineHeight: block.lineHeight,
            textAlign: block.align,
          }}
          className={
            hasLinkedStrokes
              ? 'flex-1 px-0.5 py-0 text-fg'
              : 'flex-1 px-3 py-2 text-fg'
          }
        >
          <EditorContent editor={editor} />
        </div>
      )}

      {/* Bottom-right resize grip */}
      {isActive && (
        <button
          type="button"
          onPointerDown={(e) => handleDragStart(e, 'resize')}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          title="Drag to resize"
          aria-label="Resize text block"
          className="absolute right-0 bottom-0 h-4 w-4 cursor-nwse-resize rounded-tl-md bg-accent/80 hover:bg-accent"
        />
      )}
    </div>
  );
}

interface TextLayerProps {
  blocks: ConvertedTextBlock[];
  activeBlockId: string | null;
  zoom: number;
  stageOriginX: number;
  stageOriginY: number;
  passthroughPointer?: boolean;
  onActivateBlock: (id: string | null) => void;
  onUpdateBlock: (block: ConvertedTextBlock, persist?: boolean) => void;
  onDeleteBlock: (id: string) => void;
}

export function TextLayer({
  blocks,
  activeBlockId,
  zoom,
  stageOriginX,
  stageOriginY,
  passthroughPointer = false,
  onActivateBlock,
  onUpdateBlock,
  onDeleteBlock,
}: TextLayerProps) {
  if (blocks.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      <div className="pointer-events-auto contents">
        {blocks.map((block) => (
          <TextBlockCard
            key={block.id}
            block={block}
            isActive={activeBlockId === block.id}
            zoom={zoom}
            stageOriginX={stageOriginX}
            stageOriginY={stageOriginY}
            passthroughPointer={passthroughPointer}
            onActivate={onActivateBlock}
            onUpdate={onUpdateBlock}
            onDelete={onDeleteBlock}
          />
        ))}
      </div>
    </div>
  );
}
