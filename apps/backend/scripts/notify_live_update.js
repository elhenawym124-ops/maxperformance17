#!/usr/bin/env node
/**
 * Sends the Telegram admin chat what just went live on maxp.online and who made it.
 * Run by scripts/deploy-remote.sh after the health checks pass.
 *
 *   node scripts/notify_live_update.js <previousSha> <liveSha> [--dry]
 *
 * .last_notified_sha moves only after Telegram accepts the message, so updates from
 * a deploy whose message failed are included in the next one.
 */
const fs = require('fs');
const path = require('path');

const REPO = 'elhenawym124-ops/maxperformance17';
const STATE_FILE = path.join(__dirname, '..', '.last_notified_sha');
const MAX_LENGTH = 4000; // Telegram rejects messages over 4096 characters

function buildMessage(commits, url) {
    const byAuthor = new Map();
    for (const { commit, parents } of commits) {
        if (parents.length > 1) continue; // "Merge main into dev" carries no change of its own
        const author = commit.author.name;
        if (!byAuthor.has(author)) byAuthor.set(author, []);
        byAuthor.get(author).push(commit.message.split('\n')[0]);
    }
    if (byAuthor.size === 0) return null;

    const count = [...byAuthor.values()].reduce((sum, list) => sum + list.length, 0);
    const footer = `\n\nالتفاصيل: ${url}`;
    let body = `تحديث جديد على maxp.online\nعدد التعديلات: ${count}`;
    for (const [author, subjects] of byAuthor) {
        body += `\n\n👤 ${author} (${subjects.length})\n${subjects.map((s) => `• ${s}`).join('\n')}`;
    }
    if (body.length + footer.length > MAX_LENGTH) {
        body = `${body.slice(0, MAX_LENGTH - footer.length - 2)}\n…`;
    }
    return body + footer;
}

async function request(url, options) {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000), ...options });
    const body = await response.json();
    // Never print the URL: the Telegram one contains the bot token.
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${body.description || body.message}`);
    return body;
}

async function main([fallbackSha, liveSha, flag]) {
    const saved = fs.existsSync(STATE_FILE) ? fs.readFileSync(STATE_FILE, 'utf8').trim() : '';
    const previousSha = saved || fallbackSha;
    if (!previousSha || !liveSha || previousSha === liveSha) {
        console.log('[LIVE-UPDATE] Nothing new to announce.');
        return;
    }

    const range = `${previousSha}...${liveSha}`;
    const { commits } = await request(`https://api.github.com/repos/${REPO}/compare/${range}`, {
        headers: { 'User-Agent': 'maxp-deploy' },
    });
    const text = buildMessage(commits, `https://github.com/${REPO}/compare/${range}`);
    if (flag === '--dry') {
        console.log(text);
        return;
    }

    if (text) {
        require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
        const { botToken, chatIds } = require('../services/telegramAlertService');
        if (!botToken || !chatIds.length) {
            console.warn('⚠️ [LIVE-UPDATE] Not sent: set TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID in the backend .env.');
            return;
        }
        for (const chatId of chatIds) {
            await request(`https://api.telegram.org/bot${botToken}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
            });
        }
        console.log(`✅ [LIVE-UPDATE] Sent to ${chatIds.length} Telegram chat(s).`);
    }
    fs.writeFileSync(STATE_FILE, liveSha);
}

if (require.main === module) {
    main(process.argv.slice(2)).catch((error) => {
        console.error(`⚠️ [LIVE-UPDATE] Not sent: ${error.message}`);
        process.exitCode = 1;
    });
}

module.exports = { buildMessage, main, STATE_FILE };
