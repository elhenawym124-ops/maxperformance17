// What both phone scripts need: adb, screenshots, Android's own questions, and a report with one line per step.
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '../..');
const SITE = 'http://localhost:4793';
const phone = { app: '', report: 'report.md', prefix: '' };
const OUT = path.join(root, 'emulator-report');
const accounts = JSON.parse(fs.readFileSync(path.join(os.tmpdir(), 'e2e-accounts.json')));
fs.mkdirSync(OUT, { recursive: true });
const report = [];
const note = (line) => {
  console.log(line);
  report.push(line);
  fs.writeFileSync(path.join(OUT, phone.report), report.join('\n\n'));
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const adb = (...args) => spawnSync('adb', args, { encoding: 'utf8', maxBuffer: 64e6 }).stdout || '';
const shell = (command) => adb('shell', command);
let shots = 0;
const shot = (name) => {
  const file = `${phone.prefix}${String(++shots).padStart(2, '0')}-${name}.png`;
  fs.writeFileSync(path.join(OUT, file), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 }));
};
const front = () => (shell('dumpsys activity activities').match(/(?:mResumedActivity|topResumedActivity)[^\n]*? ([\w.]+\/[\w.$]+)/) || [])[1] || '';

const dump = () => {
  shell('uiautomator dump /sdcard/ui.xml');
  return [...shell('cat /sdcard/ui.xml').matchAll(/<node [^>]*>/g)].map(([node]) => {
    const get = (key) => (node.match(new RegExp(` ${key}="([^"]*)"`)) || [])[1] || '';
    const [x1, y1, x2, y2] = (get('bounds').match(/\d+/g) || [0, 0, 0, 0]).map(Number);
    return { text: get('text') || get('content-desc'), id: get('resource-id'), pkg: get('package'), x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  });
};
const tapNode = (node) => shell(`input tap ${node.x} ${node.y}`);

// Answers whatever Android puts over the app, and keeps a list of what a new employee has to go through.
const asked = [];
const ALLOW = /permission_allow_(foreground_only_)?button$|^android:id\/button1$/;
async function answerSystem(seconds, label, calm = 3) {
  let quiet = 0;
  for (const end = Date.now() + seconds * 1000; Date.now() < end && quiet < calm; ) {
    const top = front();
    if (!top || top.startsWith(`${phone.app}/`) || top.includes('dialer')) {
      quiet++;
      await sleep(1500);
      continue;
    }
    quiet = 0;
    const nodes = dump();
    const words = nodes.map((node) => node.text).filter(Boolean).join(' / ').slice(0, 160);
    const allow = nodes.find((node) => ALLOW.test(node.id));
    if (!asked.some((entry) => entry.words === words)) {
      asked.push({ words, top, label });
      shot(`${label}-system-${asked.length}`);
    }
    if (allow) tapNode(allow);
    else shell('input keyevent KEYCODE_BACK');
    await sleep(1500);
  }
}

const results = [];
async function step(name, work) {
  try {
    await answerSystem(20, 'between steps', 1);
    const detail = await work();
    results.push([name, true, detail || '']);
    note(`PASS ${name}${detail ? ` (${detail})` : ''}`);
  } catch (error) {
    results.push([name, false, error.message]);
    shot(`failed-${results.length}`);
    note(`FAIL ${name}: ${String(error.message).trim().replace(/\s+/g, ' ').slice(0, 300)} | on screen: ${front()}`);
  }
}
const expect = (value, message) => {
  if (!value) throw new Error(message);
};
async function until(check, seconds, message) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(1000)) {
    const value = await check();
    if (value) return value;
  }
  throw new Error(message);
}

const api = async (method, url, token, body) => {
  const answer = await fetch(`${SITE}/api/v1${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return answer.json();
};
module.exports = { phone, root, OUT, SITE, accounts, note, sleep, adb, shell, shot, front, asked, answerSystem, results, step, expect, until, api };
