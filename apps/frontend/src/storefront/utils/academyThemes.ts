export const ACADEMY_GLAZIER_THEME_IDS = new Set([
  'academy-stage-3d',
  'edu-academy-pro',
]);

export const isAcademyGlazierThemeId = (themeId?: string | null): boolean =>
  Boolean(themeId && ACADEMY_GLAZIER_THEME_IDS.has(themeId));

export const ACADEMY_SKETCH_THEME_ID = 'academy-sketchbook';

export const isAcademySketchThemeId = (themeId?: string | null): boolean =>
  themeId === ACADEMY_SKETCH_THEME_ID;

export const isCodingAcademyPresetId = (themeId?: string | null): boolean =>
  themeId === 'academy-stage-3d';

/** Themes that sell seats in a course: nothing is shipped, and shop wording would be wrong. */
export const isAcademyThemeId = (themeId?: string | null): boolean =>
  isAcademyGlazierThemeId(themeId) || isAcademySketchThemeId(themeId);
