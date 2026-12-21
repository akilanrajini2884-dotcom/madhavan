import type {
  PageOrientation,
  PageSize,
  PageTemplateConfig,
  PaperTemplate,
} from '../types/notebook';

export interface TemplateMeta {
  id: PaperTemplate;
  label: string;
  category: 'Basic' | 'Structured' | 'Planners' | 'Study' | 'Creative';
  description: string;
  defaultLineSpacing: number;
  defaultMargin: number;
}

export const ALL_TEMPLATES: TemplateMeta[] = [
  { id: 'blank', label: 'Blank Paper', category: 'Basic', description: 'Clean distraction-free canvas', defaultLineSpacing: 28, defaultMargin: 32 },
  { id: 'ruled', label: 'Ruled Paper', category: 'Basic', description: 'Classic wide horizontal lines', defaultLineSpacing: 32, defaultMargin: 40 },
  { id: 'college-ruled', label: 'College Ruled', category: 'Basic', description: 'Compact lines with red margin', defaultLineSpacing: 22, defaultMargin: 48 },
  { id: 'grid', label: 'Grid Paper', category: 'Basic', description: 'Crisp graph squares for math & UI', defaultLineSpacing: 24, defaultMargin: 24 },
  { id: 'dotted', label: 'Dotted Paper', category: 'Basic', description: 'Subtle bullet-journal dot grid', defaultLineSpacing: 24, defaultMargin: 24 },
  { id: 'cornell', label: 'Cornell Notes', category: 'Structured', description: 'Cue column, notes & summary box', defaultLineSpacing: 26, defaultMargin: 36 },
  { id: 'meeting', label: 'Meeting Notes', category: 'Structured', description: 'Header, agenda, notes & actions', defaultLineSpacing: 26, defaultMargin: 36 },
  { id: 'daily-planner', label: 'Daily Planner', category: 'Planners', description: 'Schedule slots, priorities & notes', defaultLineSpacing: 28, defaultMargin: 32 },
  { id: 'weekly-planner', label: 'Weekly Planner', category: 'Planners', description: '7-day layout with weekly goals', defaultLineSpacing: 24, defaultMargin: 32 },
  { id: 'monthly-planner', label: 'Monthly Planner', category: 'Planners', description: 'Calendar grid with monthly focus', defaultLineSpacing: 24, defaultMargin: 28 },
  { id: 'study-notes', label: 'Study Notes', category: 'Study', description: 'Key concepts, questions & summary', defaultLineSpacing: 26, defaultMargin: 36 },
  { id: 'exam-prep', label: 'Exam Preparation', category: 'Study', description: 'Topics checklist, formulas & quiz', defaultLineSpacing: 26, defaultMargin: 36 },
  { id: 'project-plan', label: 'Project Planning', category: 'Structured', description: 'Goals, milestones, tasks & risks', defaultLineSpacing: 26, defaultMargin: 32 },
  { id: 'todo-list', label: 'To-Do List', category: 'Planners', description: 'Checkboxes, priority tags & notes', defaultLineSpacing: 32, defaultMargin: 36 },
  { id: 'music', label: 'Music Notation', category: 'Creative', description: 'Clean 5-line musical staves', defaultLineSpacing: 26, defaultMargin: 40 },
  { id: 'custom', label: 'Custom Background', category: 'Creative', description: 'Solid tint or custom background image', defaultLineSpacing: 24, defaultMargin: 32 },
];

export const PAPER_COLOR_PRESETS = [
  { id: 'white', label: 'Pure White', value: '#ffffff' },
  { id: 'ivory', label: 'Warm Ivory', value: '#fefdf5' },
  { id: 'cream', label: 'Classic Cream', value: '#fbf3e0' },
  { id: 'mint', label: 'Soft Mint', value: '#f0fdf4' },
  { id: 'sky', label: 'Cool Sky', value: '#f0f9ff' },
  { id: 'slate-light', label: 'Draft Gray', value: '#f1f5f9' },
  { id: 'dark', label: 'Midnight', value: '#131c2e' },
];

