# YouTube API Services — Audit & Quota Extension Pack

**Prepared:** 2026-12-09
**Project:** MaxP Social — `maxp-social-516522`
**Project number:** `914967900028`
**OAuth client ID:** `914967900028-pchrd48ra8nvorl3julte2h1smpnn87f.apps.googleusercontent.com`
**App name:** MaxP Social
**Website:** https://maxp.online
**Privacy Policy:** https://maxp.online/privacy
**Terms of Service:** https://maxp.online/terms
**Data Deletion:** https://maxp.online/data-deletion

---

## 1) Current Google status (verified)

| Item | Status |
|---|---|
| OAuth branding verification | ✅ Verified |
| OAuth data access verification (`youtube.readonly` + `youtube.upload`) | ✅ Verified |
| Publishing status | ✅ In production |
| Unverified-app screen | ✅ Removed |
| 100-user OAuth cap | ✅ Not applicable to approved scopes |
| YouTube API compliance audit | ✅ Submitted 2026-12-09 (confirmation screenshot 07) |
| Default `videos.insert` bucket | 100 uploads/day (shared by all platform users) |

---

## 2) Why the audit / quota extension is needed

MaxP Social is a multi-tenant social publishing platform. Each company connects its own YouTube channel and schedules its own videos. All companies that use the MaxP-owned OAuth app share the same Google Cloud project, so they also share the default `videos.insert` bucket of **100 uploads/day**.

Projected volume:

| Metric | Value |
|---|---:|
| Target clients (12 months) | 1,000 |
| Average uploads per client | 3 / week |
| Average daily uploads | ~430 |
| Peak daily uploads | ~600 |
| Requested `videos.insert` quota | **1,000 / day** (buffer included) |
| Other endpoints | `videos.list` + `channels.list` (1 unit each) |

Without an extension, only the first ~100 uploads in a PT day succeed; the rest wait for the next PT reset.

---

## 3) Form answers (ready to paste)

### Reason for request
> Complete a compliance audit to request additional quota.

### Organisation
- **Legal name:** `[NEEDS CONFIRMATION — exact legal entity name]`
- **Trading / brand name:** MaxP / MaxP Social
- **Website:** https://maxp.online
- **Business category:** Business / productivity software (SaaS)
- **Organisation size:** `[NEEDS CONFIRMATION]`
- **Primary contact:** Mokhtar Elhenawy — support@maxp.online — +201123087745
- **Technical contact:** Mokhtar Elhenawy — support@maxp.online

### Business model (100–5,000 chars)
> MaxP is a subscription SaaS platform for small and medium businesses, e-commerce stores, and marketing agencies in the MENA region (primarily Egypt and Saudi Arabia). Customers use MaxP to manage orders, customers, conversations, and social media content from one dashboard. MaxP Social is the publishing module: a customer connects their own social accounts (including YouTube), creates a post or schedules a video, and MaxP publishes it through the platform APIs on the customer's behalf. Revenue comes from monthly platform/app subscriptions. We do not sell user data, do not place ads on YouTube content, and do not monetize YouTube data. Each YouTube channel is connected by its owner through Google OAuth, and the customer can disconnect it at any time.

### API client
- **Client name:** MaxP Social
- **Primary access URL:** https://maxp.online
- **Privacy policy URL:** https://maxp.online/privacy
- **Terms of service URL:** https://maxp.online/terms
- **Publicly accessible:** Yes
- **Demo account:** MaxP Audit Demo — https://maxp.online/login
  - Email: `audit@maxp.online`
  - Password: provided separately (local credentials file; not committed)
  - Company: `MaxP Audit Demo` — OWNER role, trial valid until 2027-12-31
  - The YouTube publishing app is installed/ACTIVE; no channel is pre-connected, so the reviewer can connect their own YouTube channel and schedule a test video.

### Use case category
> Video Uploading & Account Management — tools that assist users with video uploads, editing metadata, or managing playlists in bulk.

### OAuth
- **OAuth required:** Yes
- **Scopes:** `https://www.googleapis.com/auth/youtube.readonly`, `https://www.googleapis.com/auth/youtube.upload`
- **Consent flow:** standard Google OAuth; the app shows the connected channel name after consent.

### Endpoints
| Endpoint | Purpose | Requested daily quota |
|---|---|---:|
| `videos.insert` | Upload a video the user explicitly created/scheduled | 1,000 |
| `videos.list` | Read processing status of the uploaded video | (shared 10,000 units) |
| `channels.list` | Read the connected channel's ID/title/avatar for display | (shared 10,000 units) |

No `search.list`, no scraping, no bulk download, no Content ID, no comments, no playlists.

