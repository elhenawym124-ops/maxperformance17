# فهرس أوامر التشغيل السريع لوكيل HyperFrames (`52` فيديو · المواسم 1–3)

> **طريقة التشغيل على الجهاز الآخر:**
> 1. انسخ **`01-AGENT-EXECUTION-PROMPT.md`** لوكيل HyperFrames.
> 2. ولّد ملفات الصوت المصري تلقائياً via ElevenLabs API:
>    `node scripts/generate_vo_elevenlabs.mjs --batch 1` (أو `--batch all` للكل).
> 3. شغّل **`prompts/00-BUILD-SHARED-ASSETS-PROMPT.md`** لبناء `AST-01..AST-07` مرة واحدة.
> 4. شغّل أوامر الفيديوهات من الجدول أدناه بالترتيب.

---

## أ) أوامر تشغيل الـ `16` دورة كاملة (`scenarios/tours/`)

| الكود | الموسم | الأمر الجاهز لوكيل HyperFrames |
|---|---|---|
| **`T0`** | 1 | `Execute scenarios/tours/T0-executive-assistant-tour.md with AST-01..07, assets/tokens.css, and vo_T0_*.mp3. Keyword: "مساعد". Render 58s (9:16) + 5:15 (16:9).` |
| **`T1`** | 1 | `Execute scenarios/tours/T1-order-to-treasury-tour.md with AST-01..07 and vo_T1_*.mp3. Keyword: "خزنة". Render 58s (9:16) + 1:45 (16:9).` |
| **`T2`** | 1 | `Execute scenarios/tours/T2-storefront-no-code-tour.md with AST-01..07 and vo_T2_*.mp3. Keyword: "متجرك". Zero AI claims in storefront studio.` |
| **`T3`** | 1 | `Execute scenarios/tours/T3-post-order-ops-tour.md with AST-01..07 and vo_T3_*.mp3. Keyword: "تشغيل". Render 58s (9:16) + 1:45 (16:9).` |
| **`T4`** | 1 | `Execute scenarios/tours/T4-growth-team-decisions-tour.md with AST-01..07 and vo_T4_*.mp3. Keyword: "نمو". Meta draft only; zero PDF/Excel export.` |
| **`T5`** | 2 | `Execute scenarios/tours/T5-procurement-warehouse-accounting-tour.md with AST-01..07 and vo_T5_*.mp3. Keyword: "محاسبة". Zero PDF/Excel export.` |
| **`T6`** | 2 | `Execute scenarios/tours/T6-returns-support-margin-tour.md with AST-01..07 and vo_T6_*.mp3. Keyword: "مرتجعات".` |
| **`T7`** | 2 | `Execute scenarios/tours/T7-cafe-restaurant-pos-tour.md with AST-01..07 and vo_T7_*.mp3. Keyword: "كافيه".` |
| **`T8`** | 2 | `Execute scenarios/tours/T8-shipping-3pl-fleet-tour.md with AST-01..07 and vo_T8_*.mp3. Keyword: "اسطول".` |
| **`T9`** | 2 | `Execute scenarios/tours/T9-dental-lab-3d-tour.md with AST-01..07 and vo_T9_*.mp3. Keyword: "اسنان".` |
| **`T10`** | 2 | `Execute scenarios/tours/T10-medical-clinics-radiology-lab-tour.md with AST-01..07 and vo_T10_*.mp3. Keyword: "عيادة". AI draft is assistive only.` |
| **`T11`** | 2 | `Execute scenarios/tours/T11-apparel-manufacturing-mes-tour.md with AST-01..07 and vo_T11_*.mp3. Keyword: "مصنع".` |
| **`T12`** | 2 | `Execute scenarios/tours/T12-education-academy-parent-tour.md with AST-01..07 and vo_T12_*.mp3. Keyword: "سنتر".` |
| **`T13`** | 3 | `Execute scenarios/tours/T13-hotel-pms-direct-booking-tour.md with AST-01..07 and vo_T13_*.mp3. Keyword: "فندق".` |
| **`T14`** | 3 | `Execute scenarios/tours/T14-wholesale-dropshipping-affiliate-tour.md with AST-01..07 and vo_T14_*.mp3. Keyword: "جملة".` |
| **`T15`** | 3 | `Execute scenarios/tours/T15-hr-ats-custody-desktop-payroll-tour.md with AST-01..07 and vo_T15_*.mp3. Keyword: "فريق". Emphasize zero keylogging.` |

---

## ب) أوامر تشغيل الـ `36` فيديو «ميزة واحدة بالتفصيل» (`scenarios/features/`)