export const LINE_COLOR_PRESETS = [
  '#cbd5e1',
  '#94a3b8',
  '#93c5fd',
  '#a7f3d0',
  '#fcd34d',
  '#fda4af',
  '#334155',
];

export function getPageDimensions(
  size: PageSize,
  orientation: PageOrientation,
): { width: number; height: number } {
  const base =
    size === 'letter'
      ? { width: 816, height: 1056 }
      : size === 'legal'
        ? { width: 816, height: 1344 }
        : size === 'a5'
          ? { width: 559, height: 794 }
          : { width: 794, height: 1123 }; // A4 / infinite baseline

  if (orientation === 'landscape') {
    return { width: base.height, height: base.width };
  }
  return base;
}

function esc(str: string): string {
  return str.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

/**
 * Generates a razor-sharp inline SVG string for all 16 INKFLOW templates
 * respecting custom paper color, line color, line spacing, and margins.
 */
export function buildTemplateSvg(
  template: PaperTemplate,
  width: number,
  height: number,
  bgColor = '#ffffff',
  config?: PageTemplateConfig,
): string {
  const line = config?.lineColor ?? (bgColor === '#131c2e' ? '#293548' : '#cbd5e1');
  const accent = '#6366f1';
  const redMargin = '#f43f5e';
  const spacing = Math.max(14, Math.min(56, config?.lineSpacing ?? 26));
  const m = Math.max(12, Math.min(80, config?.margin ?? 36));
  const isDark = bgColor === '#131c2e';
  const labelColor = isDark ? '#94a3b8' : '#64748b';
  const cardBg = isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.025)';

  const parts: string[] = [
    `<rect width="${width}" height="${height}" fill="${esc(bgColor)}" />`,
  ];

  const addRuledLines = (startY: number, endY: number, x1 = m, x2 = width - m, step = spacing) => {
    for (let y = startY; y <= endY; y += step) {
      parts.push(`<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${esc(line)}" stroke-width="1" />`);
    }
  };

  switch (template) {
    case 'ruled': {
      addRuledLines(m + spacing, height - m, 0, width, spacing);
      break;
    }
    case 'college-ruled': {
      addRuledLines(m + spacing, height - m, 0, width, spacing);
      parts.push(
        `<line x1="${m * 1.6}" y1="0" x2="${m * 1.6}" y2="${height}" stroke="${redMargin}" stroke-opacity="0.55" stroke-width="1.2" />`,
      );
      break;
    }
    case 'grid': {
      for (let x = m; x <= width - m; x += spacing) {
        parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="${esc(line)}" stroke-width="0.9" />`);
      }
      for (let y = m; y <= height - m; y += spacing) {
        parts.push(`<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="${esc(line)}" stroke-width="0.9" />`);
      }
      break;
    }
    case 'dotted': {
      for (let y = m; y <= height - m; y += spacing) {
        for (let x = m; x <= width - m; x += spacing) {
          parts.push(`<circle cx="${x}" cy="${y}" r="1.4" fill="${esc(line)}" />`);
        }
      }
      break;
    }
    case 'cornell': {
      const headerY = m + 56;
      const cueX = Math.round(width * 0.28);
      const summaryY = height - m - 140;
      parts.push(`<text x="${m}" y="${m + 20}" font-family="sans-serif" font-size="11" font-weight="700" fill="${labelColor}">TOPIC / TITLE</text>`);
      parts.push(`<text x="${width - m - 140}" y="${m + 20}" font-family="sans-serif" font-size="11" font-weight="700" fill="${labelColor}">DATE:</text>`);
      parts.push(`<line x1="${m}" y1="${headerY}" x2="${width - m}" y2="${headerY}" stroke="${esc(accent)}" stroke-width="1.5" />`);
      parts.push(`<line x1="${cueX}" y1="${headerY}" x2="${cueX}" y2="${summaryY}" stroke="${redMargin}" stroke-opacity="0.5" stroke-width="1.4" />`);
      parts.push(`<line x1="${m}" y1="${summaryY}" x2="${width - m}" y2="${summaryY}" stroke="${esc(accent)}" stroke-width="1.5" />`);
      parts.push(`<text x="${m}" y="${headerY + 18}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">CUES &amp; QUESTIONS</text>`);
      parts.push(`<text x="${cueX + 12}" y="${headerY + 18}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">NOTES</text>`);
      parts.push(`<text x="${m}" y="${summaryY + 18}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">SUMMARY</text>`);
      addRuledLines(headerY + spacing + 14, summaryY - 12, cueX + 10, width - m, spacing);
      addRuledLines(summaryY + spacing + 14, height - m, m, width - m, spacing);
      break;
    }
    case 'meeting': {
      const boxH = 74;
      const actionY = height - m - 180;
      parts.push(`<text x="${m}" y="${m + 22}" font-family="sans-serif" font-size="16" font-weight="700" fill="${labelColor}">MEETING NOTES</text>`);
      parts.push(`<rect x="${m}" y="${m + 34}" width="${width - m * 2}" height="${boxH}" rx="8" fill="${cardBg}" stroke="${esc(line)}" />`);
      parts.push(`<text x="${m + 12}" y="${m + 56}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">DATE / TIME</text>`);
      parts.push(`<text x="${width / 2}" y="${m + 56}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">ATTENDEES</text>`);
      parts.push(`<line x1="${m + 12}" y1="${m + 78}" x2="${width - m - 12}" y2="${m + 78}" stroke="${esc(line)}" />`);
      parts.push(`<text x="${m + 12}" y="${m + 96}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">AGENDA</text>`);
      parts.push(`<text x="${m}" y="${m + boxH + 58}" font-family="sans-serif" font-size="11" font-weight="700" fill="${esc(accent)}">DISCUSSION NOTES</text>`);
      addRuledLines(m + boxH + 80, actionY - 18, m, width - m, spacing);
      parts.push(`<rect x="${m}" y="${actionY}" width="${width - m * 2}" height="160" rx="8" fill="${cardBg}" stroke="${esc(line)}" />`);
      parts.push(`<text x="${m + 12}" y="${actionY + 20}" font-family="sans-serif" font-size="11" font-weight="700" fill="${esc(accent)}">ACTION ITEMS</text>`);
      for (let i = 0; i < 4; i++) {
        const cy = actionY + 42 + i * 28;
        parts.push(`<rect x="${m + 14}" y="${cy - 10}" width="12" height="12" rx="2" fill="none" stroke="${esc(line)}" stroke-width="1.3" />`);
        parts.push(`<line x1="${m + 34}" y1="${cy + 2}" x2="${width - m - 14}" y2="${cy + 2}" stroke="${esc(line)}" />`);
      }
      break;
    }
    case 'daily-planner': {
      const colX = Math.round(width * 0.56);
      const topY = m + 56;
      parts.push(`<text x="${m}" y="${m + 24}" font-family="sans-serif" font-size="17" font-weight="700" fill="${labelColor}">DAILY PLANNER</text>`);
      parts.push(`<text x="${width - m - 120}" y="${m + 24}" font-family="sans-serif" font-size="11" font-weight="600" fill="${labelColor}">DATE:</text>`);
      parts.push(`<line x1="${m}" y1="${topY - 10}" x2="${width - m}" y2="${topY - 10}" stroke="${esc(accent)}" stroke-width="1.5" />`);
      parts.push(`<text x="${m}" y="${topY + 12}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">SCHEDULE</text>`);
      for (let h = 6; h <= 20; h++) {
        const rowY = topY + 34 + (h - 6) * 44;
        if (rowY > height - m) break;
        const label = `${h > 12 ? h - 12 : h}:00 ${h >= 12 ? 'PM' : 'AM'}`;
        parts.push(`<text x="${m}" y="${rowY}" font-family="sans-serif" font-size="9" fill="${labelColor}">${label}</text>`);
        parts.push(`<line x1="${m + 46}" y1="${rowY + 4}" x2="${colX - 18}" y2="${rowY + 4}" stroke="${esc(line)}" />`);
      }
      parts.push(`<text x="${colX}" y="${topY + 12}" font-family="sans-serif" font-size="10" font-weight="700" fill="${esc(accent)}">TOP PRIORITIES</text>`);
      for (let i = 0; i < 4; i++) {
        const py = topY + 38 + i * 32;
        parts.push(`<circle cx="${colX + 8}" cy="${py - 4}" r="6" fill="none" stroke="${esc(accent)}" stroke-width="1.3" />`);
        parts.push(`<line x1="${colX + 22}" y1="${py + 2}" x2="${width - m}" y2="${py + 2}" stroke="${esc(line)}" />`);
      }
      const todoY = topY + 190;
      parts.push(`<text x="${colX}" y="${todoY}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">TO-DO LIST</text>`);
      for (let i = 0; i < 8; i++) {
        const ty = todoY + 26 + i * 28;
        if (ty > height - 220) break;
        parts.push(`<rect x="${colX + 2}" y="${ty - 10}" width="11" height="11" rx="2" fill="none" stroke="${esc(line)}" />`);
        parts.push(`<line x1="${colX + 20}" y1="${ty + 1}" x2="${width - m}" y2="${ty + 1}" stroke="${esc(line)}" />`);
      }
      const notesY = height - m - 180;
      parts.push(`<rect x="${colX}" y="${notesY}" width="${width - m - colX}" height="170" rx="8" fill="${cardBg}" stroke="${esc(line)}" />`);
      parts.push(`<text x="${colX + 10}" y="${notesY + 18}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">NOTES</text>`);
      break;
    }
    case 'weekly-planner': {
      const days = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY', 'WEEKLY GOALS'];
      const topY = m + 46;
      parts.push(`<text x="${m}" y="${m + 24}" font-family="sans-serif" font-size="17" font-weight="700" fill="${labelColor}">WEEKLY PLANNER</text>`);
      const cols = 2;
      const rows = 4;
      const gap = 12;
      const cellW = (width - m * 2 - gap) / cols;
      const cellH = (height - topY - m - gap * (rows - 1)) / rows;
      days.forEach((day, idx) => {
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        const x = m + c * (cellW + gap);
        const y = topY + r * (cellH + gap);
        parts.push(`<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="8" fill="${idx === 7 ? cardBg : 'none'}" stroke="${esc(idx === 7 ? accent : line)}" />`);
        parts.push(`<text x="${x + 10}" y="${y + 18}" font-family="sans-serif" font-size="10" font-weight="700" fill="${idx === 7 ? accent : labelColor}">${day}</text>`);
        parts.push(`<line x1="${x + 8}" y1="${y + 26}" x2="${x + cellW - 8}" y2="${y + 26}" stroke="${esc(line)}" />`);
      });
      break;
    }
    case 'monthly-planner': {
      const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
      const topY = m + 64;
      parts.push(`<text x="${m}" y="${m + 26}" font-family="sans-serif" font-size="18" font-weight="700" fill="${labelColor}">MONTHLY PLANNER</text>`);
      const gridW = width - m * 2;
      const cellW = gridW / 7;
      const cellH = (height - topY - m) / 5;
      days.forEach((d, idx) => {
        parts.push(`<text x="${m + idx * cellW + cellW / 2}" y="${topY - 8}" text-anchor="middle" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">${d}</text>`);
      });
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 7; c++) {
          const x = m + c * cellW;
          const y = topY + r * cellH;
          parts.push(`<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" fill="none" stroke="${esc(line)}" />`);
        }
      }
      break;
    }
    case 'study-notes': {
      const topY = m + 56;
      const splitX = Math.round(width * 0.3);
      parts.push(`<text x="${m}" y="${m + 22}" font-family="sans-serif" font-size="16" font-weight="700" fill="${labelColor}">STUDY NOTES</text>`);
      parts.push(`<text x="${width - m - 140}" y="${m + 22}" font-family="sans-serif" font-size="11" fill="${labelColor}">SUBJECT:</text>`);
      parts.push(`<rect x="${m}" y="${topY}" width="${splitX - m - 10}" height="${height - topY - m - 130}" rx="8" fill="${cardBg}" stroke="${esc(line)}" />`);
      parts.push(`<text x="${m + 10}" y="${topY + 18}" font-family="sans-serif" font-size="10" font-weight="700" fill="${esc(accent)}">KEY TERMS</text>`);
      addRuledLines(topY + 18, height - m - 130, splitX + 6, width - m, spacing);
      parts.push(`<rect x="${m}" y="${height - m - 116}" width="${width - m * 2}" height="106" rx="8" fill="${cardBg}" stroke="${esc(accent)}" />`);
      parts.push(`<text x="${m + 12}" y="${height - m - 96}" font-family="sans-serif" font-size="10" font-weight="700" fill="${esc(accent)}">TAKEAWAYS &amp; SUMMARY</text>`);
      break;
    }
    case 'exam-prep': {
      parts.push(`<text x="${m}" y="${m + 24}" font-family="sans-serif" font-size="16" font-weight="700" fill="${labelColor}">EXAM PREPARATION</text>`);
      const sectionW = width - m * 2;
      const box1Y = m + 42;
      parts.push(`<rect x="${m}" y="${box1Y}" width="${sectionW}" height="160" rx="8" fill="${cardBg}" stroke="${esc(line)}" />`);
      parts.push(`<text x="${m + 12}" y="${box1Y + 20}" font-family="sans-serif" font-size="10" font-weight="700" fill="${esc(accent)}">SYLLABUS CHECKLIST</text>`);
      for (let i = 0; i < 4; i++) {
        const cy = box1Y + 46 + i * 28;
        parts.push(`<rect x="${m + 14}" y="${cy - 10}" width="11" height="11" rx="2" fill="none" stroke="${esc(line)}" />`);
        parts.push(`<line x1="${m + 32}" y1="${cy + 2}" x2="${width - m - 14}" y2="${cy + 2}" stroke="${esc(line)}" />`);
      }
      const box2Y = box1Y + 180;
      parts.push(`<rect x="${m}" y="${box2Y}" width="${sectionW}" height="180" rx="8" fill="none" stroke="${esc(line)}" stroke-dasharray="5 3" />`);
      parts.push(`<text x="${m + 12}" y="${box2Y + 20}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">KEY FORMULAS / DIAGRAMS</text>`);
      const qY = box2Y + 200;
      parts.push(`<text x="${m}" y="${qY}" font-family="sans-serif" font-size="10" font-weight="700" fill="${esc(accent)}">PRACTICE QUESTIONS &amp; ANSWERS</text>`);
      addRuledLines(qY + 24, height - m, m, width - m, spacing);
      break;
    }
    case 'project-plan': {
      parts.push(`<text x="${m}" y="${m + 24}" font-family="sans-serif" font-size="16" font-weight="700" fill="${labelColor}">PROJECT PLAN</text>`);
      const w2 = (width - m * 2 - 14) / 2;
      const y1 = m + 42;
      parts.push(`<rect x="${m}" y="${y1}" width="${w2}" height="120" rx="8" fill="${cardBg}" stroke="${esc(line)}" />`);
      parts.push(`<text x="${m + 12}" y="${y1 + 20}" font-family="sans-serif" font-size="10" font-weight="700" fill="${esc(accent)}">OBJECTIVES</text>`);
      parts.push(`<rect x="${m + w2 + 14}" y="${y1}" width="${w2}" height="120" rx="8" fill="${cardBg}" stroke="${esc(line)}" />`);
      parts.push(`<text x="${m + w2 + 26}" y="${y1 + 20}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">TIMELINE / DEADLINE</text>`);
      const y2 = y1 + 140;
      parts.push(`<text x="${m}" y="${y2}" font-family="sans-serif" font-size="10" font-weight="700" fill="${esc(accent)}">MILESTONES &amp; TASKS</text>`);
      for (let i = 0; i < 6; i++) {
        const my = y2 + 26 + i * 38;
        parts.push(`<rect x="${m}" y="${my}" width="${width - m * 2}" height="28" rx="6" fill="none" stroke="${esc(line)}" />`);
      }
      const y3 = y2 + 274;
      parts.push(`<text x="${m}" y="${y3}" font-family="sans-serif" font-size="10" font-weight="700" fill="${labelColor}">RISKS &amp; NOTES</text>`);
      addRuledLines(y3 + 22, height - m, m, width - m, spacing);
      break;
    }
    case 'todo-list': {
      parts.push(`<text x="${m}" y="${m + 26}" font-family="sans-serif" font-size="18" font-weight="700" fill="${labelColor}">TO-DO LIST</text>`);
      for (let y = m + 64; y <= height - m; y += spacing) {
        parts.push(`<rect x="${m}" y="${y - 12}" width="14" height="14" rx="3" fill="none" stroke="${esc(accent)}" stroke-width="1.3" />`);
        parts.push(`<line x1="${m + 24}" y1="${y + 2}" x2="${width - m}" y2="${y + 2}" stroke="${esc(line)}" />`);
      }
      break;
    }
    case 'music': {
      const staffGap = Math.max(24, spacing * 1.35);
      let y = m + 36;
      while (y + 32 <= height - m) {
        for (let l = 0; l < 5; l++) {
          const ly = y + l * 7;
          parts.push(`<line x1="${m}" y1="${ly}" x2="${width - m}" y2="${ly}" stroke="${esc(line)}" stroke-width="1" />`);
        }
        y += 32 + staffGap;
      }
      break;
    }
    case 'custom':
    case 'blank':
    default:
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
}

