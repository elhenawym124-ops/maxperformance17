import React from "react";

const PrivacyPolicy: React.FC = () => {
  return (
    <div className="min-h-screen bg-muted/30 dark:bg-gray-900 py-12">
      <div className="w-full px-4 sm:px-6 lg:px-8">
        <div className="bg-white dark:bg-gray-800 shadow-lg rounded-lg overflow-hidden">
          <div className="px-6 py-8">
            <h1 className="text-3xl font-bold text-foreground dark:text-white mb-8 text-center">
              سياسة الخصوصية
            </h1>

            <div className="prose prose-lg dark:prose-invert max-w-none text-right">
              <p className="text-muted-foreground dark:text-muted-foreground mb-6">
                آخر تحديث: {new Date().toLocaleDateString("ar-SA")}
              </p>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  1. مقدمة
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  نحن في منصة وتطبيق <strong>MaxP</strong> نقدر خصوصيتك ونلتزم بحماية معلوماتك
                  الشخصية. توضح سياسة الخصوصية هذه كيفية جمعنا واستخدامنا
                  وحمايتنا لمعلوماتك عند استخدامك لمنصتنا.
                </p>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  2. المعلومات التي نجمعها
                </h2>
                <div className="space-y-4">
                  <div>
                    <h3 className="text-xl font-medium text-foreground dark:text-white mb-2">
                      2.1 المعلومات الشخصية
                    </h3>
                    <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2">
                      <li>الاسم الكامل</li>
                      <li>عنوان البريد الإلكتروني</li>
                      <li>رقم الهاتف</li>
                      <li>معلومات الشركة</li>
                      <li>عنوان الموقع الإلكتروني</li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xl font-medium text-foreground dark:text-white mb-2">
                      2.2 معلومات الاستخدام
                    </h3>
                    <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2">
                      <li>سجلات النشاط على المنصة</li>
                      <li>المحادثات والرسائل</li>
                      <li>بيانات العملاء والطلبات</li>
                      <li>إعدادات الحساب والتفضيلات</li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xl font-medium text-foreground dark:text-white mb-2">
                      2.3 المعلومات التقنية
                    </h3>
                    <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2">
                      <li>عنوان IP</li>
                      <li>نوع المتصفح والجهاز</li>
                      <li>نظام التشغيل</li>
                      <li>ملفات تعريف الارتباط (Cookies)</li>
                    </ul>
                  </div>
                </div>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  3. كيفية استخدام المعلومات
                </h2>
                <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2">
                  <li>تقديم وتحسين خدماتنا</li>
                  <li>إدارة حسابك والتواصل معك</li>
                  <li>معالجة المدفوعات والفواتير</li>
                  <li>تقديم الدعم الفني</li>
                  <li>تحليل الاستخدام وتحسين الأداء</li>
                  <li>الامتثال للمتطلبات القانونية</li>
                </ul>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  4. مشاركة المعلومات
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  نحن لا نبيع أو نؤجر أو نشارك معلوماتك الشخصية مع أطراف ثالثة،
                  باستثناء الحالات التالية:
                </p>
                <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2">
                  <li>عند الحصول على موافقتك الصريحة</li>
                  <li>
                    مع مقدمي الخدمات الموثوقين الذين يساعدوننا في تشغيل المنصة
                  </li>
                  <li>عند الامتثال للمتطلبات القانونية</li>
                  <li>لحماية حقوقنا أو سلامة المستخدمين</li>
                </ul>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  5. أمان المعلومات
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  نتخذ تدابير أمنية صارمة لحماية معلوماتك، بما في ذلك:
                </p>
                <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2">
                  <li>تشفير البيانات أثناء النقل والتخزين</li>
                  <li>التحكم في الوصول والمصادقة المتعددة العوامل</li>
                  <li>المراقبة المستمرة للأنشطة المشبوهة</li>
                  <li>النسخ الاحتياطي المنتظم للبيانات</li>
                  <li>التحديثات الأمنية المستمرة</li>
                </ul>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  6. حقوقك
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  لديك الحق في:
                </p>
                <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2">
                  <li>الوصول إلى معلوماتك الشخصية</li>
                  <li>تصحيح أو تحديث معلوماتك</li>
                  <li>حذف حسابك ومعلوماتك</li>
                  <li>تقييد معالجة معلوماتك</li>
                  <li>نقل بياناتك إلى خدمة أخرى</li>
                  <li>الاعتراض على معالجة معلوماتك</li>
                </ul>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  7. ملفات تعريف الارتباط
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  نستخدم ملفات تعريف الارتباط لتحسين تجربتك على المنصة. يمكنك
                  التحكم في إعدادات ملفات تعريف الارتباط من خلال متصفحك.
                </p>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  8. الاحتفاظ بالبيانات
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  نحتفظ بمعلوماتك طالما كان حسابك نشطاً أو حسب الحاجة لتقديم
                  الخدمات. قد نحتفظ ببعض المعلومات لفترة أطول للامتثال للمتطلبات
                  القانونية.
                </p>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  9. التغييرات على السياسة
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  قد نقوم بتحديث سياسة الخصوصية من وقت لآخر. سنقوم بإشعارك بأي
                  تغييرات مهمة عبر البريد الإلكتروني أو من خلال المنصة.
                </p>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  10. التواصل معنا
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  إذا كان لديك أي أسئلة حول سياسة الخصوصية هذه، يرجى التواصل
                  معنا:
                </p>
                <div className="bg-muted dark:bg-gray-700 p-4 rounded-lg">
                  <p className="text-foreground dark:text-gray-300">
                    <strong>البريد الإلكتروني:</strong>{" "}
                    support@maxp.online
                    <br />
                    <strong>الهاتف:</strong> +201123087745
                    <br />
                    <strong>العنوان:</strong> مصر
                  </p>
                  <p className="text-foreground dark:text-gray-300 mt-4">
                    هذه السياسة تخص منصة وتطبيق <strong>MaxP</strong> والموقع الإلكتروني الرسمي{" "}
                    <a
                      href="https://maxp.online"
                      className="text-info dark:text-info hover:text-info dark:hover:text-blue-300"
                    >
                      https://maxp.online
                    </a>
                    .
                  </p>
                </div>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  11. بيانات YouTube وGoogle API Services
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  يستخدم تطبيق <strong>MaxP</strong> واجهات <strong>YouTube API Services</strong> (YouTube Data API v3)
                  لتقديم ميزات ربط قناة YouTube ورفع وجدولة الفيديوهات. باستخدامك للمنصة وربط حساب YouTube،
                  فإنك توافق على الالتزام بـ
                  <a
                    href="https://www.youtube.com/t/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-info underline mx-1"
                  >
                    شروط خدمة YouTube
                  </a>
                  و
                  <a
                    href="https://policies.google.com/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-info underline mx-1"
                  >
                    سياسة خصوصية Google
                  </a>
                  .
                </p>

                <h3 className="text-xl font-medium text-foreground dark:text-white mb-2">
                  البيانات التي نصل إليها
                </h3>
                <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2 mb-4">
                  <li>هوية القناة: معرف القناة (Channel ID)، الاسم، والصورة.</li>
                  <li>بيانات الفيديو التي تنشئها: العنوان، الوصف، الوسوم، مستوى الخصوصية، وملف الفيديو.</li>
                  <li>رموز OAuth (Access/Refresh Tokens) اللازمة للرفع نيابة عنك.</li>
                </ul>

                <h3 className="text-xl font-medium text-foreground dark:text-white mb-2">
                  كيف نستخدمها
                </h3>
                <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2 mb-4">
                  <li>عرض القناة المتصلة في لوحة التحكم.</li>
                  <li>رفع وجدولة الفيديوهات التي تنشئها أنت داخل MaxP.</li>
                  <li>عرض حالة الرفع ورابط الفيديو بعد النشر.</li>
                </ul>

                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  لا نبيع بيانات YouTube ولا نشاركها مع أطراف ثالثة لأغراض إعلانية. نخزن رموز OAuth
                  مشفرة، ونحتفظ بها فقط طالما بقيت القناة مربوطة بالمنصة.
                </p>

                <h3 className="text-xl font-medium text-foreground dark:text-white mb-2">
                  ربط Gmail
                </h3>
                <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2 mb-4">
                  <li>عند ربط Gmail نطلب صلاحية إرسال الرسائل فقط (gmail.send). لا نقرأ بريدك ولا نعدّله ولا نحذف منه.</li>
                  <li>نحفظ عنوان Gmail الذي ربطته، ورمز OAuth مشفرًا.</li>
                  <li>نستخدمها لإرسال الرسائل التي تطلبها من المساعد داخل MaxP، ولا تُرسل أي رسالة قبل موافقتك عليها.</li>
                  <li>يبقى نص الرسالة التي أرسلتها ضمن محادثتك في MaxP.</li>
                </ul>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  لا نبيع بيانات حسابات Google، ولا نستخدمها في الإعلانات، ولا في تدريب نماذج الذكاء الاصطناعي.
                  ويلتزم MaxP بسياسة
                  <a
                    href="https://developers.google.com/terms/api-services-user-data-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-info underline mx-1"
                  >
                    Google API Services User Data Policy
                  </a>
                  بما فيها متطلبات الاستخدام المحدود.
                </p>
                <p dir="ltr" lang="en" className="text-start text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  MaxP&apos;s use and transfer to any other app of information received from Google APIs will adhere to the
                  Google API Services User Data Policy, including the Limited Use requirements. For Gmail, MaxP requests
                  only permission to send email (gmail.send) and never reads the mailbox.
                </p>

                <h3 className="text-xl font-medium text-foreground dark:text-white mb-2">
                  الحذف وسحب الوصول
                </h3>
                <ul className="list-disc list-inside text-foreground dark:text-gray-300 space-y-2 mb-4">
                  <li>يمكنك فصل قناة YouTube من إعدادات YouTube داخل MaxP في أي وقت.</li>
                  <li>
                    ويمكنك فصل Gmail من
                    <a href="/connect/gmail" className="text-info underline mx-1">صفحة ربط Gmail</a>
                    ، ونحذف رمز OAuth وقتها مباشرة.
                  </li>
                  <li>
                    أو سحب وصول MaxP من
                    <a
                      href="https://myaccount.google.com/permissions"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-info underline mx-1"
                    >
                      Google Account Permissions
                    </a>
                    .
                  </li>
                  <li>
                    لطلب حذف كل البيانات المرتبطة بحسابك، راجع
                    <a href="/data-deletion" className="text-info underline mx-1">صفحة حذف البيانات</a>
                    أو راسلنا على support@maxp.online وسيتم تأكيد الحذف خلال 48 ساعة.
                  </li>
                </ul>
              </section>

              <section className="mb-8">
                <h2 className="text-2xl font-semibold text-foreground dark:text-white mb-4">
                  12. تعليمات حذف بيانات المستخدم (User Data Deletion)
                </h2>
                <p className="text-foreground dark:text-gray-300 leading-relaxed mb-4">
                  وفقاً لسياسة منصة فيسبوك (Meta Platform Policy)، يمكنك طلب حذف بياناتك أو إلغاء ربط حسابك في أي وقت:
                </p>
                <div className="bg-muted dark:bg-gray-700 p-4 rounded-lg text-sm space-y-2">
                  <p>
                    1. لإلغاء ربط التطبيق من فيسبوك: انتقل إلى حسابك على فيسبوك &gt; الإعدادات والخصوصية &gt; الإعدادات &gt; التطبيقات والمواقع الإلكترونية &gt; اختر MaxP واضغط إزالة (Remove).
                  </p>
                  <p>
                    2. لطلب حذف كافة السجلات والبيانات المخزنة لدينا نهائياً: يرجى زيارة صفحة <a href="/data-deletion" className="text-info dark:text-info underline">تعليمات حذف البيانات</a> أو مراسلتنا عبر البريد الإلكتروني support@maxp.online وسيتم تأكيد الحذف خلال 48 ساعة.
                  </p>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PrivacyPolicy;
