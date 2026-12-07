'use strict';

const { getSharedPrismaClientAsync, executeWithRetry } = require('../sharedDatabase');

const getEmailService = () => {
  try {
    return require('../email/EmailService');
  } catch {
    return null;
  }
};

const escapeHtml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const runQuery = (operation) =>
  executeWithRetry(async () => {
    const prisma = await getSharedPrismaClientAsync();
    return operation(prisma);
  });

const resolveDeveloperRecipient = async (developerUserId) => {
  const id = String(developerUserId || '').trim();
  if (!id) return null;
  try {
    const [user, profile] = await Promise.all([
      runQuery((prisma) =>
        prisma.user.findUnique({
          where: { id },
          select: { id: true, email: true, firstName: true },
        }),
      ),
      runQuery((prisma) =>
        prisma.themeDeveloper.findUnique({
          where: { userId: id },
          select: { displayName: true, supportEmail: true, slug: true },
        }),
      ),
    ]);
    const email = String(user?.email || profile?.supportEmail || '').trim();
    if (!email) return null;
    return {
      email,
      displayName: profile?.displayName || user?.firstName || 'المطوّر',
      slug: profile?.slug || '',
    };
  } catch {
    return null;
  }
};

const wrapEmailShell = ({ title, subtitle = '', bodyHtml, ctaUrl = '', ctaLabel = '' }) => `
  <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
    <div style="background: #0f3d3e; padding: 24px; color: #ffffff;">
      <div style="font-size: 12px; opacity: 0.75;">MaxP Theme Partners</div>
      <h2 style="margin: 6px 0 0 0; font-size: 18px;">${escapeHtml(title)}</h2>
      ${subtitle ? `<p style="margin: 6px 0 0 0; font-size: 13px; opacity: 0.85;">${escapeHtml(subtitle)}</p>` : ''}
    </div>
    <div style="padding: 24px; background: #ffffff; color: #111827; font-size: 14px; line-height: 1.7;">
      ${bodyHtml}
      ${
        ctaUrl && ctaLabel
          ? `<div style="margin-top: 20px;"><a href="${escapeHtml(ctaUrl)}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: bold; font-size: 13px;">${escapeHtml(ctaLabel)}</a></div>`
          : ''
      }
    </div>
  </div>
`;

const DECISION_LABELS = {
  APPROVED: 'تم اعتماد القالب مبدئياً وجاهز للنشر',
  PUBLISHED: 'تم نشر القالب في السوق العام',
  CHANGES_REQUESTED: 'مطلوب تعديلات على القالب قبل النشر',
  REJECTED: 'تم رفض إصدار القالب',
  YANKED: 'تم إيقاف نشر القالب وسحبه من المتجر',
};

