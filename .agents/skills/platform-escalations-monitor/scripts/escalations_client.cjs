#!/usr/bin/env node
/**
 * MaxP Platform Escalations Monitor Client
 * Interacts with https://maxp.online/api/v1/admin-api/platform-escalations
 */

const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, '..', '.key.json');
const DEFAULT_BASE_URL =
  process.env.MAXP_ESCALATIONS_API_URL || 'https://maxp.online/api/v1/admin-api/platform-escalations';
const ACTIONABLE_STATUSES = new Set(['submitted', 'triaging', 'confirmed_for_devs']);

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) || {};
  } catch {
    return {};
  }
}

function getKey() {
  if (process.env.MAXP_ESCALATIONS_API_KEY) {
    return process.env.MAXP_ESCALATIONS_API_KEY.trim();
  }
  const cfg = loadConfig();
  return cfg.apiKey ? String(cfg.apiKey).trim() : null;
}

function saveKey(apiKey, baseUrl = DEFAULT_BASE_URL) {
  const payload = {
    apiKey: String(apiKey || '').trim(),
    baseUrl: String(baseUrl || DEFAULT_BASE_URL).trim(),
    savedAt: new Date().toISOString(),
  };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(payload, null, 2), 'utf8');
  console.log('API key saved to:', CONFIG_PATH);
}

async function apiRequest(pathname = '', options = {}, overrideKey = null) {
  const key = overrideKey || getKey();
  if (!key) {
    throw new Error('No API key set. Run `save-key <apiKey>` or set MAXP_ESCALATIONS_API_KEY.');
  }

  const cfg = loadConfig();
  const baseUrl = (!overrideKey && cfg.baseUrl) ? String(cfg.baseUrl) : DEFAULT_BASE_URL;
  const suffix = pathname ? (pathname.startsWith('/') || pathname.startsWith('?') ? pathname : `/${pathname}`) : '';
  const url = `${baseUrl.replace(/\/+$/, '')}${suffix}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      'x-api-key': key,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    const errMsg = json?.message || json?.error || `HTTP ${res.status}`;
    const err = new Error(`API ${res.status}: ${errMsg}`);
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (const arg of args) {
    if (arg.startsWith('--')) {
      const [k, ...rest] = arg.slice(2).split('=');
      flags[k] = rest.length > 0 ? rest.join('=') : true;
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

async function cmdList(args) {
  const { flags } = parseFlags(args);
  const qs = new URLSearchParams();
  if (flags.status && !flags.actionable) qs.set('status', String(flags.status));
  if (flags.category) qs.set('category', String(flags.category));
  if (flags.search) qs.set('search', String(flags.search));
  if (flags.grouped) qs.set('grouped', 'true');
  qs.set('limit', String(flags.limit || 50));

  const query = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiRequest(query);
  const data = res?.data || {};
  let items = Array.isArray(data.items) ? data.items : [];
  if (flags.actionable) {
    items = items.filter((item) => ACTIONABLE_STATUSES.has(item.status));
  }

  console.log(JSON.stringify({
    count: items.length,
    summary: data.summary || null,
    grouped: data.grouped || [],
    items,
  }, null, 2));
}

async function main() {
  const [, , cmd, ...rest] = process.argv;
  try {
    if (cmd === 'save-key') {
      if (!rest[0]) throw new Error('Usage: save-key <apiKey> [baseUrl]');
      saveKey(rest[0], rest[1] || DEFAULT_BASE_URL);
      return;
    }
    if (cmd === 'test-key') {
      const res = await apiRequest('?limit=1', {}, rest[0] || null);
      console.log('KEY_OK', JSON.stringify(res?.data?.summary || {}));
      return;
    }
    if (cmd === 'list') {
      await cmdList(rest);
      return;
    }
    if (cmd === 'get') {
      if (!rest[0]) throw new Error('Usage: get <escalation_id>');
      const res = await apiRequest(`/${encodeURIComponent(rest[0])}`);
      console.log(JSON.stringify(res?.data || res, null, 2));
      return;
    }
    if (cmd === 'triage') {
      if (!rest[0]) throw new Error('Usage: triage <escalation_id>');
      const res = await apiRequest(`/${encodeURIComponent(rest[0])}/triage`, { method: 'POST', body: '{}' });
      console.log(JSON.stringify(res?.data || res, null, 2));
      return;
    }
    if (cmd === 'decide') {
      const [id, status, ...replyParts] = rest;
      if (!id || !status) throw new Error('Usage: decide <escalation_id> <status> "<reply>"');
      const reply = replyParts.join(' ').trim();
      const body = { status };
      if (reply) body.platform_reply = reply;
      const res = await apiRequest(`/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      console.log(JSON.stringify(res?.data || res, null, 2));
      return;
    }
    console.error('Commands: save-key | test-key | list [--actionable] [--grouped] | get <id> | triage <id> | decide <id> <status> "<reply>"');
    process.exitCode = 1;
  } catch (err) {
    console.error('ERROR:', err.message);
    process.exitCode = 1;
  }
}

main();
