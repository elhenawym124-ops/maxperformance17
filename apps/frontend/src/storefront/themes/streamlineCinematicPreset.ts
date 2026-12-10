// tpl-025 is a PROD preview-only preset: useStorefrontSettings' synchronous
// buildPreviewStorefrontSettingsFallback needs its data at module init, while the
// theme itself is also registered lazily in themeLoaders.ts. theme-gates forbids
// direct template-JSON imports inside themes/index.ts, so the static data lives
// behind this tiny module instead.
import streamlineCinematicData from "./tpl-025-cinematic-fragrance-perfume.json";

export default streamlineCinematicData;