const notifyDeveloperStatus = async ({ developerUserId, displayName = '', status, supportEmail = '' }) => {
  try {
    const recipient = await resolveDeveloperRecipient(developerUserId);
    const to = recipient?.email || String(supportEmail || '').trim();
    if (!to) return { success: false, reason: 'no_recipient' };
    const isApproved = status === 'ACTIVE';
    const subject = isApproved
      ? 'تم تفعيل حسابك كمطوّر معتمد في MaxP'
      : 'تحديث حالة حساب المطور في MaxP';
    const bodyHtml = isApproved
      ? `<p>مرحباً ${escapeHtml(displayName || recipient?.displayName)}،</p><p>يسعدنا إبلاغك بأن حسابك في بوابة مطوري القوالب قد تم تفعيله بنجاح. يمكنك الآن رفع القوالب وتقديمها للمراجعة.</p>`
      : `<p>مرحباً ${escapeHtml(displayName || recipient?.displayName)}،</p><p>تم تحديث حالة حساب المطور الخاصة بك إلى: <strong>${escapeHtml(status)}</strong>.</p>`;
    const emailService = getEmailService();
    if (!emailService?.sendHtmlEmail) return { success: false, reason: 'email_service_unavailable' };
    return await emailService.sendHtmlEmail({
      to,
      subject,
      html: wrapEmailShell({
        title: subject,
        bodyHtml,
        ctaUrl: 'https://developer.maxp.online',
        ctaLabel: 'افتح بوابة المطورين',
      }),
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
};

const notifyReleaseDecision = async ({ slug, version, status, reviewNotes = '', developerId = '' }) => {
  try {
    const recipient = await resolveDeveloperRecipient(developerId);
    if (!recipient?.email) return { success: false, reason: 'no_recipient' };
    const decisionTitle = DECISION_LABELS[status] || `تحديث حالة القالب (${status})`;
    const bodyHtml = `
      <p>مرحباً ${escapeHtml(recipient.displayName)}،</p>
      <p>تم تحديث حالة الإصدار <strong dir="ltr">${escapeHtml(slug)} v${escapeHtml(version)}</strong>:</p>
      <p style="background: #f3f4f6; padding: 12px; border-radius: 8px;"><strong>${escapeHtml(decisionTitle)}</strong></p>
      ${reviewNotes ? `<p><strong>ملاحظات المراجع:</strong><br/>${escapeHtml(reviewNotes)}</p>` : ''}
    `;
    const publicUrl = status === 'PUBLISHED'
      ? `https://maxp.online/themes/${encodeURIComponent(slug)}`
      : 'https://developer.maxp.online/developer/themes';
    const emailService = getEmailService();
    if (!emailService?.sendHtmlEmail) return { success: false, reason: 'email_service_unavailable' };
    return await emailService.sendHtmlEmail({
      to: recipient.email,
      subject: `${decisionTitle}: ${slug} v${version}`,
      html: wrapEmailShell({
        title: decisionTitle,
        subtitle: `${slug} v${version}`,
        bodyHtml,
        ctaUrl: publicUrl,
        ctaLabel: status === 'PUBLISHED' ? 'عرض القالب في المتجر' : 'إدارة القوالب',
      }),
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
};

const notifyNewReview = async ({ slug, review }) => {
  try {
    const ownerRelease = await runQuery((prisma) =>
      prisma.themeRelease.findFirst({
        where: { slug: String(slug || '').trim(), developerId: { not: null } },
        select: { developerId: true },
        orderBy: { createdAt: 'desc' },
      }),
    );
    if (!ownerRelease?.developerId) return { success: false, reason: 'no_developer' };
    const recipient = await resolveDeveloperRecipient(ownerRelease.developerId);
    if (!recipient?.email) return { success: false, reason: 'no_recipient' };

    const bodyHtml = `
      <p>مرحباً ${escapeHtml(recipient.displayName)}،</p>
      <p>أضاف متجر <strong>${escapeHtml(review?.companyName || 'تاجر')}</strong> تقييماً جديداً لقالبك <strong dir="ltr">${escapeHtml(slug)}</strong>:</p>
      <div style="background: #f9fafb; border: 1px solid #e5e7eb; padding: 14px; border-radius: 8px;">
        <div><strong>التقييم:</strong> ${escapeHtml(review?.rating)} / 5 ★</div>
        ${review?.title ? `<div style="margin-top: 6px;"><strong>${escapeHtml(review.title)}</strong></div>` : ''}
        ${review?.body ? `<p style="margin: 6px 0 0 0;">${escapeHtml(review.body)}</p>` : ''}
      </div>
      <p>يمكنك الرد رسمياً على هذا التقييم مباشرة من لوحة قوالبك.</p>
    `;
    const emailService = getEmailService();
    if (!emailService?.sendHtmlEmail) return { success: false, reason: 'email_service_unavailable' };
    return await emailService.sendHtmlEmail({
      to: recipient.email,
      subject: `تقييم جديد (${review?.rating}/5) على قالب ${slug}`,
      html: wrapEmailShell({
        title: 'تقييم جديد من تاجر',
        subtitle: slug,
        bodyHtml,
        ctaUrl: 'https://developer.maxp.online/developer/themes',
        ctaLabel: 'الرد على التقييم',
      }),
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
};

const notifySupportTicket = async ({ developer, ticket }) => {
  try {
    const recipient = await resolveDeveloperRecipient(developer?.userId);
    const to = String(developer?.supportEmail || recipient?.email || '').trim();
    if (!to) return { success: false, reason: 'no_recipient' };
    const bodyHtml = `
      <p>مرحباً ${escapeHtml(developer?.displayName || recipient?.displayName)}،</p>
      <p>وصلتك تذكرة دعم جديدة بخصوص القالب <strong dir="ltr">${escapeHtml(ticket?.slug)}</strong>:</p>
      <div style="background: #f9fafb; border: 1px solid #e5e7eb; padding: 14px; border-radius: 8px;">
        <div><strong>من:</strong> ${escapeHtml(ticket?.requesterName)} (${escapeHtml(ticket?.requesterEmail)})</div>
        ${ticket?.storeName ? `<div><strong>المتجر:</strong> ${escapeHtml(ticket.storeName)}</div>` : ''}
        <div style="margin-top: 8px;"><strong>الموضوع:</strong> ${escapeHtml(ticket?.subject)}</div>
        <p style="margin: 8px 0 0 0;">${escapeHtml(ticket?.message)}</p>
      </div>
    `;
    const emailService = getEmailService();
    if (!emailService?.sendHtmlEmail) return { success: false, reason: 'email_service_unavailable' };
    return await emailService.sendHtmlEmail({
      to,
      replyTo: ticket?.requesterEmail || '',
      subject: `[دعم القوالب] ${ticket?.subject || ticket?.slug}`,
      html: wrapEmailShell({
        title: 'تذكرة دعم جديدة من تاجر',
        subtitle: ticket?.slug,
        bodyHtml,
        ctaUrl: 'https://developer.maxp.online/developer/themes',
        ctaLabel: 'الرد من لوحة المطور',
      }),
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
};

const notifyTicketReply = async ({ ticket, developerName, replyBody }) => {
  try {
    const to = String(ticket?.requesterEmail || '').trim();
    if (!to) return { success: false, reason: 'no_recipient' };
    const bodyHtml = `
      <p>مرحباً ${escapeHtml(ticket?.requesterName || '')}،</p>
      <p>ردّ مطوّر القالب <strong>${escapeHtml(developerName || 'مطوّر القالب')}</strong> على استفسارك بخصوص <strong dir="ltr">${escapeHtml(ticket?.slug)}</strong>:</p>
      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 14px; border-radius: 8px;">
        ${escapeHtml(replyBody)}
      </div>
    `;
    const emailService = getEmailService();
    if (!emailService?.sendHtmlEmail) return { success: false, reason: 'email_service_unavailable' };
    return await emailService.sendHtmlEmail({
      to,
      subject: `رد مطوّر القالب على تذكرتك: ${ticket?.subject || ticket?.slug}`,
      html: wrapEmailShell({
        title: 'رد جديد على تذكرة الدعم',
        subtitle: ticket?.slug,
        bodyHtml,
        ctaUrl: `https://maxp.online/themes/${encodeURIComponent(ticket?.slug || '')}`,
        ctaLabel: 'العودة لصفحة القالب',
      }),
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
};

const notifyPayoutUpdate = async ({ developerUserId, payoutRequest }) => {
  try {
    const recipient = await resolveDeveloperRecipient(developerUserId);
    if (!recipient?.email) return { success: false, reason: 'no_recipient' };
    const statusLabelMap = {
      APPROVED: 'تم اعتماد طلب السحب وجاري تجهيز التحويل',
      PAID: 'تم تحويل مبلغ الأرباح بنجاح',
      REJECTED: 'تم رفض طلب السحب',
    };
    const statusTitle = statusLabelMap[payoutRequest?.status] || `تحديث طلب السحب (${payoutRequest?.status})`;
    const bodyHtml = `
      <p>مرحباً ${escapeHtml(recipient.displayName)}،</p>
      <p><strong>${escapeHtml(statusTitle)}</strong></p>
      <div style="background: #f9fafb; border: 1px solid #e5e7eb; padding: 14px; border-radius: 8px;">
        <div><strong>رقم الطلب:</strong> <span dir="ltr">${escapeHtml(payoutRequest?.id)}</span></div>
        <div><strong>المبلغ:</strong> ${escapeHtml(payoutRequest?.amount)} ${escapeHtml(payoutRequest?.currency || 'EGP')}</div>
        ${payoutRequest?.transferReference ? `<div><strong>مرجع التحويل:</strong> <span dir="ltr">${escapeHtml(payoutRequest.transferReference)}</span></div>` : ''}
        ${payoutRequest?.adminNotes ? `<div><strong>ملاحظة المالية:</strong> ${escapeHtml(payoutRequest.adminNotes)}</div>` : ''}
      </div>
    `;
    const emailService = getEmailService();
    if (!emailService?.sendHtmlEmail) return { success: false, reason: 'email_service_unavailable' };
    return await emailService.sendHtmlEmail({
      to: recipient.email,
      subject: `${statusTitle} (${payoutRequest?.amount} EGP)`,
      html: wrapEmailShell({
        title: statusTitle,
        subtitle: payoutRequest?.id,
        bodyHtml,
        ctaUrl: 'https://developer.maxp.online/developer/payouts',
        ctaLabel: 'عرض سجل الأرباح والفواتير',
      }),
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
};

module.exports = {
  notifyDeveloperStatus,
  notifyReleaseDecision,
  notifyNewReview,
  notifySupportTicket,
  notifyTicketReply,
  notifyPayoutUpdate,
};