### Detailed justification (ready to paste)
> MaxP Social is an integration platform, not a content network. A customer explicitly connects their own YouTube channel via OAuth, writes a title/description and selects a video file in the MaxP dashboard, then schedules it. At the scheduled time MaxP calls `videos.insert` once for that video. `youtube.readonly` is used only to read the authorized channel's ID, title, and avatar so the dashboard can show which channel is connected and target the upload correctly. `videos.list` is used only to poll the processing status of the video MaxP just uploaded. We do not read or modify any other YouTube data. Tokens are encrypted at rest; customers can disconnect the channel from MaxP or revoke access from their Google Account at any time; deletion requests are handled within 48 hours. The requested 1,000 uploads/day supports ~1,000 clients at 3 uploads/week with headroom for peak days and retries. Companies with higher volume can use their own Google Cloud OAuth app (Bring Your Own App), which has its own quota.

---

## 4) Evidence checklist

| Evidence | Status | Link / note |
|---|---|---|
| OAuth consent screen + both scopes | ✅ | Demo video: https://youtu.be/wUFHMJtNbnA |
| In-app upload + scheduling + published result | ✅ | Same video; published test: https://youtu.be/icc2XB-7gDU |
| Terms with YouTube ToS | ✅ | https://maxp.online/terms (section 12) |
| Privacy policy with YouTube/Google section | ✅ Live | https://maxp.online/privacy (section 11) — screenshot 01 |
| YouTube data deletion instructions | ✅ Live | https://maxp.online/data-deletion (section 3) — screenshot 03 |
| Demo account with full access | ✅ | `audit@maxp.online` / MaxP Audit Demo (password provided separately) |
| Screenshot: OAuth consent + scopes | ✅ | `06-oauth-consent.png` (from the demo video) |
| Screenshot: upload UI + dashboard | ✅ | `04-youtube-dashboard.png` |
| Screenshot: published video on YouTube | ✅ | `05-published-video.png` |
| Screenshots: privacy + terms YouTube sections | ✅ | `01-privacy-youtube.png` / `02-terms-youtube.png` |
| Legal entity details | ⏳ | Awaiting confirmation |
| Audit form submitted | ✅ | Confirmation screenshot `07-audit-submitted.png` |

---

## 7) Screenshot files

All screenshots are in `docs/audit-screenshots/`:

| File | Shows |
|---|---|
| `01-privacy-youtube.png` | Privacy policy section 11 — YouTube/Google API Services, data used, deletion, links |
| `02-terms-youtube.png` | Terms section 12 — YouTube Terms of Service link and acceptance wording |
| `03-deletion-youtube.png` | Data deletion page section 3 — YouTube/Google deletion steps |
| `04-youtube-dashboard.png` | MaxP YouTube dashboard — connected channel, 2 published videos, platform quota 100/100 |
| `05-published-video.png` | YouTube watch page — title, Unlisted, channel, description, video |
| `06-oauth-consent.png` | Google OAuth consent — youtube.readonly + youtube.upload scopes |
| `07-audit-submitted.png` | Google confirmation page — "تم إرسال رسالتك الإلكترونية" |

---

## 8) Submission record

| Item | Value |
|---|---|
| Submitted | 2026-12-09 |
| Form | YouTube API Services — Audit and Quota Extension |
| Confirmation | "تم إرسال رسالتك الإلكترونية" / thank-you page — screenshot `07-audit-submitted.png` |
| Project | 914967900028 (`maxp-social-516522`) |
| Requested quota | 1,000 `videos.insert` / day |
| Signed-in account | `mkhtrlhnw@gmail.com` (Owner + OAuth Config Editor) |
| Current default | 100 uploads/day remains in place until Google approves the extension |
| Next | Google review; reply expected at `support@maxp.online` / the project owner |

---

## 5) Compliance notes

- Data accessed: channel ID, title, avatar; video title/description/tags/privacy/file; OAuth tokens.
- Purpose: display connected channel, upload user-created videos, show processing status.
- Storage: OAuth tokens encrypted (`enc:v1`); video metadata in Postgres; media files on the MaxP server.
- Sharing: no sale, no third-party advertising, no use of YouTube data to train models.
- Revocation: disconnect in MaxP or revoke at https://myaccount.google.com/permissions.
- Deletion: https://maxp.online/data-deletion or support@maxp.online (48 hours).
- Quota rule: do not create multiple Cloud projects to multiply the default quota; own-app mode is only for customers who bring their own Google Cloud project.
- YouTube policies: uploads are user-initiated; no scraping, no misleading metadata, no copyright-infringing content.

---

## 6) Submission steps

1. Confirm legal entity details and create the demo account.
2. Deploy the privacy/deletion updates and capture screenshots.
3. Open https://support.google.com/youtube/contact/yt_api_form.
4. Select “Complete a compliance audit to request additional quota”.
5. Paste the answers above; request **1,000 `videos.insert`/day**.
6. Attach/link the demo video, privacy/terms screenshots, and demo credentials.
7. Submit and track follow-up emails at support@maxp.online / the project owner inbox.
