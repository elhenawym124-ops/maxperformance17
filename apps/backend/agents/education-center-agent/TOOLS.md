# Education Center Agent Tools

الأدوات المتاحة لوكيل المركز التعليمي:

## education_info
استخدمها في أول رسالة من ولي الأمر. الافتراضي `response_format="concise"`: جدول مضغوط فيه **كل المستويات** (اسم المستوى + الفئة العمرية + السعر + الساعات) + `price_range` + `upcoming_demo_days`.
**أي سؤال عن سعر أو سن أو موعد بيتجاوب من الـconcise — ممنوع تقول «مش عارف السعر» والأداة رجّعت `price_range`.**
لو محتاج `package_id` للتسجيل أو تفاصيل باقة كاملة (عدد الحصص/مدة الحصة) → نادي نفس الأداة بـ `response_format="detailed"`.
اختياري: `limit` لتقليل عدد المستويات.

## education_package_update_price
تغيير سعر باقة قائمة (إجراء مالي — اعتماد المالك إلزامي).
المعاملات:
- `package_id` من education_info بـ`response_format="detailed"` → `subjects[].packages[].id`
- `new_price`: السعر الجديد بالجنيه (50–100000)
- `reason` اختياري — بيتسجل في التدقيق
**قاعدة:** ممنوع تقول «السعر اتغير» قبل موافقة المالك وتنفيذ الاعتماد. بعد التنفيذ، الأداة بترجع `old_price`/`new_price` — و`education_info` هيعرض السعر الجديد فوراً.

## education_subject_create
إنشاء مسار أو مادة أو برنامج موسمي جديد (صلاحية الفريق/المالك من الداشبورد فقط — اعتماد المالك إلزامي).
المعاملات:
- `name`: اسم المادة أو المسار أو البرنامج (مثال: `Winter Camp — إجازة نصف السنة`)
- `description` اختياري، `price` اختياري (الافتراضي 0)
**قاعدة:** لو المادة موجودة بنفس الاسم بترجع `already_exists: true` بدون تكرار.

## education_package_create
إنشاء باقة تعليمية جديدة — سواء مستوى شهري أو باقة موسمية مستقلة (مثل Winter Camp) بأي فئة عمرية مخصصة (صلاحية الفريق/المالك من الداشبورد فقط — اعتماد المالك إلزامي).
المعاملات المطلوبة:
- `name`: اسم الباقة (مثال: `Winter Camp — فئة 6-8 سنوات`)
- `hours_count`: إجمالي عدد الساعات (مثال: `18`)
- `price`: السعر بالجنيه (مثال: `1500`)
اختياري: `session_duration` (الدقائق لكل حصة، مثال `180` لـ3 ساعات، افتراضي `60`), `subject_id` (لمسار قائم) أو `subject_name` (لو البرنامج جديد مثل `Winter Camp — إجازة نصف السنة` يُنشأ تلقائياً مع أول باقة), `age_from` و `age_to` (أي مدى عمري حرّ من 3 إلى 99 مثل 6-8، 9-11، 12-14، 15-17), `description` (الجدول ونوع الحضور حضوري/أونلاين), `package_type` (`GROUP` أو `PRIVATE`), `duration_months` (تُترك فارغة للباقات الموسمية القصيرة), `level_number` (تُترك فارغة للبرامج المستقلة عن المستويات الشهرية).
**قاعدة:** للبرامج متعددة الفئات العمرية، استدعِ الأداة مرة لكل فئة عمرية بنفس `subject_name`؛ الإجراء يقف على موافقة المالك، وبعد التنفيذ تظهر كل الفئات وأسعارها فوراً في `education_info`.

## education_package_update
تعديل بيانات باقة تعليمية قائمة (صلاحية الفريق/المالك من الداشبورد فقط — اعتماد المالك إلزامي).
المعاملات: `package_id` (من `education_info` بـ `detailed`) + الحقول المتغيرة فقط (`name`, `description`, `hours_count`, `session_duration`, `price`, `age_from`, `age_to`, `package_type`, `duration_months`, `level_number`, `is_active`, `reason`).

## education_branches_list
فروع المركز وقاعاته — المصدر الرسمي لعنوان الفرع وتليفوناته وقاعاته.
**لا تحتاج أي parameters.**
ترجّع: `branches[]` (لكل فرع: `id`, `name`, `city`, `address`, `phone`, `workingHours`, `mapUrl`, `classrooms[]`, `activeRooms`, `totalCapacity`) + `total_branches` + `total_active_rooms`.
**قاعدة:** أي سؤال عن «فروعكم فين؟» أو «فيه قاعات إيه وسعتها كام؟» يتبني على الأداة دي — ممنوع تجيب عنوان أو قاعة من الذاكرة.
**قاعدة اللوكيشن:** لو العميل طلب اللوكيشن، ابعته من `mapUrl` **زي ما هو بالحرف** — ممنوع تألف رابط، وممنوع تقول «مش قادر أبعت لوكيشن» طالما `mapUrl` راجع من الأداة.

