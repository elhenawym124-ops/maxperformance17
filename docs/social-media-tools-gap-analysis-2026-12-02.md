# جرد Postiz ومقارنته بمنصة MaxP — تحليل الفجوات وخطة النقل

**التاريخ:** 2026-12-02
**المصدر:** `H:\postiz` (v1.47.0) مقابل `H:\maxp-platform`
**الغرض:** تحديد الأدوات القابلة للنقل من Postiz إلى MaxP، وما هو موجود بالفعل، وما هو ناقص، وأولويات التنفيذ.
**ملاحظة قانونية:** Postiz مرخّص **AGPL-3.0**. هذا المستند تحليل فني وليس رأيًا قانونيًا. راجع قسم الترخيص قبل أي نسخ كود.

---

## 1) الملخص التنفيذي

1. **MaxP ليس فارغًا في هذا المجال.** عنده محرك نشر موحّد لست منصات (Facebook, Instagram, TikTok, YouTube, Telegram, WhatsApp) مع جدولة وretry وreconcile، وعمق كبير في Meta (OAuth + System User + Page Insights + تعليقات + رد آلي AI + ~140 راوت إعلانات)، وواتساب/تليجرام أعمق من Postiz نفسه.
2. **الفجوة الحقيقية ليست "النشر" بل "تجربة إدارة المحتوى".** Postiz يتفوق في: تقويم المحتوى، إعدادات كل منصة والتحقق قبل النشر، معاينات، تحليلات البوستات، أتمتة التعليقات→DM، مكتبة محتوى، أدوات AI للكاتب، والـPublic API.
3. **عدد المنصات:** Postiz يدعم **35 مزوّدًا مسجلًا**، MaxP يدعم **6** فقط. لكن 20+ من مزوّدي Postiz غير relevant لسوق MaxP (Mastodon, Nostr, Farcaster, Lemmy, VK, MeWe, Whop, Skool, Kick, Twitch, Tumblr, Dribbble, dev.to, Hashnode, Medium, ListMonk...). الأولوية الحقيقية: **LinkedIn + X + Threads + Pinterest**.
4. **عيب تشغيلي عاجل عندنا:** نشر TikTok غير قابل للاستخدام فعليًا — الـOAuth بيطلب `user.info.basic` فقط، بدون `video.publish`، ومفيش شاشة ربط حساب أصلًا، ومفيش cron لـ`TikTokPost.scheduledAt`.
5. **أسرع مكسب:** التحقق من إعدادات كل منصة + معاينة + drafts + توصيل زرار الـcaption/hashtags الموجود أصلًا في الـUI + تقويم. دي كلها تعتمد على بنية موجودة.
6. **الترخيص يمنع النسخ الحرفي في MaxP.** البدائل: إعادة تنفيذ سلوكي (clean-room)، أو تشغيل Postiz كخدمة منفصلة والاتصال بها عبر API، أو ترخيص Postiz Enterprise White-Label.

---

## 2) المنهجية

- مسح كود Postiz: الوحدات، الـ35 مزوّد، 26 أداة AI، محرك الأتمتة، التحليلات، خط النشر، الأدوات المساعدة.
- مسح كود MaxP: راوتس/خدمات/صفحات السوشيال، Prisma، الـcron، خدمات الـAI، التحليلات، الأتمتة.
- كل ادعاء في المستند مبني على ملف ومسار. الأرقام تقديرية لما هو غير قابل للقياس آليًا.

---

## 3) جرد Postiz — إيه اللي موجود فيه

### 3.1 وحدات المنتج

| الوحدة | الوظيفة | الملفات المرجعية |
|---|---|---|
| Launches / Calendar | تقويم أسبوع/شهر، سحب وإفلات، مؤجل، تكرار (`intervalInDays`)، threads، تعليقات، tags، معاينة لكل منصة | `apps/frontend/src/components/{launches,new-launch}/*` |
| Agents | شات AI (Mastra + CopilotKit) بيعمل جدولة/تحليلات/رفع/توليد | `components/agents/*`, `chat/*` |
| Analytics | تحليلات قناة + بوست، مقارنة بالفترة السابقة، breakdowns، top posts | `components/platform-analytics/*` |
| Automations | تعليق → رد عام + DM خاص، كلمات مفتاحية، opt-out، حدود | `database/prisma/automations/*`, `orchestrator/*automation*` |
| Media | مكتبة وسائط + توليد صور/فيديو + حالة معالجة | `components/media/*`, `media.service.ts` |
| Plugs | إعادة نشر تلقائية عند وصول تفاعل معيّن (X/LinkedIn/Bluesky/Threads) | `components/plugs/*` |
| AutoPost (RSS) | سحب RSS كل ساعة → إعادة صياغة LLM → صورة → جدولة | `autopost.service.ts` |
| Sets / Signatures | قوالب بوست جاهزة + توقيع يُضاف تلقائيًا | `Sets`, `Signatures` |
| Webhooks | POST لكل بوست بعد النشر، مفلتر بالقناة | `webhooks.controller.ts` |
| Public API + SDK | 30+ endpoint + `@postiz/node` | `public-api/routes/v1/*`, `apps/sdk` |
| Clipping | يوتيوب → تفريغ → قصات 20–90ث → رندر عمودي + كابشن | `clipping.service.ts`, `orchestrator/*clipping*` |
| Videos | Image-slides (سكربت → صوت → شرائح) + Seedance | `videos/{images-slides,seedance}` |
| Copilot / MCP | Agent chat + MCP server + widgets | `copilot.controller.ts`, `chat/*` |
| 3rd parties | HeyGen, Reel.Farm, HubSpot | `3rdparties/*` |
| Billing / Admin / Announcements | Stripe/RevenueCat، أخطاء، إشعارات | `billing/*`, `admin/*` |
| Approvals / Agency | **غير موجود** كوحدة (بس فيه موديلات خاملة) | — |

### 3.2 تغطية المنصات (35 مسجل)

| العائلة | المنصات |
|---|---|
| Meta | Facebook Page, Instagram, Instagram Standalone |
| X | X (نص/thread/article) |
| LinkedIn | Personal, Page |
| TikTok | TikTok, TikTok Business |
| Google | YouTube, Google Business Profile |
| Micro/short | Threads, Bluesky, Mastodon, Lemmy, Nostr, Farcaster |
| Chat/community | Telegram, Discord, Slack, Kick, Twitch, MeWe, Whop, Skool, Moltbook |
| محتوى/مدوّنات | Dev.to, Hashnode, Medium, WordPress, ListMonk |
| أخرى | Pinterest, Reddit, Tumblr, VK, Dribbble |

**ملاحظات مهمة:**
- Stories مدعومة في Facebook وInstagram. Reels مدعومة في IG.
- Polls: النموذج موجود لكن **مفيش مزوّد منفّذ**.
- الأتمتة (رد/DM) منفّذة في **Facebook + Instagram + IG Standalone فقط**.
- Skool فقط هو cookie/extension-based. الباقي API.

### 3.3 أدوات AI Agent (26 أداة)

| المجموعة | الأدوات |
|---|---|
| القنوات | list, connect, schema/trigger, group list |
| النشر | schedulePost, postsList, postSettings, postAttachments, deletePost |
| التحليلات | integrationAnalytics, postAnalytics |
| الوسائط | generateImage, uploadFromUrl, mediaList, mediaStatus, upload widgets |
| فيديو | generateVideoOptions, generateVideo, videoStatus, videoFunction |
| Clipping | clipping, clippingStatus, clippingWidgetTicket |

- Runtime: Mastra + MCP + CopilotKit، موديل OpenAI ثابت، memory لكل org.
- الأدوات بتتنشر عبر `/mcp` وOAuth MCP فبتشتغل من ChatGPT/Claude/Cursor.

### 3.4 أتمتة التعليقات (أهم أداة عند Postiz)

- Trigger: **تعليقات فقط** (لا رسائل)، match: `any | contains | word | exact` + كلمات مستبعدة.
- Actions: **رد عام** + **DM خاص**، حتى 20 صيغة عشوائية.
- Opt-out: كلمة `STOP` → إيقاف المرسل نهائيًا.
- الحمايات: 1 تشغيل/شخص/أتمتة/24س، 5/شخص/30يوم، quota شهري حسب الخطة.
- الجدولة: Temporal workflow لكل قناة، طابور، 5 ثواني بين الرسائل.
- webhook Meta موقّع `X-Hub-Signature-256` + إعادة قراءة التعليق قبل الرد (anti-replay).
- Env: `AUTOMATIONS_VERIFY_TOKEN` إلزامي + مراجعة صلاحيات Meta.

