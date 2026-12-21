import type { HandwritingFontFamily } from '../types/canvas';

export interface HandwritingFontOption {
  id: Exclude<HandwritingFontFamily, 'noto-sans-tamil' | 'system-sans'>;
  label: string;
  cssFamily: string;
  className: string;
  description: string;
  sampleEn: string;
  sampleTa: string;
  defaultWeight: 400 | 500 | 600 | 700;
  supportedWeights: Array<300 | 400 | 500 | 600 | 700>;
}

/**
 * 5 English Handwriting Font Styles with Noto Sans Tamil fallback
 * for seamless bilingual English + Tamil rendering.
 */
export const HANDWRITING_FONTS: HandwritingFontOption[] = [
  {
    id: 'caveat',
    label: 'Caveat',
    cssFamily: '"Caveat", "Noto Sans Tamil", cursive',
    className: 'font-hand-caveat',
    description: 'Relaxed, expressive modern pen handwriting',
    sampleEn: 'Notes flow like ink on paper.',
    sampleTa: 'தமிழ் குறிப்புகள் தெளிவாக.',
    defaultWeight: 500,
    supportedWeights: [400, 500, 600, 700],
  },
  {
    id: 'patrick',
    label: 'Patrick Hand',
    cssFamily: '"Patrick Hand", "Noto Sans Tamil", cursive',
    className: 'font-hand-patrick',
    description: 'Neat, readable classroom print style',
    sampleEn: 'Clean lectures & structured notes.',
    sampleTa: 'வகுப்பு குறிப்புகள் சுத்தமாக.',
    defaultWeight: 400,
    supportedWeights: [400],
  },
  {
    id: 'dancing',
    label: 'Dancing Script',
    cssFamily: '"Dancing Script", "Noto Sans Tamil", cursive',
    className: 'font-hand-dancing',
    description: 'Flowing cursive ideal for titles & journals',
    sampleEn: 'Graceful cursive journal style.',
    sampleTa: 'அழகான கையெழுத்து நடை.',
    defaultWeight: 600,
    supportedWeights: [400, 500, 600, 700],
  },
  {
    id: 'kalam',
    label: 'Kalam',
    cssFamily: '"Kalam", "Noto Sans Tamil", cursive',
    className: 'font-hand-kalam',
    description: 'Warm, grounded everyday notebook script',
    sampleEn: 'Steady everyday study notes.',
    sampleTa: 'தினசரி படிப்பு குறிப்புகள்.',
    defaultWeight: 400,
    supportedWeights: [300, 400, 700],
  },
  {
    id: 'shadows',
    label: 'Shadows Into Light',
    cssFamily: '"Shadows Into Light", "Noto Sans Tamil", cursive',
    className: 'font-hand-shadows',
    description: 'Airy, sketchy lettering for quick ideas',
    sampleEn: 'Quick brainstorms & creative doodles.',
    sampleTa: 'புதிய சிந்தனைகள் உடனடியாக.',
    defaultWeight: 400,
    supportedWeights: [400],
  },
];

export const ALL_EDITOR_FONTS: Array<{
  id: HandwritingFontFamily;
  label: string;
  cssFamily: string;
}> = [
  {
    id: 'system-sans',
    label: 'Sans (Default)',
    cssFamily: 'var(--font-sans)',
  },
  ...HANDWRITING_FONTS.map((f) => ({
    id: f.id,
    label: f.label,
    cssFamily: f.cssFamily,
  })),
  {
    id: 'noto-sans-tamil',
    label: 'Noto Sans Tamil',
    cssFamily: '"Noto Sans Tamil", sans-serif',
  },
];

export function getFontCssFamily(family: HandwritingFontFamily): string {
  const found = ALL_EDITOR_FONTS.find((f) => f.id === family);
  return found?.cssFamily ?? 'var(--font-sans)';
}

export const SPECIAL_CHAR_GROUPS: Array<{
  label: string;
  chars: string[];
}> = [
  {
    label: 'Math',
    chars: ['±', '×', '÷', '≠', '≈', '≤', '≥', '∞', '√', '∑', '∏', '∫', '∂', '∆', 'π', 'θ', 'α', 'β', 'γ', 'λ', 'μ', 'σ', 'Ω'],
  },
  {
    label: 'Arrows & Symbols',
    chars: ['→', '←', '↑', '↓', '↔', '⇒', '⇔', '•', '◦', '✓', '✗', '★', '☆', '§', '¶', '°', '™', '©'],
  },
  {
    label: 'Tamil Vowels & Marks',
    chars: ['அ', 'ஆ', 'இ', 'ஈ', 'உ', 'ஊ', 'எ', 'ஏ', 'ஐ', 'ஒ', 'ஓ', 'ஔ', 'ஃ', 'ஸ்ரீ'],
  },
];

export function containsTamilCharacters(text: string): boolean {
  return /[\u0B80-\u0BFF]/.test(text);
}
