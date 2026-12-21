import type { CSSProperties } from 'react';
import { buildTemplateDataUrl } from '../../lib/templates';
import type { PageTemplateConfig, PaperTemplate } from '../../types/notebook';

export function getPaperTemplateStyle(
  template: PaperTemplate,
  bgColor = '#ffffff',
  config?: PageTemplateConfig,
): CSSProperties {
  if (template === 'custom' && config?.backgroundImage) {
    return {
      backgroundColor: bgColor,
      backgroundImage: `url("${config.backgroundImage}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    };
  }

  const url = buildTemplateDataUrl(template, 794, 1123, bgColor, config);
  return {
    backgroundColor: bgColor,
    backgroundImage: `url("${url}")`,
    backgroundSize: '100% 100%',
    backgroundRepeat: 'no-repeat',
  };
}