### 3.5 خط النشر

- Temporal workflows: جدولة → نشر → polling للحالة → finalize → تعليق أول.
- Retries: 3 محاولات، تصنيف أخطاء (`RefreshToken`, `Disconnect`, `BadBody`, `PublishedWithError`).
- Token refresh: lazy + cron للـproviders اللي بتدعم `refreshCron`.
- تحويل وسائط: TikTok → JPEG، فيديو → H.264/AAC MP4، حدود دقة.
- Plugs: نشر متسلسل لقنوات تانية بعد تأخير.

### 3.6 أدوات مساعدة قابلة لإعادة التنفيذ بسهولة

| الأداة | الفائدة | ملف Postiz |
|---|---|---|
| `countLength` / `weightedLength` | عدّ حروف X بالوزن الصحيح (روابط/إيموجي) | `helpers/utils/count.length.ts` |
| `sanitizePostContent` | تنظيف HTML بقائمة سماح | `helpers/utils/sanitize.post.content.ts` |
| `stripLinks` | شيل اللينكات قبل النشر على منصات بتمنعها | `helpers/utils/strip.links.ts` |
| `valid.url.path` / `valid.images` | التحقق من امتداد/دومين الميديا | `helpers/utils/valid.*` |
| UTM | إضافة/حفظ UTM + إحصائيات | `track/*` |
| Short links | Dub / Kutt / short.io / LinkDrip | `short-linking/*` |

---

## 4) جرد MaxP — إيه اللي موجود فعلاً

### 4.1 محرك النشر الموحّد

