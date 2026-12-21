import { memo, useMemo } from 'react';
import { Layer, Path } from 'react-konva';
import {
  getFreehandOutline,
  getSvgPathFromStroke,
  isPenHighlighter,
} from '../../lib/inkEngine';
import type { Stroke } from '../../types/canvas';

interface InkStrokePathProps {
  stroke: Stroke;
  isSelected: boolean;
  isDarkPaper: boolean;
}

const InkStrokePath = memo(function InkStrokePath({
  stroke,
  isSelected,
  isDarkPaper,
}: InkStrokePathProps) {
  const pathData = useMemo(() => {
    const outline = getFreehandOutline(stroke.points, stroke.pen);
    return getSvgPathFromStroke(outline);
  }, [stroke.points, stroke.pen]);

  if (!pathData) return null;

  const isHighlighter = isPenHighlighter(stroke.pen.style);
  const strokeOpacity = Math.max(0.05, Math.min(1, stroke.pen.opacity));

  return (
    <Path
      data={pathData}
      fill={stroke.pen.color}
      opacity={strokeOpacity}
      globalCompositeOperation={
        isHighlighter && !isDarkPaper ? 'multiply' : 'source-over'
      }
      stroke={isSelected ? '#3b82f6' : undefined}
      strokeWidth={isSelected ? 1.5 : 0}
      dash={isSelected ? [4, 3] : undefined}
      listening={false}
      perfectDrawEnabled={false}
    />
  );
});

interface InkLayerProps {
  strokes: Stroke[];
  selectedStrokeIds: string[];
  isDarkPaper: boolean;
}

export const InkLayer = memo(function InkLayer({
  strokes,
  selectedStrokeIds,
  isDarkPaper,
}: InkLayerProps) {
  const selectedSet = useMemo(
    () => new Set(selectedStrokeIds),
    [selectedStrokeIds],
  );

  // Draw highlighters beneath regular ink strokes for authentic marker layering
  const { highlighters, inks } = useMemo(() => {
    const sorted = [...strokes].sort((a, b) => a.zIndex - b.zIndex);
    const hl: Stroke[] = [];
    const ink: Stroke[] = [];
    for (const s of sorted) {
      if (isPenHighlighter(s.pen.style)) {
        hl.push(s);
      } else {
        ink.push(s);
      }
    }
    return { highlighters: hl, inks: ink };
  }, [strokes]);

  return (
    <Layer listening={false}>
      {highlighters.map((stroke) => (
        <InkStrokePath
          key={stroke.id}
          stroke={stroke}
          isSelected={selectedSet.has(stroke.id)}
          isDarkPaper={isDarkPaper}
        />
      ))}
      {inks.map((stroke) => (
        <InkStrokePath
          key={stroke.id}
          stroke={stroke}
          isSelected={selectedSet.has(stroke.id)}
          isDarkPaper={isDarkPaper}
        />
      ))}
    </Layer>
  );
});