export function buildTemplateDataUrl(
  template: PaperTemplate,
  width: number,
  height: number,
  bgColor = '#ffffff',
  config?: PageTemplateConfig,
): string {
  const svg = buildTemplateSvg(template, width, height, bgColor, config);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface RuledLineGeometry {
  startY: number;
  endY: number;
  step: number;
}

/**
 * Returns the exact horizontal ruled-line geometry matching `buildTemplateSvg`
 * so OCR-converted text snaps accurately onto the same line as handwriting.
 */
export function getRuledLineGeometry(
  template: PaperTemplate,
  pageHeight: number,
  config?: PageTemplateConfig,
): RuledLineGeometry | null {
  const meta = ALL_TEMPLATES.find((t) => t.id === template);
  const spacing = Math.max(
    14,
    Math.min(56, config?.lineSpacing ?? meta?.defaultLineSpacing ?? 26),
  );
  const m = Math.max(12, Math.min(80, config?.margin ?? meta?.defaultMargin ?? 36));

  switch (template) {
    case 'ruled':
    case 'college-ruled':
      return { startY: m + spacing, endY: pageHeight - m, step: spacing };
    case 'cornell':
      return {
        startY: m + 56 + spacing + 14,
        endY: pageHeight - m - 140 - 12,
        step: spacing,
      };
    case 'meeting':
      return {
        startY: m + 74 + 80,
        endY: pageHeight - m - 180 - 18,
        step: spacing,
      };
    case 'study-notes':
      return {
        startY: m + 56 + 18,
        endY: pageHeight - m - 130,
        step: spacing,
      };
    case 'exam-prep':
      return {
        startY: m + 42 + 180 + 200 + 24,
        endY: pageHeight - m,
        step: spacing,
      };
    case 'project-plan':
      return {
        startY: m + 42 + 140 + 274 + 22,
        endY: pageHeight - m,
        step: spacing,
      };
    case 'todo-list':
      return { startY: m + 64 + 2, endY: pageHeight - m, step: spacing };
    default:
      return null;
  }
}

export interface AlignedConvertedBox {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
}

/**
 * Computes tight position, fontSize, and lineHeight from raw stroke points so
 * converted text stays on the exact same line (and ruled baseline) as ink.
 */
export function computeAlignedConvertedBox(params: {
  strokes: Array<{
    points: Array<{ x: number; y: number }>;
    bbox: { minX: number; minY: number; maxX: number; maxY: number };
  }>;
  text: string;
  language: 'en' | 'ta' | 'mixed';
  template: PaperTemplate;
  pageHeight: number;
  templateConfig?: PageTemplateConfig;
}): AlignedConvertedBox {
  const { strokes, text, language, template, pageHeight, templateConfig } =
    params;

  let rawMinX = Infinity;
  let rawMinY = Infinity;
  let rawMaxX = -Infinity;
  let rawMaxY = -Infinity;

  for (const s of strokes) {
    if (s.points.length > 0) {
      for (const p of s.points) {
        if (p.x < rawMinX) rawMinX = p.x;
        if (p.y < rawMinY) rawMinY = p.y;
        if (p.x > rawMaxX) rawMaxX = p.x;
        if (p.y > rawMaxY) rawMaxY = p.y;
      }
    } else {
      rawMinX = Math.min(rawMinX, s.bbox.minX);
      rawMinY = Math.min(rawMinY, s.bbox.minY);
      rawMaxX = Math.max(rawMaxX, s.bbox.maxX);
      rawMaxY = Math.max(rawMaxY, s.bbox.maxY);
    }
  }

  if (!Number.isFinite(rawMinX)) {
    return { x: 24, y: 24, width: 200, height: 28, fontSize: 18, lineHeight: 1.05 };
  }

  const lines = text.split('\n');
  const lineCount = Math.max(1, lines.length);
  const isMultiline = lineCount > 1;
  const isTamil = language === 'ta' || language === 'mixed';
  const rawWidth = Math.max(16, rawMaxX - rawMinX);
  const rawHeight = Math.max(10, rawMaxY - rawMinY);
  const ascenderRatio = isTamil ? 0.76 : 0.78;
  // Border top (1px) inside TextLayer block wrapper
  const borderTopPx = 1;

  const ruled = getRuledLineGeometry(template, pageHeight, templateConfig);

  let fontSize: number;
  let lineHeight: number;
  let y: number;

  if (ruled) {
    // Match font height cleanly to the ruled line spacing
    fontSize = Math.round(
      Math.max(13, Math.min(28, ruled.step * (isTamil ? 0.64 : 0.74))),
    );
    lineHeight = isMultiline
      ? Number((ruled.step / fontSize).toFixed(3))
      : 1.0;

    // Use the vertical CENTER of the first written row so tall descenders
    // (g, y, p, j, ழ, etc.) never cause Math.round() to jump to the NEXT line.
    const rawCenterY = isMultiline
      ? rawMinY + (rawHeight / lineCount) * 0.5
      : (rawMinY + rawMaxY) * 0.5;
    const firstRowMidOffset = ruled.step * 0.5;
    const rowIdx = Math.round(
      (rawCenterY - (ruled.startY - firstRowMidOffset)) / ruled.step,
    );
    const snappedLineY = ruled.startY + rowIdx * ruled.step;
    const withinSheet =
      snappedLineY >= ruled.startY - 2 && snappedLineY <= ruled.endY + 2;

    const targetBaselineY = withinSheet ? snappedLineY : rawCenterY + fontSize * 0.35;
    // Place the text baseline directly on `targetBaselineY` without adding an extra line height
    const baselineOffset = fontSize * ascenderRatio + borderTopPx;
    y = Math.max(2, targetBaselineY - baselineOffset);
  } else {
    const perLineHeight = rawHeight / lineCount;
    fontSize = Math.round(
      Math.max(15, Math.min(34, perLineHeight * (isTamil ? 0.64 : 0.74))),
    );
    lineHeight = isMultiline ? (isTamil ? 1.24 : 1.16) : 1.0;
    const rawCenterY = isMultiline
      ? rawMinY + perLineHeight * 0.5
      : (rawMinY + rawMaxY) * 0.5;
    // Anchor directly to the vertical center of the original ink stroke bbox
    y = Math.max(4, rawCenterY - (fontSize * lineHeight) * 0.5 - borderTopPx);
  }

  const singleLineHeight = Math.round(fontSize * lineHeight + 2);
  const height = isMultiline
    ? Math.max(singleLineHeight * lineCount, Math.round(rawHeight + 2))
    : singleLineHeight;

  return {
    x: Math.max(8, Math.round(rawMinX)),
    y: Math.round(y),
    width: Math.max(120, Math.min(620, Math.round(rawWidth + 32))),
    height,
    fontSize,
    lineHeight,
  };
}