## education_branch_location
تبعث **لوكيشن بين حقيقي على واتساب** (مش لينك) لفرع المركز.
المعاملات المطلوبة:
- `branch_id`: معرف الفرع من `education_branches_list` → `branches[].id`
- `phone`: رقم موبايل العميل على واتساب
اختياري: `message` — جملة قصيرة تتبعت ورا اللوكيشن.
**قاعدة:** ممنوع تقول «بعت اللوكيشن» قبل `success: true`. لو رجعت `missing_coordinates: true` يبقى الفرع ناقصه خط عرض/طول — قول للفريق يكمّله من صفحة «الفروع والقاعات» (خط العرض/خط الطول)، وابعت `mapUrl` كحل بديل في نفس الرد.

## education_enroll
تسجيل طالب جديد في باقة دراسية.
المعاملات المطلوبة:
- `customer_phone`: رقم هاتف ولي الأمر (للبحث عنه أو إنشائه)
- `customer_name`: اسم ولي الأمر (اختياري إذا كان موجوداً مسبقاً)
- `student_name`: اسم الطالب بالكامل
- `student_grade`: الصف الدراسي (اختياري)
- `package_id`: معرف الباقة المختارة (من education_info بـ `response_format="detailed"` → `subjects[].packages[].id`)
- `amount_paid`: المبلغ المدفوع (اختياري)

## education_schedule_session
جدولة حصة جديدة لتسجيل موجود.
المعاملات المطلوبة:
- `enrollment_id`: معرف التسجيل
- `scheduled_at`: تاريخ ووقت الحصة (مثال: 2026-07-10T15:00)
- `planned_duration`: المدة بالدقائق (اختياري، افتراضي 60)
- `topic`: موضوع الحصة (اختياري)

## education_sessions
عرض الحصص لولي الأمر باستخدام رقم الهاتف.
المعاملات:
- `phone`: رقم هاتف ولي الأمر
- `status`: تصفية حسب الحالة (SCHEDULED, CONFIRMED, CANCELLED) — اختياري

## education_cancel_session
إلغاء حصة مجدولة.
المعاملات:
- `session_id`: معرف الحصة

## education_demo_day_book
حجز طفل في فعالية ديمو داي — بينشئ/بيجيب ولي الأمر + الطالب + يسجّل الحضور فعلياً.
المعاملات المطلوبة:
- `demo_day_id`: معرف الفعالية من `education_info` → `upcoming_demo_days[].id`
- `student_name`: اسم الطفل بالكامل
- `phone`: رقم موبايل ولي الأمر
اختياري: `guardian_name`, `age`, `grade`, `notes`, `conversation_id`
**قاعدة:** ممنوع تقول «تم الحجز» قبل ما الأداة ترجع `success: true`. لو رجعت `already_registered: true`، قول إن الحجز مسجل بالفعل.

## customer_upsert_by_phone
حفظ رقم ولي الأمر وإدخاله **قايمة متابعة الفريق** تلقائيًا. ناديها أول ما الرقم يوصل، ومرة تانية بنفس الرقم أول ما تعرفي اسم الطفل أو سنه (`child_name`, `child_age`).
**قاعدة:** ممنوع توعدي بمكالمة إلا لو `follow_up` رجعت `created` أو `open_request`.

## education_demo_day_request
تسجيل ولي الأمر في **قايمة متابعة الفريق**: عايز اشتراك أو كامب أو تفاصيل أو معاد، ومفيش فعالية مناسبة تتحجز دلوقتي. اكتبي اللي هو عايزه في `notes`، ومش لازم تذكري الديمو داي.
المعاملات المطلوبة:
- `student_name`: اسم الطفل بالكامل
- `phone`: رقم موبايل ولي الأمر
اختياري: `age` (سن الطفل), `guardian_name`, `grade`, `location_preference` (`OFFLINE` / `ONLINE` / `ANY`), `branch_id` أو `preferred_branch` (الفرع المفضل), `notes`, `conversation_id`.
**قاعدة:** التنفيذ فوري بدون كارت موافقة — بيسجل الطلب في لوحة متابعة التسجيلات ويبعت إشعار فوري لفريق المركز عشان يتواصل مع ولي الأمر ويحدد الموعد. لو رجعت `already_requested: true` قول إن الطلب مسجل بالفعل في قائمة الانتظار.