| المكوّن | الحالة | الملف |
|---|---|---|
| `SocialPost` → `SocialPostTarget` | ✅ | `prisma/schema/social_publishing.prisma` |
| fan-out لقنوات متعددة | ✅ (حتى 30 وجهة، 10 ميديا) | `services/social/socialPublishService.js` |
| جدولة كل دقيقة | ✅ | `cron/socialPublishCron.js` |
| retry/reconcile/atomic claim | ✅ (3 محاولات، 10 دقائق stuck) | نفس الملف |
| منع تكرار الأخطاء الدائمة | ✅ (#283/#190/#10) | نفس الملف |
| Adapters | FB, IG, TikTok, YouTube, Telegram, WhatsApp | `services/social/adapters/*` |
| شاشة النشر | ✅ لكن بسيطة (بدون تقويم/مسودات/تعديل) | `pages/publishing/*` |

### 4.2 المنصات — الحالة الحقيقية

| المنصة | الاتصال | النشر | الجدولة | تحليلات | فجوات |
|---|---|---|---|---|---|
| Facebook | ✅ OAuth + System User | ✅ نص/صور/فيديو/Story/رابط | ✅ native + cron | ✅ Page + Post insights | Reels ❌ |
| Instagram | ✅ عبر FB Page | ✅ صورة/فيديو/Reels/Carousel | ✅ cron موحّد | ⚠️ per-media فقط | Story ❌، لا جدولة من الاستوديو |
| TikTok | ⚠️ `user.info.basic` فقط | ⚠️ كود موجود لكن بلا صلاحية نشر | ⚠️ لا cron | ❌ | **الربط + scope + scheduler + تحليلات** |
| YouTube | ✅ | ✅ resumable upload | ✅ cron + quota | ⚠️ حالة/quota فقط | Thumbnail ❌، Analytics ❌، تعليقات ❌ |
| Telegram | ✅ bot + userbot | ✅ نص/ميديا | ✅ scheduler | ❌ | تحليلات |
| WhatsApp | ✅ Baileys + Cloud | ✅ نص/ميديا/Status | ⚠️ broadcast فقط | ⚠️ إحصالات رسائل | جدولة بوست مفرد |
| X / LinkedIn / Threads / Pinterest / Reddit / Bluesky | ❌ | ❌ | ❌ | ❌ | كله |

### 4.3 الأتمتة والـInbox

| القدرة | الحالة |
|---|---|
| Unified inbox (FB/IG/WA/TG) | ✅ |
| تعليقات FB: رد يدوي + رد AI/ثابت + فلترة سلبية | ✅ |
| تعليقات IG: عرض/رد/إخفاء/حذف | ✅ (بدون رد آلي) |
| رد آلي keyword-based (WA/FB) | ✅ |
| Drip sequences واتساب | ✅ |
| Broadcast WA/FB | ✅ |
| Telegram auto-reply/bulk/campaigns | ✅ |
| **تعليق → DM آلي بكلمة مفتاحية (Postiz-style)** | ❌ |
| **Opt-out مركزي (STOP) لكل القنوات** | ❌ |

### 4.4 المحتوى والـAI

| القدرة | الحالة |
|---|---|
| AI service (FastAPI + Agent Framework) | ✅ ~165 أداة، 41 skill، RAG، approvals |
| توليد صور سوشيال | ✅ OpenRouter، 6 نسب، Creative Studio |
| توليد فيديو | ⚠️ Veo/Higgsfield — يعمل بمفاتيح، وإلا fallback وهمي |
| TTS/STT | ✅ (للشات مش للتعليق الصوتي على المحتوى) |
| Avatar / talking head | ❌ |
| Caption + hashtags endpoint | ⚠️ موجود في الباك اند، **مفيش UI بيستخدمه** |
| Brand voice | ⚠️ متخزن، **مش مربوط بالمولّدات** |
| محرر صور | ✅ Creative Studio |
| Carousel builder (إعلانات) | ✅ |
| Content calendar | ❌ |
| Content library موحّدة | ⚠️ سجل صور/فيديو منفصل |
| Approvals | ❌ |
| Short links | ❌ |
| RSS autopost | ❌ |
| Agent ينشر سوشيال عضوي | ❌ (بس ينشر إعلانات Meta ✅) |

### 4.5 التحليلات

| القدرة | الحالة |
|---|---|
| تحليلات المتجر/الأوردرات/التحويل | ✅ قوية جدًا |
| Attribution + UTM + CAPI | ✅ |
| FB Page/Post insights | ✅ |
| IG media insights | ⚠️ |
| YouTube Analytics | ❌ |
| TikTok analytics | ❌ |
| Cross-platform dashboard | ❌ |
| تحليلات `SocialPost` نفسها | ❌ (counters فقط) |

---

## 5) مصفوفة المقارنة الكاملة

الرمز: ✅ موجود وكامل · ⚠️ جزئي/يحتاج توصيل · ❌ غير موجود

### 5.1 النشر والتوزيع

| القدرة | Postiz | MaxP | الفجوة | الأولوية |
|---|---|---|---|---|
| نشر نص/صور/فيديو | ✅ | ✅ | — | — |
| نشر Story | ✅ FB/IG | ⚠️ FB فقط | IG Story | P0 |
| Reels | ✅ FB/IG | ⚠️ IG فقط | FB Reels | P1 |
| Carousel | ✅ | ✅ IG + FB | — | — |
| Threads (سلسلة بوستات) | ✅ | ❌ | كاملة | P1 |
| أول تعليق (first comment) | ✅ | ❌ | كاملة | P1 |
| تكرار البوست (repeat) | ✅ | ❌ | كاملة | P2 |
| تأخير/جدولة زمنية | ✅ | ✅ | — | — |
| جدولة لكل منصة بوقت مستقل | ✅ | ❌ | كاملة | P2 |
| مسودات (Draft) | ✅ | ⚠️ enum بدون API | كاملة | P0 |
| تعديل/تكرار بوست | ✅ | ❌ | كاملة | P0 |
| جدولة من التقويم | ✅ | ❌ | كاملة | P1 |
| إعدادات مختلفة لكل وجهة | ✅ | ❌ | كاملة | P0 |
| معاينة قبل النشر | ✅ | ❌ | كاملة | P0 |
| التحقق من حدود كل منصة | ✅ | ⚠️ حدود يدوية قليلة | كاملة | P0 |
| 35 منصة | ✅ | 6 | Linkedin/X/Threads/Pinterest | P2 |

### 5.2 المحتوى والوسائط

| القدرة | Postiz | MaxP | الفجوة | الأولوية |
|---|---|---|---|---|
| مكتبة وسائط موحّدة | ✅ | ⚠️ | كاملة | P1 |
| Sets (قوالب بوست) | ✅ | ⚠️ TextGallery موجودة داخل إنبوكس فيسبوك فقط | ترقية لصفحة عامة | P1 |
| Signatures | ✅ | ❌ | كاملة | P2 |
| توليد صور AI | ✅ | ✅ | — | — |
| توليد فيديو AI | ✅ | ⚠️ | توصيل/استقرار | P3 |
| Image slides video | ✅ | ❌ | كاملة | P3 |
| Clipping فيديو | ✅ | ❌ | كاملة | P3 |
| Avatar/HeyGen | ✅ | ❌ | كاملة | P3 |
| Caption/hashtags AI | ✅ | ⚠️ endpoint يتيم | توصيل UI | P0 |
| Brand voice مربوط | ✅ | ⚠️ | توصيل | P1 |
| محرر صور | ⚠️ | ✅ | MaxP أقوى | — |
| Carousel builder عضوي | ✅ | ⚠️ إعلانات فقط | كاملة | P2 |
| RSS autopost | ✅ | ❌ | كاملة | P3 |

### 5.3 التحليلات

| القدرة | Postiz | MaxP | الفجوة | الأولوية |
|---|---|---|---|---|
| تحليلات قناة (reach/engagement/followers) | ✅ 24 مزوّد | ⚠️ FB/IG فقط | YouTube/TikTok + توحيد | P1 |
| تحليلات بوست | ✅ | ⚠️ FB/IG فقط | TikTok/YouTube + تخزين | P1 |
| مقارنة بالفترة السابقة | ✅ | ❌ | كاملة | P2 |
| Breakdowns (نوع المحتوى...) | ✅ | ❌ | كاملة | P2 |
| Top posts | ✅ | ⚠️ FB | كاملة | P2 |
| لوحة موحّدة cross-platform | ✅ | ❌ | كاملة | P2 |
| Attribution وإيراد | ⚠️ UTM فقط | ✅ | MaxP أقوى | — |
| تحليلات المنافسين | ❌ | ✅ يدوي | MaxP موجود (بيانات يدوية) | — |

### 5.4 الأتمتة

| القدرة | Postiz | MaxP | الفجوة | الأولوية |
|---|---|---|---|---|
| تعليق → رد عام | ✅ FB/IG | ⚠️ FB فقط | IG + keywords | P1 |
| تعليق → DM خاص | ⚠️ | ⚠️ نفس نص الرد بيتبعت Messenger، بدون keywords/opt-out/حدود وFB فقط | استكمال | P1 |
| كلمات مفتاحية + استبعاد | ✅ | ⚠️ للبوت مش للتعليقات | كاملة | P1 |
| Opt-out (STOP) | ✅ | ❌ | كاملة | P1 |
| حدود وتكرار آمن | ✅ | ❌ | كاملة | P1 |
| سجل runs وإحصاءات | ✅ | ❌ | كاملة | P2 |
| Webhooks خارجية بعد النشر | ✅ | ❌ | كاملة | P2 |
| Plugs (تفاعل تلقائي) | ✅ | ❌ | **مش مستحسن** (سبام/بان) | — |
| أتمتة واتساب/تليجرام | ❌ | ✅ | MaxP أقوى | — |
| Broadcast | ❌ | ✅ | MaxP أقوى | — |

### 5.5 الوصول والبنية

| القدرة | Postiz | MaxP | الفجوة | الأولوية |
|---|---|---|---|---|
| Public API للنشر | ✅ 30+ endpoint | ⚠️ external API جزئي | كاملة | P2 |
| SDK | ✅ | ❌ | كاملة | P3 |
| MCP / Agent tools | ✅ 26 | ⚠️ أدوات AI كثيرة بس مش للنشر العضوي | توصيل | P1 |
| Approvals/OAuth apps | ⚠️ OAuth apps فقط | ❌ | P2 | P2 |
| Webhooks | ✅ | ❌ | كاملة | P2 |
| Temporal durable workflows | ✅ | ❌ (node-cron) | مش ضروري الآن | — |
| Cookie/browser posting | ✅ (Skool فقط) | ❌ | مش مستحسن | — |

---

## 6) الفجوات مرتبة بالأولوية

### P0 — عاجل وسريع الأثر (أسبوع تقريبًا)

1. **توصيل نشر TikTok فعليًا**
   - إضافة `video.publish` + `video.upload` للـscope، شاشة ربط، تخزين توكن مشفّر، cron لـ`TikTokPost.scheduledAt`، polling للحالة.
   - الملفات: `routes/tiktokAuthRoutes.js`, `services/tiktok/*`, `cron/socialPublishCron.js`.
   - التقدير: 3–5 أيام + مدة مراجعة TikTok (خارجية).

2. **تطبيق التحقق من إعدادات كل منصة قبل النشر**
   - وحدة `socialValidation` واحدة: طول النص، عدد/نوع الوسائط، النسب، متطلبات كل منصة (IG لازم ميديا، YouTube لازم فيديو، Telegram caption limit...).
   - تمنع أخطاء النشر المتكررة قبل ما تروح للـAPI.
   - التقدير: 4–6 أيام.

3. **إعدادات ومعاينة لكل وجهة**
   - `SocialPostTarget` يضيف `body` و`settings` (JSON) و`mediaUrls` اختيارية.
   - Composer: تبويب لكل منصة + معاينة + عدّاد حروف (باستخدام `twitter-text` الموجود أصلًا).
   - التقدير: 5–8 أيام.

4. **مسودات + تعديل + تكرار**
   - استخدام `DRAFT` الموجود، endpoints جديدة، تعديل البوست وجدولته.
   - التقدير: 2–3 أيام.

5. **توصيل توليد الـcaption/hashtags بالـUI**
   - الـendpoint موجود (`/api/v1/ai-image/caption`) — محتاج زرار في الـcomposer + تمرير brand voice.
   - التقدير: 1–2 يوم.

### P1 — قيمة عالية للعميل (2–4 أسابيع)

6. **تقويم محتوى أسبوعي/شهري**
   - عرض `SocialPost.scheduledAt` مع drag-and-drop لتغيير الموعد.
   - مكتبات جاهزة عندنا: `dnd-kit`, `date-fns`, `recharts`.
   - التقدير: 6–10 أيام.

7. **تحليلات بوستات وقنوات موحّدة**
   - جدول `SocialPostMetric` + `SocialAccountMetric` (snapshot يومي).
   - توصيل YouTube Analytics API + TikTok Display/Research + IG insights.
   - لوحة موحّدة + top posts + مقارنة فترة.
   - التقدير: 8–12 يوم.

8. **أتمتة التعليق → DM (FB + IG)**
   - Trigger keywords، رد عام + DM، opt-out، dedupe، حدود/شخص/يوم، سجل runs.
   - إعادة استخدام `Conversation` و`WhatsAppMessage`/Messenger send الموجودين.
   - التقدير: 8–12 يوم + مراجعة صلاحيات Meta.

9. **مكتبة محتوى موحّدة**
   - ربط `MediaFile` بالبوستات، إعادة استخدام، بحث/وسوم، أصول مولّدة من AI.
   - التقدير: 5–7 أيام.

10. **Short links + UTM للسوشيال**
    - دومين قصير خاص + redirect + click store + إدراج تلقائي في البوست.
    - عندنا UTM/attribution بالفعل — ناقص الـshortener.
    - التقدير: 4–6 أيام.

11. **Approvals للوكالات**
    - Draft → Review → Approve → Schedule، مع تعليقات وإصدارات.
    - التقدير: 4–6 أيام.

### P2 — توسّع (4–8 أسابيع)

12. **LinkedIn (Personal + Page)** — OAuth + نشر + تحليلات. 5–7 أيام + مراجعة.
13. **X** — نص/thread/صور + تحليلات (تكلفة API عالية). 5–7 أيام.
14. **Threads** — نص/صور/فيديو/كاروسيل. 4–6 أيام + مراجعة Meta.
15. **Pinterest** — صورة/فيديو + board. 3–5 أيام.
16. **Webhooks + Public API للنشر** — 5–7 أيام.
17. **RSS AutoPost** — 4–6 أيام.
18. **Sets + Signatures + تكرار البوست** — 4–6 أيام.
19. **Agent tools للنشر العضوي** — توصيل `socialPublishService` كأدوات في ai-service (schedule/list/analytics). 5–7 أيام.

### P3 — اختياري / تكلفة عالية

20. **Clipping** — 15–25 يوم + تكلفة GPU/Deepgram + مراجعة جودة.
21. **Image-slides video** — 8–12 يوم + TTS/RunPod.
22. **Avatar/HeyGen** — 5–7 أيام + اشتراك.
23. **Browser extension للنشر بالكوكيز** — 10–15 يوم + مخاطر حظر.

---

## 7) اللي مش مستحق النقل من Postiz

| العنصر | السبب |
|---|---|
| 20+ منصة هامشية | مش سوق MaxP (Mastodon/Nostr/Farcaster/Lemmy/VK/MeWe/Whop/Skool/Kick/Twitch/Tumblr/Dribbble/dev.to/Hashnode/Medium/ListMonk) |
| Plugs (تفاعل تلقائي) | سبام واضح ومخاطر حظر |
| Temporal | بنية تقيلة؛ `node-cron` + BullMQ كافيين حاليًا |
| Mastra/CopilotKit | MaxP عنده Agent Framework + ai-service أعمق |
| Billing/Admin/Announcements | MaxP عنده بدائل |
| Cookie-based posting | مخاطر عالية ومخالفة لسياسات المنصات |
| 26 أداة AI كوبي | نعيد تنفيذ 6–8 أدوات فقط нужных |

---

## 8) التغييرات المقترحة على البيانات والـAPI

### 8.1 Schema

```prisma
// social_publishing.prisma
model SocialPost {
  // ... الموجود
  timezone      String?
  firstComment  String?   @db.Text
  repeatIntervalDays Int?
  parentPostId  String?   // threads
  approvalStatus String  @default("NONE") // NONE|PENDING|APPROVED|REJECTED
}

model SocialPostTarget {
  // ... الموجود
  body        String?  @db.Text   // override للنص
  settings    Json     @default("{}")
  mediaUrls   Json     @default("[]")
}

model SocialPostMetric {
  id         String   @id @default(cuid())
  postId     String
  targetId   String
  platform   SocialPlatform
  capturedAt DateTime
  impressions Int @default(0)
  reach       Int @default(0)
  likes       Int @default(0)
  comments    Int @default(0)
  shares      Int @default(0)
  clicks      Int @default(0)
  saves       Int @default(0)
  videoViews  Int @default(0)
  raw         Json?
  @@index([targetId, capturedAt])
}

model SocialAccountMetric { /* snapshot يومي لكل قناة */ }
model ShortLink { /* code, targetUrl, companyId, postId, clicks */ }
model SocialApproval { /* postId, requestedBy, approvedBy, status, notes */ }
```

### 8.2 API جديدة

```
POST   /api/social-posts                    (draft/schedule)
PATCH  /api/social-posts/:id                (edit/reschedule)
POST   /api/social-posts/:id/duplicate
POST   /api/social-posts/:id/approve|reject
GET    /api/social-posts/calendar?from&to
GET    /api/social-posts/:id/analytics
GET    /api/social-analytics/overview?from&to
POST   /api/social-automations             (keyword → reply/DM)
GET    /api/social-automations/:id/runs
POST   /api/media-assets                   (library)
POST   /api/short-links
GET    /s/:code                            (redirect + click)
```

---

## 9) الترخيص — الخيارات

Postiz تحت **AGPL-3.0**. القاعدة العملية: لو عدّلت Postiz وقدّمت نسخة معدّلة للعملاء عبر الشبكة، لازم تنشر سورس النسخة المعدّلة تحت AGPL. مجرد تشغيل نسخة غير معدّلة داخليًا لا يفرض شيئًا على MaxP.

| الخيار | الوصف | التكلفة | المخاطر | الأنسب لـ |
|---|---|---|---|---|
| **A. Clean-room reimplementation** | نكتب مواصفات سلوكية من Postiz، وننفذ من الصفر بكود MaxP | وقت التطوير | منخفضة قانونيًا لو الفصل حقيقي | كل الميزات الأساسية |
| **B. Postiz كخدمة منفصلة** | نشغّل Postiz self-hosted ونكلمه بالـPublic API؛ MaxP يفضل منفصل | $0 ترخيص + سيرفر/تشغيل | متوسطة: تشغيل Temporal/Redis/Postgres + موافقات تطبيقات + API محدود (لا automations/plugs) | تجربة سريعة للسوق |
| **C. Postiz Enterprise White-Label** | Headless API + بدون براندنج + موافقات المنصات جاهزة | من $200/شهر (Starter 200 قناة) — الصفحة بتقول "not accepting new applications" حاليًا | التبعية لمزوّد + تكلفة | لو أردنا إطلاق سريع بمنصات كتير |
| **D. نسخ كود داخل MaxP** | أسرع تنفيذ | $0 | **عالية**: AGPL يلزم بفتح سورس MaxP | ❌ غير موصى به |

**التوصية:** A للميزات اللي هنبنيها (validation/calendar/analytics/automations)، مع إمكانية C كتجربة سريعة لو العميل محتاج 20 منصة فورًا.

---

## 10) خطة التنفيذ المقترحة

| الموجة | المدة | المحتوى | الناتج |
|---|---|---|---|
| **0 — تثبيت الأساس** | 1–2 أسبوع | TikTok publish + validation + drafts/edit + caption UI + IG Story | النشر ما يفشلش، والـcomposer يبقى صالح للاستخدام |
| **1 — إدارة محتوى حقيقية** | 2–4 أسابيع | Calendar + per-target settings/preview + analytics موحّدة + content library + short links + approvals | MaxP ينافس Postiz في التجربة الأساسية |
| **2 — منصات وأتمتة** | 4–8 أسابيع | LinkedIn + X + Threads + Pinterest + comment→DM + webhooks/API + RSS + agent tools | تغطية منصات وأتمتة صيد ليدز |
| **3 — استوديو متقدم** | اختياري | Clipping + AI slides + avatars | تمييز إضافي |

**مؤشرات نجاح مقترحة:**
- نسبة البوستات اللي بتفشل بسبب إعدادات → أقل من 2%.
- زمن إنشاء بوست متعدد المنصات → أقل من 3 دقائق.
- نسبة العملاء اللي بيستخدموا الجدولة → +30%.
- عدد الليدز من أتمتة التعليقات → قابل للقياس.

---

## 11) المخاطر

| الخطر | الأثر | التخفيف |
|---|---|---|
| مراجعات المنصات (Meta/TikTok/YouTube/LinkedIn) | تأخير أسابيع | نبدأ بالمراجعات من الموجة 0 بالتوازي |
| تغيير APIs المنصات | كسر النشر | طبقة adapter + validation مركزية |
| تكلفة X API | ميزة غير مجدية | نأجلها أو نقدمها كإضافة مدفوعة |
| اعتماد على AI في المحتوى | جودة/ثقة | مراجعة بشرية + brand voice + قوالب |
| AGPL | مخاطر قانونية | clean-room أو خدمة منفصلة |
| أتمتة DM مفرطة | حظر الحسابات | حدود/شخص/يوم + opt-out + توقف تلقائي |

---

## 12) التوصية النهائية

1. **من الموجة 0 فورًا:** TikTok publish، التحقق من الإعدادات، المسودات/التعديل، وتوصيل الـcaption/hashtags. دي أقل جهد وأعلى أثر.
2. **بعدها التقويم + إعدادات كل وجهة + معاينة** — دي اللي هتخلي المنتج "يبدو" مثل Postiz.
3. **الأتمتة (تعليق → DM)** هي الميزة اللي ليها أعلى ROI تجاري لـMaxP لأنها بتضيف ليدز مباشرة، وتتكامل مع الـInbox والـWhatsApp الموجودين.
4. **لا ننسخ كود Postiz.** نستخدمه كمرجع سلوكي ونعيد التنفيذ، أو نشغّله كخدمة منفصلة لو احتجنا breadth سريع.
5. **المنصات الجديدة تبقى بالطلب:** LinkedIn أولًا (B2B)، بعدها X/Threads، وبعدها Pinterest.

---

## 13) قائمة الاستخلاص — إيه اللي هناخده من Postiz بالظبط

> **قاعدة:** كل بند هنا "إعادة تنفيذ سلوكي" بكود MaxP، مش نسخ ملفات — بسبب AGPL.
> **التقدير:** أيام عمل لمطور واحد متمكن من الكود، وشاملة backend + frontend + اختبار.

### الموجة 0 — الأساس (P0)

| # | اللي هناخده | مصدره في Postiz | مكانه في MaxP | طريقة النقل | التقدير |
|---|---|---|---|---|---|
| 1 | قواعد التحقق لكل منصة (طول/ميديا/نسب/متطلبات) | `integrations/social/*.provider.ts` (`maxLength`, `checkValidity`) | `services/social/validation.js` | إعادة تنفيذ | 4–6 أيام |
| 2 | إعدادات النشر الخاصة بكل منصة (JSON schema) | `dtos/posts/providers-settings/*.dto.ts` | `services/social/platformSettings.js` + `SocialPostTarget.settings` | إعادة تنفيذ | 5–8 أيام |
| 3 | معاينة البوست شكل كل منصة | `components/new-launch/providers/*` | `pages/publishing/PreviewTabs` | إعادة تنفيذ | 3–4 أيام |
| 4 | عدّ الحروف بوزن X (روابط/إيموجي) | `helpers/utils/count.length.ts` | `utils/socialText.js` | إعادة تنفيذ بـ`twitter-text` (موجود عندنا) | 1 يوم |
| 5 | تنظيف HTML بقائمة سماح | `helpers/utils/sanitize.post.content.ts` | `utils/socialSanitize.js` | إعادة تنفيذ بـ`isomorphic-dompurify` (موجود) | 1 يوم |
| 6 | شيل اللينكات للمنصات اللي بتمنعها | `helpers/utils/strip.links.ts` | `validation.js` | إعادة تنفيذ | 0.5 يوم |
| 7 | المسودات + التعديل + التكرار + threads + أول تعليق | `database/prisma/posts/posts.service.ts`, `components/launches/*` | `socialPublishService.js` + `SocialPost` | إعادة تنفيذ | 3–4 أيام |
| 8 | نشر TikTok فعلي (scope + ربط + scheduler + polling) | `integrations/social/tiktok.provider.ts` | `tiktok/*` + `socialPublishCron.js` | إعادة تنفيذ | 3–5 أيام |
| 9 | IG Story + FB Reels | `instagram.provider.ts`, `facebook.provider.ts` | `adapters/{instagram,facebook}.js` | إعادة تنفيذ | 3–4 أيام |
| 10 | توصيل caption/hashtags بالـcomposer | `chat/tools/generate.image.tool.ts` + OpenAI service | endpoint موجود + UI | توصيل | 1–2 يوم |

**إجمالي الموجة 0:** ~24–35 يوم عمل (5–7 أسابيع لمطور واحد، أو 2–3 أسابيع لمطورين).

### الموجة 1 — إدارة محتوى حقيقية (P1)

| # | اللي هناخده | مصدره في Postiz | مكانه في MaxP | طريقة النقل | التقدير |
|---|---|---|---|---|---|
| 11 | تقويم أسبوع/شهر + drag & drop | `components/launches/calendar*` | `pages/publishing/CalendarView` | إعادة تنفيذ بـ`dnd-kit`/`date-fns` الموجودين | 6–10 أيام |
| 12 | تحليلات القناة (reach/engagement/followers + فترة سابقة) | `integration.service.ts`, `components/platform-analytics/*` | `services/socialAnalyticsService.js` + `SocialAccountMetric` | إعادة تنفيذ | 8–12 يوم |
| 13 | تحليلات البوست + top posts + breakdowns | `posts.service.ts` (`checkPostAnalytics`) | `SocialPostMetric` + شاشة | إعادة تنفيذ | 4–6 أيام |
| 14 | أتمتة تعليق → رد عام + DM + keywords + opt-out + حدود + سجل | `database/prisma/automations/*`, `integrations/automation.decorator.ts` | `services/socialAutomationService.js` + راوتس | إعادة تنفيذ | 8–12 يوم |
| 15 | مكتبة وسائط موحّدة (بحث/وسوم/إعادة استخدام) | `database/prisma/media/media.service.ts` | `MediaFile` + `mediaLibraryService.js` | إعادة تنفيذ | 5–7 أيام |
| 16 | Short links + UTM للسوشيال | `short-linking/*` | `shortLinksService.js` + `/s/:code` | إعادة تنفيذ (أو تكامل Dub/Kutt) | 4–6 أيام |
| 17 | Sets (قوالب بوست جاهزة) | `sets.controller.ts`, موديل `Sets` | `socialSets` | إعادة تنفيذ | 2–3 أيام |
| 18 | Signatures (توقيع تلقائي) | `signature.controller.ts`, موديل `Signatures` | `socialSignatures` | إعادة تنفيذ | 2 أيام |
| 19 | أدوات Agent للنشر العضوي (schedule/list/analytics) | `chat/tools/{integration.schedule.post,posts.list,integration.analytics}.ts` | `ai-service/src/tools/definitions/social_publishing.py` | إعادة تنفيذ | 5–7 أيام |
| 20 | Webhooks بعد النشر | `webhooks.controller.ts` + `post.activity.ts#sendWebhooks` | `socialWebhooks.js` | إعادة تنفيذ | 3–4 أيام |

**إجمالي الموجة 1:** ~47–69 يوم عمل.

### الموجة 2 — منصات (P2)

| # | اللي هناخده | مصدره في Postiz | مكانه في MaxP | طريقة النقل | التقدير |
|---|---|---|---|---|---|
| 21 | LinkedIn (Personal + Page) | `linkedin.provider.ts`, `linkedin.page.provider.ts` | `adapters/linkedinAdapter.js` + OAuth | إعادة تنفيذ | 5–7 أيام |
| 22 | X (نص/thread/صور) | `x.provider.ts` | `adapters/xAdapter.js` + OAuth1 | إعادة تنفيذ | 5–7 أيام |
| 23 | Threads | `threads.provider.ts` | `adapters/threadsAdapter.js` | إعادة تنفيذ | 4–6 أيام |
| 24 | Pinterest | `pinterest.provider.ts` | `adapters/pinterestAdapter.js` | إعادة تنفيذ | 3–5 أيام |
| 25 | تكرار البوست + أفضل أوقات النشر | `posts.service.ts`, `Integrations.postingTimes` | `SocialPost.repeatIntervalDays` + slots | إعادة تنفيذ | 2–3 أيام |
| 26 | RSS AutoPost (سحب → إعادة صياغة → جدولة) | `database/prisma/autopost/autopost.service.ts` | `services/autopost/*` | إعادة تنفيذ | 4–6 أيام |
| 27 | Public API للنشر + الإحصاءات | `public-api/routes/v1/*` | توسيع `externalApiV1Routes.js` | إعادة تنفيذ | 5–7 أيام |

**إجمالي الموجة 2:** ~28–41 يوم عمل + مدد مراجعة المنصات.

### الموجة 3 — استوديو متقدم (P3، اختياري)

| # | اللي هناخده | مصدره في Postiz | مكانه في MaxP | طريقة النقل | التقدير |
|---|---|---|---|---|---|
| 28 | Clipping فيديو طويل → قصات | `clipping.service.ts`, `orchestrator/*clipping*` | worker جديد + RunPod/Deepgram | إعادة تنفيذ | 15–25 يوم |
| 29 | Image-slides → فيديو بصوت | `videos/images-slides/*` | استوديو الفيديو | إعادة تنفيذ | 8–12 يوم |
| 30 | Avatar/HeyGen | `3rdparties/heygen/*` | تكامل HeyGen | تكامل API | 5–7 أيام |
| 31 | Seedance text→video | `videos/seedance/*` | استوديو الفيديو | تكامل API | 5–7 أيام |

### اللي **مش** هناخده

| العنصر | السبب |
|---|---|
| 20+ منصة هامشية (Mastodon, Nostr, Farcaster, Lemmy, VK, MeWe, Whop, Skool, Kick, Twitch, Tumblr, Dribbble, dev.to, Hashnode, Medium, ListMonk...) | خارج سوق MaxP |
| Plugs (إعادة نشر تلقائية عند التفاعل) | سبام ومخاطر حظر |
| Temporal | بنية تقيلة؛ node-cron + BullMQ كافيين |
| Mastra/CopilotKit | MaxP عنده Agent Framework أعمق |
| Billing/Admin/Announcements | موجودين في MaxP |
| Cookie/extension posting | مخاطر عالية ومخالفة سياسات |
| 26 أداة AI كوبي | هنعيد تنفيذ 6–8 أدوات فقط |

---

## 14) خريطة الواجهة بعد الدمج (منع التكرار)

### 14.1 تصحيحات بعد الفحص الثاني

| البند | اللي اتقال في الجرد الأول | الحقيقة بعد الفحص |
|---|---|---|
| Sets (قوالب البوستات) | ❌ غير موجود | **⚠️ موجود بالفعل** باسم `TextGallery` (`/api/v1/user/text-gallery`) — عنوان + نص + صور + Pin، وUI داخل `components/facebook-inbox/TextGallery/*` |
| مكتبة الوسائط | ❌ غير موجودة | **⚠️ موجودة جزئيًا** باسم `ImageGallery` (`/api/v1/user/image-gallery`) — صور فقط، 10MB، ومستخدمة في منتقي صور المتجر وإنبوكس فيسبوك |
| تعليق → DM | ❌ غير موجود | **⚠️ موجود بدائيًا**: `sendFixedResponse` و`sendCommentReplyToMessenger` بيبعتوا **نفس نص الرد** كـDM على فيسبوك — بدون keywords/opt-out/حدود، وIG غير مدعوم |
| موافقات المحتوى | ❌ | **⚠️ موجودة لوكالة التسويق** (`/agency?tab=approvals`) لكن لتسليمات/فواتير، مش لمنشورات السوشيال |
| إدارة التعليقات | صفحة FB فقط | `/unified-comments` اسمها "موحّد" لكنها **فيسبوك فقط**، و`/instagram-studio/comments` صفحة منفصلة لإنستجرام |

### 14.2 التكرارات الحالية وقرار كل واحد

| # | التكرار | المسارات الحالية | القرار |
|---|---|---|---|
| 1 | خمسة مداخل نشر منفصلة | `/publishing`, `/facebook/create-post`, `/instagram-studio/publish`, `/tiktok/publish`, `/youtube/publish` | **مدخل أساسي واحد** `/publishing` + صفحات "متقدم" للاستثناءات |
| 2 | تعليقات على صفحتين | `/unified-comments`, `/instagram-studio/comments` | توحيد في `/unified-comments` مع تبويب منصة، وتحويل مسار إنستجرام |
| 3 | مكتبة صور مسمّاة "مكتبة" وهي IG فقط | `/instagram-studio/media` + `ImageGallery` مخفي | مكتبة واحدة `/publishing/library`، ومسار إنستجرام يتحول لها |
| 4 | ثلاثة أشكال "قوالب" | `/templates` (واتساب) + `TextGallery` (بوستات) + Sets المخطط | توحيد قوالب المنشورات في `TextGallery` تحت `/publishing/templates`، وعدم إنشاء Sets جديدة |
| 5 | موافقات وكالة vs موافقات بوستات | `/agency?tab=approvals` + المخطط | تبويب مستقل `/publishing` → "موافقات المنشورات" + لينك من صفحة الوكالة |
| 6 | تحليلات مبعثرة | `/facebook/insights`, `/instagram-studio` (insights panel), `/analytics/*` | تحليلات محتوى واحدة `/publishing/analytics`، والصفحات القديمة drill-down |
| 7 | أتمتة رسائل vs أتمتة تعليقات | `/automation/bot-studio` + المخطط | اسمين واضحين: "أتمتة الرسائل" (موجود) و"أتمتة التفاعل" (جديد) |
| 8 | مجموعة "النشر والقنوات" مختلطة | `sidebar.ts` سطر 1609–1623: Broadcast + Publishing + TikTok Shop + TikTok Inbox + Settings | تفكيك المجموعة وتوزيع العناصر على أقسامها الصحيحة |

### 14.3 القسم الجديد في السايدبار

**الاسم:** المحتوى والنشر — **id:** `content-publishing`
**الموضع:** بعد "الإنبوكس الموحد" (سطر 1161 في `sidebar.ts`) وقبل قسم فيسبوك.
**السبب:** النشر شغل يومي متعدد القنوات، مش أداة فرعية جوه التسويق.

```
المحتوى والنشر
├── لوحة النشر              /publishing
├── تقويم المحتوى           /publishing/calendar
├── مكتبة الوسائط           /publishing/library
├── تحليلات المحتوى         /publishing/analytics
├── أتمتة التفاعل           /publishing/interactions
├── القوالب والتوقيعات      /publishing/templates
├── نشر يوتيوب (متقدم)      /youtube/publish        [حسب app]
└── نشر فيسبوك (متقدم)      /facebook/create-post   [حسب app]
```

**بوابة القسم:** يظهر لو `isAnyAppActive(['facebook-pages-connect','instagram-business','tiktok-integrations','youtube-publish','crm-basic'])` ومش `AFFILIATE`.

### 14.4 الصفحات الجديدة وتفاصيلها

| المسار | الصفحة | التبويبات | تعيد استخدام | متكررش إيه |
|---|---|---|---|---|
| `/publishing` | `PublishingHub` (تطوير الموجود) | المنشئ، المسودات، المجدولة، المنشورة، الفاشلة، الموافقات | `ComposerCard`, `PostsTable`, `socialPublishService` | لا تعمل صفحة نشر جديدة |
| `/publishing/calendar` | `ContentCalendar` | أسبوع/شهر + سحب وإفلات | `dnd-kit`, `date-fns`, `SocialPost.scheduledAt` | لا تقويم منفصل لكل منصة |
| `/publishing/library` | `MediaLibrary` | الكل، صور، فيديو، مولّد AI | `ImageGallery` (توسيع ليقبل فيديو+وسوم) + `ImageStudioHistory` + مخرجات الفيديو | لا جدول ملفات جديد |
| `/publishing/analytics` | `ContentAnalytics` | نظرة عامة، حسب المنصة، أفضل البوستات، الروابط | `pageInsightsController`, `instagramGraphService`, `SocialPostTarget` | لا تكرر `/analytics/orders` |
| `/publishing/interactions` | `SocialInteractions` | القواعد، التشغيلات، Opt-out | `commentController`, `Conversation`, `Message`, `sendProductionFacebookMessage` | لا تعمل Inbox جديد |
| `/publishing/templates` | `PostTemplates` | قوالب المنشورات، التوقيعات، الهاشتاجات | `TextGallery` (ترقية) + `ImageGallery` | لا تعمل Sets جديدة |

**ملاحظات تنفيذ:**
- `/publishing` الحالي صفحة واحدة بدون تبويبات — نضيف `PublishingLayout` فيه تبويبات وروابط فرعية، ونحافظ على نفس المسار.
- تبويب "الموافقات" يظهر فقط لو تطبيق `marketing-agency-pro` مفعّل.
- تبويب "الروابط" جوه التحليلات (short links + UTM + clicks) — مش صفحة مستقلة.
- زر "ربط قناة" في رأس `/publishing` يفتح `/unified-inbox/connections` بعد توسيعه لـTikTok وYouTube — مفيش صفحة قنوات جديدة.

### 14.5 مصير الصفحات الحالية

| الصفحة الحالية | الإجراء | السبب |
|---|---|---|
| `/instagram-studio/publish` | **تحويل** إلى `/publishing?platform=instagram` بعد نقل إعدادات IG | تكرار مدخل النشر |
| `/instagram-studio/media` | **تحويل** إلى `/publishing/library?platform=instagram` | اسم "مكتبة" مضلل + تكرار |
| `/instagram-studio/comments` | **تحويل** إلى `/unified-comments?platform=instagram` | توحيد التعليقات |
| `/tiktok/publish` | **تحويل** إلى `/publishing?platform=tiktok` بعد إصلاح الـscope | تكرار مدخل النشر |
| `/youtube/publish` | **يبقى** كصفحة متقدمة (metadata/quota) مع لينك من المنشئ | له إعدادات خاصة |
| `/facebook/create-post` | **يبقى** كصفحة متقدمة (Story/جدولة أصلية) مع لينك من المنشئ | وظائف مش في المنشئ الموحّد |
| `/unified-comments` | **يبقى** ويتوسع لإنستجرام + تبويب منصة | موجود بالفعل |
| `/facebook/insights` | **يبقى** كـdrill-down من `/publishing/analytics` | عمق فيسبوك |
| `/agency?tab=approvals` | **يبقى** + لينك لموافقات المنشورات | تسليمات الوكالة مختلفة |
| `/templates` | **يبقى** (قوالب واتساب) — الاسم في السايدبار يتغير لـ"قوالب واتساب" | منع اللبس مع قوالب المنشورات |
| `/automation/bot-studio` | **يبقى** باسم "أتمتة الرسائل" | مختلف عن أتمتة التعليقات |

### 14.6 الخدمات/المكونات اللي ممنوع تتكرر

| القدرة | الخدمة الموجودة الواجب استخدامها |
|---|---|
| النشر والجدولة | `services/social/socialPublishService.js` + `cron/socialPublishCron.js` |
| وجهات النشر | `services/social/socialTargetsService.js` |
| رفع الميديا | `routes/uploadRoutes.js` (`/api/v1/upload/media`) + `ImageGallery` |
| توليد الكابشن/الهاشتاج | `aiImageController.generateCaption` (`/api/v1/ai-image/caption`) |
| توليد الصور | `aiImageController` + Creative Studio |
| ردود التعليقات | `commentController.sendFixedResponse` + `sendFacebookCommentReply` |
| DM | `sendProductionFacebookMessage` + `Conversation`/`Message` |
| ربط فيسبوك/إنستجرام | `facebookOAuthRoutes` + `PlatformConnections` |
| ربط تيك توك/يوتيوب | `tiktokAuthRoutes` + `youtubeAuthRoutes` |
| المصادقة والصلاحيات | `verifyToken` + `requirePermission` الموجودين |

### 14.7 تعديلات `sidebar.ts` المطلوبة

| السطر الحالي | التعديل |
|---|---|
| بعد 1161 | إضافة قسم `content-publishing` |
| 1209–1212 | حذف عناصر إنستجرام المكررة (media/comments/publish) والإبقاء على inbox + settings |
| 1609–1623 | حذف مجموعة "النشر والقنوات" من قسم التسويق |
| 1248 | إضافة `/broadcast` بجوار Bot Studio في "أتمتة الرسائل" |
| 1619–1621 | توزيع TikTok Shop/Settings على قسم تيك توك أو إعدادات التكاملات، وTikTok Inbox على الإنبوكس |
| 1616 | زر "Publishing Hub" يتشال (بقى في القسم الجديد) |
| 1617–1618 | تيك توك/يوتيوب: يوتيوب يروح للقسم الجديد، وتيك توك يتحول لـ`/publishing?platform=tiktok` |

---

## 15) حالة التنفيذ (2026-12-02)

### 15.1 ما تم تنفيذه

| البند | الحالة | الملفات |
|---|---|---|
| قسم "المحتوى والنشر" في السايدبار | ✅ | `apps/frontend/src/config/sidebar.ts` |
| تفكيك مجموعة النشر القديمة + نقل Broadcast | ✅ | نفس الملف |
| حذف تكرار إنستجرام من السايدبار | ✅ | نفس الملف |
| تقويم المحتوى | ✅ | `pages/publishing/ContentCalendar.tsx`, `calendarUtils.ts` |
| مكتبة الوسائط (صور + فيديو) | ✅ | `pages/publishing/MediaLibrary.tsx`, `mediaLibraryService.ts` + توسيع `imageGallery` |
| تحليلات المحتوى | ✅ | `pages/publishing/ContentAnalytics.tsx`, `socialPublishingService.ts` |
| أتمتة التعليق → رد/DM | ✅ | `services/social/socialAutomationService.js`, controller/routes/cron + `SocialInteractions.tsx` |
| القوالب والتوقيعات | ✅ | `pages/publishing/PostTemplates.tsx`, `textTemplatesService.ts`, `socialSignaturesService.ts` |
| المسودات + التعديل + إعادة الجدولة | ✅ | `socialPublishService.updatePost`, `ComposerCard` |
| التحقق من حدود كل منصة قبل النشر | ✅ | `services/social/socialValidation.js` + اختبارات |
| صفحة ربط القنوات والجاهزية | ✅ | `pages/publishing/PlatformSetup.tsx` + `socialPlatformReadiness.js` |
| ربط TikTok للنشر (scope + فورم مفاتيح) | ✅ | `tiktokAuthController` + `PlatformSetup` |
| نموذج تطبيق هجين (MaxP / تطبيق الشركة) | ✅ | `appMode` في `TikTokSettings` و`YouTubeSettings` + الجاهزية والواجهة |
| تحويل مسارات إنستجرام/تيك توك | ✅ | `App.tsx` |
| توحيد التعليقات مع تبويب إنستجرام | ✅ | `pages/comments/CommentsHub.tsx` |
| إعادة استخدام الموجود (ممنوع التكرار) | ✅ | `socialPublishService`, `imageGallery`, `textGallery`, `commentController`, `Conversation` |

### 15.2 الـAPI الجديد

```
GET    /api/v1/social-publishing/calendar?from&to
GET    /api/v1/social-publishing/analytics?days
PATCH  /api/v1/social-publishing/posts/:id
GET    /api/v1/user/image-gallery?mediaType=all|image|video   (موسّع)
POST   /api/v1/user/image-gallery/upload                      (يقبل فيديو)
GET    /api/v1/social-automations
POST   /api/v1/social-automations
PUT    /api/v1/social-automations/:id
DELETE /api/v1/social-automations/:id
GET    /api/v1/social-automations/runs
GET    /api/v1/social-automations/opt-outs
GET    /api/v1/social-signatures
POST   /api/v1/social-signatures
PUT    /api/v1/social-signatures/:id
DELETE /api/v1/social-signatures/:id
```

### 15.3 الجداول الجديدة

- `social_automations`
- `social_automation_runs`
- `social_automation_opt_outs`
- `social_signatures`

يتم إنشاؤها بـ`prisma db push` ضمن `prestart` الموجود.

### 15.4 الاختبارات

| الاختبار | النتيجة |
|---|---|
| `tests/services/socialAutomation.test.js` (مطابقة/قوالب/حدود) | ✅ 11 |
| `tests/services/socialAutomationEngine.test.js` (STOP/تخطي/رد/DM/فشل) | ✅ 6 |
| `tests/services/socialPublishAnalytics.test.js` (تجميع يومي) | ✅ 3 |
| `tests/services/socialPublishAnalyticsAggregate.test.js` (إجماليات/منصات/top) | ✅ 4 |
| `tests/services/socialPublishUpdate.test.js` (مسودات/جدولة/منع التعديل) | ✅ 5 |
| `tests/services/socialValidation.test.js` (حدود/متطلبات كل منصة) | ✅ 6 |
| `tests/services/socialReadiness.test.js` (مطلوب/نواقص/Scopes/app mode) | ✅ 9 |
| `tests/services/socialReadinessService.test.js` (6 منصات + فحوصات) | ✅ 3 |
| `tests/services/socialPlatformApp.test.js` (DB-first/تشفير/أولوية) | ✅ 5 |
| `tests/controller/imageGalleryMediaKind.test.js` | ✅ 1 |
| `src/pages/publishing/__tests__` (calendar/media/interaction utils) | ✅ 12 |
| `sidebarRoutingGuard` + `sidebar.aiRemoval` | ✅ 4 |
| `check-undeclared-components` + `check-unresolved-imports` | ✅ (تحذيرات قديمة غير متعلقة) |
| `scripts/social/adapters-selftest.js` | ✅ 36/36 |
| `scripts/social/publish-selftest.js` | ✅ 45/45 |
| **الإجمالي الجديد** | **53 backend + 16 frontend + 81 selftest** |

### 15.5 ما لم يُنفذ بعد (خارج نطاق هذه المرحلة)

- معاينات المنصات وإعدادات كل وجهة.
- تحليلات reach/engagement من API المنصات (الحالي تجميع نشر).
- LinkedIn/X/Threads/Pinterest.
- Clipping / video slides / avatars.
- DM الأتمتة يستخدم `sendProductionFacebookMessage` الحالي؛ يُفضَّل لاحقًا التحويل إلى Meta `private_replies` لتفادي شرط وجود محادثة سابقة.

---

## 16) المطلوب للتشغيل الفعلي لكل منصة

> **مهم:** لا ترسل الـSecrets في الشات. دخلها من صفحة الإعدادات المذكورة، أو ضعها في `.env` على السيرفر.

### 16.1 إعدادات عامة إلزامية

| القيمة | مثال | مكانها | ليه |
|---|---|---|---|
| `PUBLIC_APP_URL` أو `BASE_URL` | `https://maxp.online` | `.env` | كل روابط الوسائط اللي المنصات بتسحبها |
| `UPLOAD_DIRECTORY` / `UPLOAD_PATH` | `./uploads` | `.env` | لازم قابل للكتابة |
| `/uploads` متاح بدون تسجيل | `https://maxp.online/uploads/products/x.jpg` | Nginx/السيرفر | Meta/TikTok بيسحبوا الميديا من غير توكن |
| `SOCIAL_PUBLISH_CRON` | غير `off` | `.env` | الجدولة التلقائية |
| تطبيقات الشركة المفعّلة | `facebook-pages-connect`, `instagram-business`, `tiktok-integrations`, `youtube-publish`, `whatsapp-business` | Marketplace / إعدادات الشركة | تظهر القنوات والصلاحيات |

### 16.2 فيسبوك + إنستجرام (Meta)

| المطلوب | القيمة/الصلاحية | مكان الإدخال |
|---|---|---|
| App ID | من Meta for Developers | `/super-admin/facebook-oauth` أو `FACEBOOK_APP_ID` |
| App Secret | من Meta for Developers | نفس المكان أو `FACEBOOK_APP_SECRET` |
| OAuth Redirect | `https://<domain>/api/v1/facebook-oauth/callback` | إعدادات تطبيق Meta |
| Webhook URL | `https://<domain>/api/v1/webhook` | إعدادات تطبيق Meta |
| Webhook Verify Token | قيمة تختارها | نفس مكان App Secret |
| صلاحيات الصفحة | `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`, `pages_manage_metadata` | App Review |
| صلاحيات الرسائل/التعليقات | `pages_messaging`, `instagram_manage_comments`, `instagram_manage_messages` | App Review |
| صلاحيات إنستجرام | `instagram_basic`, `instagram_content_publish` | App Review |
| الحسابات | صفحة فيسبوك + حساب Instagram Business مرتبط بيها | `/settings/facebook-oauth` |

### 16.3 تيك توك

| المطلوب | القيمة | مكان الإدخال |
|---|---|---|
| Client Key | من TikTok for Developers | `/publishing/channels` (فورم TikTok) أو `TIKTOK_CLIENT_KEY` |
| Client Secret | من TikTok for Developers | نفس المكان أو `TIKTOK_CLIENT_SECRET` |
| Redirect URI | `https://<domain>/api/v1/tiktok/auth/callback` | TikTok Developer Portal + `TIKTOK_REDIRECT_URI` |
| Scopes | `user.info.basic`, `video.publish`, `video.upload` | TikTok Developer Portal |
| Content Posting API | App Audit + Demo video + Privacy/Terms URLs | TikTok Developer Portal |
| Domain Verification | الدومين اللي هيتم النشر منه (PULL_FROM_URL) | TikTok Developer Portal |
| الحساب | حساب TikTok Creator/Public | زر "ربط للنشر" في `/publishing/channels` |

> **هجين:** الافتراضي `تطبيق MaxP`. لو العميل عنده تطبيقه المعتمد، بدّل من `/publishing/channels` إلى "تطبيقي الخاص" وأدخل المفاتيح — تظهر للمدراء فقط.

### 16.4 يوتيوب

| المطلوب | القيمة | مكان الإدخال |
|---|---|---|
| Google OAuth Client ID | من Google Cloud Console | `/youtube/publish` (إعدادات) أو `YOUTUBE_CLIENT_ID` |
| Client Secret | من Google Cloud Console | نفس المكان أو `YOUTUBE_CLIENT_SECRET` |
| Redirect URI | `https://<domain>/api/v1/youtube/auth/callback` | Google Cloud Console + `YOUTUBE_REDIRECT_URI` |
| APIs | YouTube Data API v3 مفعّل | Google Cloud Console |
| Scopes | `youtube.upload`, `youtube.readonly` | OAuth Consent Screen |
| Publishing Status | Testing → أضف test users، أو Publish + Verification | Google Cloud Console |
| Quota | افتراضي 10,000 units/day (كل رفع ~1600) | Google Cloud Console |

> **هجين:** الافتراضي `تطبيق MaxP` (Quota مشترك ≈ 6 رفعات/يوم). للعملاء الكبار بدّل من إعدادات يوتيوب إلى "تطبيقي الخاص" — Quota على مشروعهم.

### 16.5 تليجرام

| المطلوب | القيمة | مكان الإدخال |
|---|---|---|
| Bot Token | من `@BotFather` | `/settings/telegram` |
| البوت مشرف | في القناة/الجروب | Telegram |
| Chat/Channel ID | يتم استيراده من الإعدادات | `/settings/telegram` |

### 16.6 واتساب

| الوضع | المطلوب | مكان الإدخال |
|---|---|---|
| Baileys (الحالي) | مسح QR أو Pairing Code | `/whatsapp/settings` |
| Meta Cloud API (اختياري) | `META_WA_ACCESS_TOKEN`, `META_WA_PHONE_NUMBER_ID`, `META_WA_WABA_ID`, Webhook Verify Token | `.env` + `/whatsapp/cloud-connect` |

> Baileys غير رسمي؛ لو الحساب مهم استخدم Cloud API.

### 16.7 إيه اللي هيظهر في صفحة `/publishing/channels`

- 6 كروت منصات، كل واحدة فيها:
  - حالة "جاهز للنشر" أو عدد النواقص.
  - قائمة متطلبات ✅/❌ (حرجة باللون الأحمر، اختيارية بالتحذير).
  - عدد الحسابات المتصلة.
  - رابط صفحة الإعدادات.
- فورم TikTok لإدخال Client Key/Secret + نسخ Redirect URI + زر "ربط للنشر".
- بطاقة "فحوصات عامة": الدومين، مجلد الرفع، الـcron.

### 16.8 الخلاصة اللي محتاجها منك

ابعتلي/دخل من الإعدادات القيم دي فقط:

1. **الدومين العام** (HTTPS) اللي هيخدم `/uploads` — مثال `https://maxp.online`.
2. **Meta App ID + App Secret + Webhook Verify Token**.
3. **TikTok Client Key + Client Secret**.
4. **Google OAuth Client ID + Client Secret**.
5. **Telegram Bot Token**.
6. تأكيد أن الصلاحيات دي معتمدة: Meta (النشر/التعليقات/الرسائل/IG publish) وTikTok (video.publish + App Audit) وGoogle (youtube.upload + API enabled).
7. تفعيل تطبيقات الشركة المذكورة في 16.1.

بعدها صفحة `/publishing/channels` هتقولك كل منصة "جاهز للنشر" أو الناقص فيها بالظبط.

---

## 17) قرار معماري: DB-first لتطبيقات المنصات (SaaS)

**القرار:** مفاتيح تطبيقات المنصات (TikTok / YouTube / Meta مستقبلًا) تُدار من **قاعدة البيانات**، وليست من `.env`.
`.env` يبقى للبنية التحتية فقط: `DATABASE_URL`, `JWT_SECRET`, `PUBLIC_APP_URL`, `REDIS_URL`.

### 17.1 جدول `social_platform_apps`

| الحقل | الوصف |
|---|---|
| `platform` | `TIKTOK` / `YOUTUBE` / `FACEBOOK` |
| `key` | `default` أو اسم تطبيق إضافي (مثل growth) |
| `name` | اسم داخلي للسوبر أدمن |
| `clientId` | TikTok Client Key / Google Client ID / Meta App ID |
| `clientSecret` | **مشفّر** بـ`enc:v1:` (DATA_ENCRYPTION_KEY) |
| `redirectUri` | callback المسجل عند المنصة |
| `scopes` | الصلاحيات |
| `isActive` / `isDefault` | تفعيل واختيار الافتراضي |
| `updatedBy` | مين عدّل آخر مرة |

### 17.2 ترتيب اختيار المفاتيح

1. **تطبيق الشركة الخاص** (`appMode = own`) من `tiktok_settings` / `youtube_settings`.
2. **تطبيق MaxP الافتراضي** من `social_platform_apps` (`isActive=true`, `isDefault=true`).
3. **`.env`** كـfallback للـbootstrap/الترحيل فقط.

### 17.3 الإدارة

- صفحة سوبر أدمن: `/super-admin/social-platform-apps`
- API:
  - `GET /api/v1/super-admin/social-platform-apps`
  - `PUT /api/v1/super-admin/social-platform-apps/:platform`
  - `DELETE /api/v1/super-admin/social-platform-apps/:id`
- السيكرت لا يُرجع أبدًا في أي response؛ فقط `hasClientSecret`.

### 17.4 الأمان

- تشفير at-rest بـ`utils/fieldEncryption` (`DATA_ENCRYPTION_KEY`).
- Cache داخلي 60 ثانية + إبطال عند الحفظ.
- لا تُطبع المفاتيح في الـlogs.
- تدوير السيكرت: اكتب قيمة جديدة → تُشفّر وتُحفظ؛ القديم يُستبدل.
- يفضل إضافة سجل تدقيق (audit) لكل تعديل لاحقًا.

### 17.5 الترحيل من `.env`

1. أضف التطبيق من `/super-admin/social-platform-apps`.
2. اختبر OAuth.
3. بعد التأكد، احذف `TIKTOK_CLIENT_*` / `YOUTUBE_CLIENT_*` من `.env` (اختياري).
4. الشركات التي تريد تطبيقها الخاص تختار `own` من `/publishing/channels`.

### 17.6 ملاحظة Meta

Meta حاليًا تُدار من `FacebookApp` + صفحة `/super-admin/facebook-oauth` (Primary/Growth). يمكن ترحيلها لاحقًا إلى نفس جدول `social_platform_apps` بنفس منطق التشفير.


