import React, { useEffect, useMemo } from 'react';
import { useStorefrontTheme } from '../engine/ThemeProvider';
import {
  isSafeDeveloperHrefOrSrc,
  sanitizeDeveloperBlockHtml,
} from '../utils/developerHtmlSanitizer';
import type { StorefrontCustomBlockDefinition } from '../types/theme.types';

interface DeclarativeBlockSectionProps {
  section?: {
    type?: string;
    variant?: string;
    settings?: Record<string, unknown>;
  };
  settings?: Record<string, unknown>;
}

const escapeHtmlValue = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const resolveFieldValue = (
  keyPath: string,
  settings: Record<string, unknown>,
  blockDef: StorefrontCustomBlockDefinition,
): string => {
  const cleanKey = keyPath.replace(/^settings\./, '').trim();
  const rawVal = Object.prototype.hasOwnProperty.call(settings, cleanKey)
    ? settings[cleanKey]
    : undefined;
  if (rawVal !== undefined && rawVal !== null && String(rawVal) !== '') {
    return String(rawVal);
  }
  const fieldDef = blockDef.fields?.find((f) => f.key === cleanKey);
  return fieldDef?.placeholder ? String(fieldDef.placeholder) : '';
};

export const renderDeclarativeBlockTemplate = (
  blockDef: StorefrontCustomBlockDefinition,
  settings: Record<string, unknown>,
): string => {
  const template = typeof blockDef.template === 'string' ? blockDef.template : '';
  if (!template.trim()) return '';

  // Interpolate {{settings.key}} or {{key}} with HTML-escaped values.
  const interpolated = template.replace(
    /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g,
    (match, keyPath: string, offset: number, fullString: string) => {
      const value = resolveFieldValue(keyPath, settings, blockDef);
      const preceding = fullString.slice(Math.max(0, offset - 20), offset);
      if (/\b(?:href|src)\s*=\s*["']?$/i.test(preceding)) {
        return isSafeDeveloperHrefOrSrc(value) ? escapeHtmlValue(value) : '';
      }
      return escapeHtmlValue(value);
    },
  );

  return sanitizeDeveloperBlockHtml(interpolated);
};

const DeclarativeBlockSection: React.FC<DeclarativeBlockSectionProps> = ({
  section,
  settings = {},
}) => {
  const { theme, activePageKey } = useStorefrontTheme();
  const blockId = String(
    section?.variant || settings?.blockId || section?.settings?.blockId || '',
  ).trim();

  const blockDef = useMemo(
    () => theme?.customBlocks?.find((b) => b.id === blockId) || null,
    [theme?.customBlocks, blockId],
  );

  const isProtectedPage =
    activePageKey === 'checkout' ||
    activePageKey === 'login' ||
    activePageKey === 'register';

  const blockScopeAttr = `${theme?.id || 'theme'}:${blockId}`;

  useEffect(() => {
    if (isProtectedPage || !blockDef?.css || !blockId) return;
    const rawCss = blockDef.css.trim();
    if (
      !rawCss ||
      /<\/?script|<\/?style|javascript\s*:|vbscript\s*:|@import\b|expression\s*\(/i.test(rawCss)
    ) {
      return;
    }
    const styleId = `maxp-custom-block-css-${blockId}`;
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    if (styleEl.textContent !== rawCss) {
      styleEl.textContent = rawCss;
    }
    return () => {
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();
    };
  }, [blockDef?.css, blockId, isProtectedPage]);

  const sanitizedHtml = useMemo(() => {
    if (!blockDef || isProtectedPage) return '';
    return renderDeclarativeBlockTemplate(blockDef, settings);
  }, [blockDef, isProtectedPage, settings]);

  if (!blockDef || !sanitizedHtml) {
    return null;
  }

  return (
    <section
      data-custom-block={blockScopeAttr}
      data-block-id={blockDef.id}
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
};

export default DeclarativeBlockSection;