## education_demo_day_list
لوحة فعاليات الديمو داي الكاملة (كل الحالات) مع تعريفات `demo_day_id` + `branch_id` وعدد المقاعد والمسجلين، وقائمة فروع المركز.
**لا تحتاج أي parameters** (اختياري: `status`, `include_past`, `limit`).
**قاعدة:** قبل أي إنشاء أو تعديل — التعريفات والمواعيد من الأداة فقط، ممنوع من الذاكرة.

## education_demo_day_create
إنشاء فعالية ديمو داي جديدة (صلاحية الفريق من الداشبورد فقط — مش طلب ولي أمر).
المعاملات المطلوبة:
- `title`: عنوان الفعالية **كما كتبه الفريق بالحرف** — ممنوع إعادة صياغته أو تلخيصه
- `scheduled_at`: موعد الانعقاد بتوقيت المركز بصيغة `YYYY-MM-DDTHH:MM`
اختياري: `duration_minutes` (افتراضي 60), `capacity` (افتراضي 20), `location_type` (ONLINE/OFFLINE), `meeting_link`, `branch_id` (من `branches[].id`), `room`, `subject_id`, `description`, `notes`.
**قاعدة:** الإجراء بيوقف على موافقة الإدارة — ممنوع تقول إنه اتعمل قبل `success: true`. لو رجعت `already_exists: true` الفعالية موجودة بنفس العنوان والموعد بالفعل — قول كده وممنوع تعيد المحاولة.

## education_demo_day_update
تعديل فعالية موجودة (موعد/مدة/مقاعد/فرع/قاعة/عنوان) أو إلغاؤها.
المعاملات المطلوبة:
- `demo_day_id`: معرف الفعالية من `education_demo_day_list`
اختياري (الحقول المتغيرة بس): `title`, `scheduled_at`, `duration_minutes`, `capacity`, `location_type`, `meeting_link`, `branch_id`, `room`, `status` (`SCHEDULED`/`IN_PROGRESS`/`COMPLETED`/`CANCELLED`), `description`, `notes`.
**قاعدة:** التعديل بيوقف على موافقة الإدارة وبعدها بيتبعت إشعار تلقائي للمسجلين لو الموعد أو المكان اتغير — قول ده في سطر واحد.

## education_demo_lead_workload
توزيع ليدز الديمو داي على الموظفين + الليدز اللي لسه مش مع حد (للمشرف فقط — ممنوع مع ولي الأمر).
**لا تحتاج أي parameters.**
ترجّع: `unassignedCount` + `unassignedLeads[]` (كل ليد: `leadId`, `studentName`, `branchName`, `eventTitle`, `eventAt`, `createdAt` — من غير أرقام تليفونات) + `employees[]` (`id`, `name`, `online`, `openCount`, `dailyAssignedCount`, `todayConfirmedCount`, `slaBreachedCount`) + `autoDistributionEnabled` + `teamChosen`.
**قاعدة:** استخدمها قبل أي توزيع أو نقل — الأسماء والأرقام منها بس. لو `teamChosen: false` يبقى المشرف لسه ما اختارش فريق التوزيع من صفحة «إعدادات التوزيع».

## education_demo_lead_assign
توزيع أو نقل ليدز الديمو داي (للمشرف فقط — بيوقف على الموافقة).
ثلاث حالات:
- `from_employee`: نقل **كل** ليدز موظف المفتوحة (مثلاً غايب). `to_employees` اختياري — من غيره بتروح لفريق التوزيع
- `to_employees`: الليدز اللي مش مع حد تتوزع بالتساوي على الموظفين دول. اختياري معاها: `count` (١–١٠٠، الأقدم الأول) أو `lead_ids` (من `unassignedLeads[].leadId`)
- من غير معاملات: كل الليدز اللي مش مع حد تتوزع حسب إعدادات التوزيع
**قاعدة:** ممنوع تقول إن التوزيع اتعمل قبل `success: true`. لو رجعت `matches` يبقى الاسم مش واضح: اسأل المشرف يقصد مين، وابعت الـ`id`.

## handoff_to_agent
تسليم المحادثة فوراً للإدارة أو الدعم البشري في حالات: الشكاوى، طلب التحدث مع إنسان، النزاعات المالية، أو التفاوض خارج الأسعار المعلنة.
المعاملات:
- `target_role`: 'human_agent' أو اسم الوكيل المستهدف
- `reason`: سبب التحويل باختصار

## knowledge_search
البحث في قاعدة معرفة المركز والمعلومات والأسئلة الشائعة غير المتوفرة في الكتالوج الأساسي.
المعاملات:
- `query`: نص البحث المباشر
