const MUSIC_USAGE_URL =
  "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en";
const PAID_POLICY_URL =
  "https://www.tiktok.com/legal/page/global/bc-policy/en";

export default function TikTokConsent({ paid }: { paid: boolean }) {
  const linkClass = "text-petrol underline underline-offset-2";
  return (
    <p className="mb-2 text-[11px] text-muted-foreground">
      بالنشر أنت توافق على{" "}
      {paid ? (
        <>
          <a href={PAID_POLICY_URL} target="_blank" rel="noreferrer" className={linkClass}>
            سياسة المحتوى المدفوع
          </a>{" "}
          و<a href={MUSIC_USAGE_URL} target="_blank" rel="noreferrer" className={linkClass}>
            تأكيد استخدام الموسيقى من TikTok
          </a>
        </>
      ) : (
        <a href={MUSIC_USAGE_URL} target="_blank" rel="noreferrer" className={linkClass}>
          تأكيد استخدام الموسيقى من TikTok
        </a>
      )}
    </p>
  );
}
