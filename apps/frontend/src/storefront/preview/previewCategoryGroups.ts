// 2026-12-23: قوالب قطع الغيار (085–088) بتشاور على /shop?category=parts كاسم عام
// لكل أقسام كتالوج قطع الغيار الستة — من غير المجموعة دي الصفحة بترجع فاضية.
// Object.create(null): مفاتيح prototype زي toString/constructor ما ترجعش دوال
// (BUG من مراجعة OpenCode على 4b34b5007: `PREVIEW_CATEGORY_GROUPS['toString'].includes` يقع).
const cat = Object.create(null) as Record<string, readonly string[]>;
cat.parts = ['brakes', 'filters', 'oils', 'ignition', 'suspension', 'tires'];

export const PREVIEW_CATEGORY_GROUPS: Readonly<Record<string, readonly string[]>> = cat;

/** القيم المقبولة لفلترة القسم: المجموعة الموسّعة لو المفتاح مجموعة، وإلا القيمة نفسها. */
export const resolvePreviewCategoryGroup = (token: string): readonly string[] =>
  PREVIEW_CATEGORY_GROUPS[token] ?? [token];