### الموسم الأول (`001`–`014`)
- **`001`:** `Execute scenarios/features/S1_F1_001_unified-inbox.md using AST-01..07 + vo_001.mp3. Keyword: "دايركت". Render 9:16, 1:1, 16:9.`
- **`002`:** `Execute scenarios/features/S1_F1_002_smart-replies.md using AST-01..07 + vo_002.mp3. Keyword: "ردود". Render 9:16, 1:1, 16:9.`
- **`003`:** `Execute scenarios/features/S1_F1_003_bot-studio.md using AST-01..07 + vo_003.mp3. Keyword: "بوت". Render 9:16, 1:1, 16:9.`
- **`004`:** `Execute scenarios/features/S2_F1_004_leads-pipeline.md using AST-01..07 + vo_004.mp3. Keyword: "ليدز". Render 9:16, 1:1, 16:9.`
- **`005`:** `Execute scenarios/features/S1_F1_005_orders-workspace.md using AST-01..07 + vo_005.mp3. Keyword: "أوردر". Render 9:16, 1:1, 16:9.`
- **`006`:** `Execute scenarios/features/S1_F1_006_template-broadcast.md using AST-01..07 + vo_006.mp3. Keyword: "بث". Zero RGB Glitch.`
- **`007`:** `Execute scenarios/features/S1_F1_007_shipping-ops.md using AST-01..07 + vo_007.mp3. Keyword: "شحن". Render 9:16, 1:1, 16:9.`
- **`008`:** `Execute scenarios/features/S1_F1_008_customer-journey.md using AST-01..07 + vo_008.mp3. Keyword: "رحلة". GoldenPath R->L only.`
- **`009`:** `Execute scenarios/features/S1_F1_009_loyalty-points.md using AST-01..07 + vo_009.mp3. Keyword: "ولاء". Render 9:16, 1:1, 16:9.`
- **`010`:** `Execute scenarios/features/S2_F1_010_creative-studio.md using AST-01..07 + vo_010.mp3. Keyword: "تصميم". Render 9:16, 1:1, 16:9.`
- **`011`:** `Execute scenarios/features/S2_F1_011_marketing-studio.md using AST-01..07 + vo_011.mp3. Keyword: "حملة". Meta Ads only.`
- **`012`:** `Execute scenarios/features/S1_F1_012_storefront-editor.md using AST-01..07 + vo_012.mp3. Keyword: "متجر". Zero AI in storefront studio.`
- **`013`:** `Execute scenarios/features/S1_F1_013_cod-upsell-cart.md using AST-01..07 + vo_013.mp3. Keyword: "عربون". Render 9:16, 1:1, 16:9.`
- **`014`:** `Execute scenarios/features/S3_F1_014_vertical-portals.md using AST-01..07 + vo_014.mp3. Keyword: "بوابة". Render 9:16, 1:1, 16:9.`

### الموسم الثاني (`015`–`027`)
- **`015`:** `Execute scenarios/features/S1_F1_015_voice-ai-confirmation.md using AST-01..07 + vo_015.mp3. Keyword: "مكالمة".`
- **`016`:** `Execute scenarios/features/S1_F1_016_quantity-offers-presentations.md using AST-01..07 + vo_016.mp3. Keyword: "كميات".`
- **`017`:** `Execute scenarios/features/S1_F1_017_fit-finder-and-blocklist.md using AST-01..07 + vo_017.mp3. Keyword: "مقاس".`
- **`018`:** `Execute scenarios/features/S2_F1_018_aov-4-agent-swarm.md using AST-01..07 + vo_018.mp3. Keyword: "رفع_السلة".`
- **`019`:** `Execute scenarios/features/S2_F1_019_ai-video-studio.md using AST-01..07 + vo_019.mp3. Keyword: "فيديو".`
- **`020`:** `Execute scenarios/features/S2_F1_020_competitor-battlecards.md using AST-01..07 + vo_020.mp3. Keyword: "منافس".`
- **`021`:** `Execute scenarios/features/S2_F1_021_executable-mindmap.md using AST-01..07 + vo_021.mp3. Keyword: "خريطة".`
- **`022`:** `Execute scenarios/features/S1_F1_022_12-profit-calculators.md using AST-01..07 + vo_022.mp3. Keyword: "حاسبة".`
- **`023`:** `Execute scenarios/features/S1_F1_023_overlay-and-60s-funnel.md using AST-01..07 + vo_023.mp3. Keyword: "قمع".`
- **`024`:** `Execute scenarios/features/S2_F1_024_unified-social-publishing.md using AST-01..07 + vo_024.mp3. Keyword: "نشر".`
- **`025`:** `Execute scenarios/features/S2_F1_025_pixel-forms-blog-bio.md using AST-01..07 + vo_025.mp3. Keyword: "نماذج".`
- **`026`:** `Execute scenarios/features/S1_F1_026_tiktok-woo-easyorders-sync.md using AST-01..07 + vo_026.mp3. Keyword: "ربط". Zero Shopify live sync.`
- **`027`:** `Execute scenarios/features/S1_F1_027_auto-print-turbo-automation.md using AST-01..07 + vo_027.mp3. Keyword: "اتمتة".`

### الموسم الثالث (`028`–`036`)
- **`028`:** `Execute scenarios/features/S1_F1_028_auto-accounting-procurement.md using AST-01..07 + vo_028.mp3. Keyword: "قيود". Zero PDF/Excel export.`
- **`029`:** `Execute scenarios/features/S1_F1_029_omniseller-8-marketplaces.md using AST-01..07 + vo_029.mp3. Keyword: "منصات". Zero Shopify live sync.`
- **`030`:** `Execute scenarios/features/S3_F1_030_wholesale-portal-debts.md using AST-01..07 + vo_030.mp3. Keyword: "ديون".`
- **`031`:** `Execute scenarios/features/S2_F1_031_agency-proposals-portal.md using AST-01..07 + vo_031.mp3. Keyword: "وكالة".`
- **`032`:** `Execute scenarios/features/S3_F1_032_multi-company-dropshipping.md using AST-01..07 + vo_032.mp3. Keyword: "شركاتي".`
- **`033`:** `Execute scenarios/features/S3_F1_033_dental-radiology-ai-tools.md using AST-01..07 + vo_033.mp3. Keyword: "طبي". Assistive AI draft only.`
- **`034`:** `Execute scenarios/features/S3_F1_034_fabric-calc-and-services.md using AST-01..07 + vo_034.mp3. Keyword: "خامات".`
- **`035`:** `Execute scenarios/features/S3_F1_035_hr-desktop-ats-custody.md using AST-01..07 + vo_035.mp3. Keyword: "دوام". Zero keylogging.`
- **`036`:** `Execute scenarios/features/S3_F1_036_agent-desktop-copilot-mcp.md using AST-01..07 + vo_036.mp3. Keyword: "وكيل". Zero Telegram voice/delete.`
