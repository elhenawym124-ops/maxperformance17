const $ = (id) => document.getElementById(id);

function setStatus(text, ok) {
  const el = $('status');
  el.textContent = text;
  el.className = `status ${ok ? 'ok' : 'err'}`;
}

function toggleFields() {
  $('adFields').style.display = $('mode').value === 'swipe_ad' ? 'block' : 'none';
}

async function readActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return null;
  try {
    const resp = await chrome.tabs.sendMessage(tab.id, { type: 'MAXP_EXTRACT_CURRENT' });
    if (resp) return resp;
  } catch {
    // Fallback for arbitrary Egyptian competitor websites without content_script
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({
        mode: 'page_capture',
        url: window.location.href,
        title: document.title || '',
        text: (document.body?.innerText || '').slice(0, 15000),
      }),
    });
    return result;
  }
  return null;
}

let lastCapture = null;

async function populateFromTab() {
  try {
    lastCapture = await readActiveTab();
    if (!lastCapture) return;
    if (lastCapture.mode === 'page_capture') {
      $('mode').value = 'page_capture';
      if (!$('competitorName').value) $('competitorName').value = lastCapture.title || '';
    } else {
      $('mode').value = 'swipe_ad';
      if (lastCapture.competitorName) $('competitorName').value = lastCapture.competitorName;
      if (lastCapture.headline) $('headline').value = lastCapture.headline;
      if (lastCapture.copy) $('copy').value = lastCapture.copy;
      if (lastCapture.creativeUrl) $('creativeUrl').value = lastCapture.creativeUrl;
      if (lastCapture.destinationUrl) $('destinationUrl').value = lastCapture.destinationUrl;
    }
    toggleFields();
  } catch (err) {
    setStatus(`تعذر قراءة الصفحة: ${err.message}`, false);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const stored = await chrome.storage.local.get(['maxpApiBase', 'maxpToken']);
  if (stored.maxpApiBase) $('apiBase').value = stored.maxpApiBase;
  if (stored.maxpToken) $('token').value = stored.maxpToken;
  $('mode').addEventListener('change', toggleFields);
  $('refreshBtn').addEventListener('click', populateFromTab);
  await populateFromTab();
});

$('sendBtn').addEventListener('click', async () => {
  const apiBase = $('apiBase').value.trim().replace(/\/+$/, '');
  const token = $('token').value.trim();
  const mode = $('mode').value;
  const target = $('competitorName').value.trim();

  if (!token) return setStatus('يرجى إدخال Bearer Token لحسابك في MaxP أولاً.', false);
  if (!target) return setStatus('يرجى إدخال اسم المنافس أو Competitor ID.', false);

  await chrome.storage.local.set({ maxpApiBase: apiBase, maxpToken: token });
  $('sendBtn').disabled = true;

  try {
    let endpoint = `${apiBase}/swipe-ingest`;
    let body = {};

    if (mode === 'swipe_ad') {
      const looksLikeId = /^c[a-z0-9]{15,}$/i.test(target);
      body = {
        ...(looksLikeId ? { competitorId: target } : { competitorName: target }),
        platform: lastCapture?.platform || 'facebook',
        adId: lastCapture?.adId || undefined,
        headline: $('headline').value.trim(),
        copy: $('copy').value.trim(),
        creativeUrl: $('creativeUrl').value.trim() || undefined,
        destinationUrl: $('destinationUrl').value.trim() || undefined,
        snapshotUrl: lastCapture?.snapshotUrl || undefined,
        videoUrl: lastCapture?.videoUrl || undefined,
        source: 'chrome_extension',
      };
    } else {
      if (!/^c[a-z0-9]{15,}$/i.test(target)) {
        throw new Error('لالتقاط صفحة Geo-IP يرجى إدخال Competitor ID المسجل في MaxP.');
      }
      endpoint = `${apiBase}/${encodeURIComponent(target)}/capture-page`;
      body = {
        url: lastCapture?.url || '',
        title: lastCapture?.title || '',
        text: lastCapture?.text || '',
        source: 'chrome_extension',
      };
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    setStatus(
      mode === 'swipe_ad'
        ? `تم حفظ الإعلان وأرشفة الميديا في Swipe File لـ ${data.competitorName || target} بنجاح!`
        : `تم التقاط الصفحة من جهازك بنجاح (${data.status} · ${data.linesCaptured} سطر).`,
      true
    );
  } catch (err) {
    setStatus(`فشل الإرسال: ${err.message}`, false);
  } finally {
    $('sendBtn').disabled = false;
  }
});
