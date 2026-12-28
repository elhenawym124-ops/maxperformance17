const { Telegraf } = require('telegraf');
const crypto = require('crypto');
const { getSharedPrismaClient, safeQuery } = require('./sharedDatabase');
const socketService = require('./socketService');
const aiSdkClient = require('./aiSdkClient');
const { getEffectiveAiAutoReplySetting } = require('./aiSettingsResolver');
const assistantTelegramLink = require('./assistantTelegramLinkService');
const { decryptBotToken } = require('../utils/telegramTokenCrypto');

function buildWebhookSecret(configId, token) {
    return crypto
        .createHash('sha256')
        .update(`${configId}:${token}`)
        .digest('hex')
        .slice(0, 32);
}

function normalizeBaseUrl(value) {
    return String(value || '').trim().replace(/\/+$/, '');
}

class TelegramBotService {
    constructor() {
        this.bots = new Map();
        // this.prisma = getSharedPrismaClient(); // ❌ Removed to prevent stale client usage
        this.isInitialized = false;
    }

    async initialize() {
        if (this.isInitialized) return;
        try {
            const configs = await safeQuery(async () => {
                const prisma = getSharedPrismaClient();
                if (!prisma || !prisma.telegramConfig) {
                    throw new Error('Prisma client not initialized');
                }
                return await prisma.telegramConfig.findMany({
                    where: { isActive: true, botToken: { not: null } }
                });
            }, 'TelegramBotService');
            console.log(`🤖 [Telegram] Found ${configs.length} active bot configs`);
            for (const config of configs) {
                await this.startBot(config.id, config.companyId, decryptBotToken(config.botToken));
            }
            this.isInitialized = true;
            console.log('✅ [Telegram] Bot Manager initialized');
        } catch (error) {
            console.error('❌ Error initializing Telegram Bot Manager:', error);
        }
    }

    async _setWebhookWithRetry(bot, webhookUrl, maxRetries = 5) {
        for (let attempt = 0; attempt < maxRetries; attempt++) {
            try {
                await bot.telegram.setWebhook(webhookUrl, {
                    allowed_updates: ['message', 'callback_query']
                });
                return;
            } catch (err) {
                if (err?.response?.error_code === 429 && attempt < maxRetries - 1) {
                    const retryAfter = (err.response?.parameters?.retry_after || 2) + 1;
                    const delay = Math.min(retryAfter * 1000, 30000);
                    console.warn(`⚠️ [Telegram] 429 rate limited, retrying in ${delay}ms (attempt ${attempt + 1}/${maxRetries})`);
                    await new Promise(r => setTimeout(r, delay));
                } else {
                    throw err;
                }
            }
        }
    }

    async startBot(configId, companyId, token) {
        if (this.bots.has(configId)) {
            console.log(`⚠️ [Telegram] Bot ${configId} already running. Restarting...`);
            await this.stopBot(configId);
        }
        try {
            const bot = new Telegraf(token);
            bot.use(async (ctx, next) => {
                ctx.companyId = companyId;
                ctx.telegramConfigId = configId;
                await next();
            });
            bot.start((ctx) => this.handleStart(ctx, companyId));
            bot.on('text', (ctx) => this.handleTextMessage(ctx, companyId));
            bot.on('photo', (ctx) => this.handlePhotoMessage(ctx, companyId));
            bot.on('video', (ctx) => this.handleVideoMessage(ctx, companyId));
            bot.on('audio', (ctx) => this.handleAudioMessage(ctx, companyId));
            bot.on('voice', (ctx) => this.handleVoiceMessage(ctx, companyId));
            bot.on('document', (ctx) => this.handleDocumentMessage(ctx, companyId));
            bot.on('location', (ctx) => this.handleLocationMessage(ctx, companyId));
            bot.on('contact', (ctx) => this.handleContactMessage(ctx, companyId));
            bot.on('video_note', (ctx) => this.handleVideoNoteMessage(ctx, companyId));
            this.bots.set(configId, bot);

            const webhookBaseUrl = normalizeBaseUrl(process.env.TELEGRAM_WEBHOOK_BASE_URL || process.env.PUBLIC_API_BASE_URL);
            if (webhookBaseUrl) {
                const secret = buildWebhookSecret(configId, token);
                const webhookUrl = `${webhookBaseUrl}/api/v1/telegram/webhook/${configId}/${secret}`;
                await this._setWebhookWithRetry(bot, webhookUrl);
                console.log(`✅ [Telegram] Bot ${configId} webhook configured`);
            } else if (process.env.TELEGRAM_ENABLE_LONG_POLLING === 'true') {
                bot.launch().then(() => {
                    console.log(`✅ [Telegram] Bot ${configId} launched with long polling`);
                }).catch(err => {
                    console.error(`❌ [Telegram] Failed to launch bot ${configId}:`, err.message);
                });
            } else {
                console.log(`⚠️ [Telegram] Bot ${configId} setup complete (set TELEGRAM_WEBHOOK_BASE_URL to receive updates)`);
            }

            console.log(`✅ [Telegram] Bot ${configId} started`);
        } catch (error) {
            console.error(`❌ [Telegram] Error starting bot ${configId}:`, error);
        }
    }

    getWebhookSecret(configId, token) {
        return buildWebhookSecret(configId, token);
    }

    async handleWebhookUpdate(configId, providedSecret, update) {
        const config = await safeQuery(async () => {
            const prisma = getSharedPrismaClient();
            return await prisma.telegramConfig.findFirst({
                where: {
                    id: configId,
                    type: 'BOT',
                    isActive: true
                }
            });
        }, 'TelegramBotService.webhook');

        if (!config?.botToken) {
            return { success: false, statusCode: 404, error: 'Bot config not found' };
        }

        const plainToken = decryptBotToken(config.botToken);
        const expectedSecret = buildWebhookSecret(config.id, plainToken);
        if (providedSecret !== expectedSecret) {
            return { success: false, statusCode: 401, error: 'Invalid webhook secret' };
        }

        if (!this.bots.has(config.id)) {
            await this.startBot(config.id, config.companyId, plainToken);
        }

        const bot = this.bots.get(config.id);
        if (!bot) {
            return { success: false, statusCode: 503, error: 'Bot is not available' };
        }

        await bot.handleUpdate(update);
        return { success: true };
    }

    async stopBot(configId) {
        const bot = this.bots.get(configId);
        if (bot) {
            try {
                bot.stop();
                this.bots.delete(configId);
                console.log(`✅ [Telegram] Bot ${configId} stopped`);
            } catch (error) {
                console.error(`❌ [Telegram] Error stopping bot ${configId}:`, error);
            }
        }
    }

    async handleStart(ctx, companyId) {
        try {
            const payloadText = ctx.startPayload
                ? `/start ${ctx.startPayload}`
                : (ctx.message?.text || '');
            if (assistantTelegramLink.isLinkPayload(payloadText)) {
                const linked = await assistantTelegramLink.confirm({
                    companyId,
                    configId: ctx.telegramConfigId,
                    telegramId: ctx.from?.id ? String(ctx.from.id) : '',
                    username: ctx.from?.username || null,
                    text: payloadText,
                });
                if (linked) {
                    await ctx.reply(
                        '✅ تم ربط حساب تليجرام الخاص بك بمساعد الشركة بنجاح!\nيمكنك الآن التحدث مباشرة مع مدير الوكالة / المساعد الذكي هنا، وكل الردود خاصة بك وحدك.'
                    );
                } else {
                    await ctx.reply(
                        '⚠️ رابط الربط غير صالح أو انتهت صلاحيته (15 دقيقة). افتح صفحة ربط تليجرام في لوحة MaxP واضغط «ربط تليجرام» من جديد.'
                    );
                }
                return;
            }
        } catch (err) {
            console.error('❌ [Telegram] Error handling /start link payload:', err.message);
        }
        await ctx.reply('مرحباً بك! 👋\nنحن هنا لمساعدتك.');
    }

    async handleTextMessage(ctx, companyId) {
        try {
            const { id, first_name, last_name, username } = ctx.from;
            const text = ctx.message.text;

            // Owner assistant link command (manual paste fallback for `/connect/telegram`)
            if (assistantTelegramLink.isLinkPayload(text)) {
                const linked = await assistantTelegramLink.confirm({
                    companyId,
                    configId: ctx.telegramConfigId,
                    telegramId: id ? String(id) : '',
                    username: username || null,
                    text,
                });
                await ctx.reply(
                    linked
                        ? '✅ تم ربط حساب تليجرام الخاص بك بمساعد الشركة بنجاح! يمكنك التحدث معي مباشرة الآن.'
                        : '⚠️ كود الربط غير صحيح أو منتهي الصلاحية. ولّد كوداً جديداً من صفحة /connect/telegram في MaxP.'
                );
                return;
            }

            // AI handover: a team member answering a pending knowledge question.
            try {
                const { tryCaptureInboundAnswer } = require('./knowledgeAnswerCapture');
                const captured = await tryCaptureInboundAnswer({
                    companyId,
                    text,
                    telegramChatId: ctx.chat?.id ? String(ctx.chat.id) : null,
                    channel: 'TELEGRAM',
                });
                if (captured?.handled) {
                    console.log(`✅ [TG-HANDOVER] handled (${captured.reason || captured.questionCode})`);
                    return;
                }
            } catch (captureErr) {
                console.warn('⚠️ [TG-HANDOVER] answer capture failed:', captureErr.message);
            }

            await this.processMessage(companyId, id.toString(), {
                firstName: first_name || 'User',
                lastName: last_name || '',
                username: username
            }, text, 'TEXT', {
                telegramConfigId: ctx.telegramConfigId,
                telegramChatId: ctx.chat?.id ? String(ctx.chat.id) : undefined,
                telegramMessageId: ctx.message?.message_id
            });
        } catch (error) {
            console.error(`❌ [Telegram] Error handling message:`, error);
        }
    }

    async handlePhotoMessage(ctx, companyId) {
        try {
            const photo = ctx.message.photo[ctx.message.photo.length - 1];
            const fileLink = await ctx.telegram.getFileLink(photo.file_id);
            const text = ctx.message.caption ? `[Photo] ${ctx.message.caption}` : '[Photo]';
            await this.processMessage(companyId, ctx.from.id.toString(), {
                firstName: ctx.from.first_name || 'User',
                lastName: ctx.from.last_name || '',
                username: ctx.from.username
            }, text, 'IMAGE', { fileUrl: fileLink.href, telegramConfigId: ctx.telegramConfigId });
        } catch (error) {
            console.error(`❌ [Telegram] Error handling photo:`, error);
        }
    }

    async handleVideoMessage(ctx, companyId) {
        try {
            const video = ctx.message.video;
            const fileLink = await ctx.telegram.getFileLink(video.file_id);
            const text = ctx.message.caption ? `[Video] ${ctx.message.caption}` : '[Video]';
            await this.processMessage(companyId, ctx.from.id.toString(), {
                firstName: ctx.from.first_name || 'User',
                lastName: ctx.from.last_name || '',
                username: ctx.from.username
            }, text, 'VIDEO', {
                fileUrl: fileLink.href,
                fileName: video.file_name,
                fileSize: video.file_size,
                duration: video.duration,
                telegramConfigId: ctx.telegramConfigId
            });
        } catch (error) {
            console.error(`❌ [Telegram] Error handling video:`, error);
        }
    }

    async handleAudioMessage(ctx, companyId) {
        try {
            const audio = ctx.message.audio;
            const fileLink = await ctx.telegram.getFileLink(audio.file_id);
            const text = ctx.message.caption ? `[Audio] ${ctx.message.caption}` : '[Audio]';
            await this.processMessage(companyId, ctx.from.id.toString(), {
                firstName: ctx.from.first_name || 'User',
                lastName: ctx.from.last_name || '',
                username: ctx.from.username
            }, text, 'AUDIO', {
                fileUrl: fileLink.href,
                fileName: audio.file_name || audio.title,
                fileSize: audio.file_size,
                duration: audio.duration,
                telegramConfigId: ctx.telegramConfigId
            });
        } catch (error) {
            console.error(`❌ [Telegram] Error handling audio:`, error);
        }
    }

    async handleVoiceMessage(ctx, companyId) {
        try {
            const voice = ctx.message.voice;
            const fileLink = await ctx.telegram.getFileLink(voice.file_id);
            await this.processMessage(companyId, ctx.from.id.toString(), {
                firstName: ctx.from.first_name || 'User',
                lastName: ctx.from.last_name || '',
                username: ctx.from.username
            }, '[Voice Message]', 'VOICE', {
                fileUrl: fileLink.href,
                fileSize: voice.file_size,
                duration: voice.duration,
                telegramConfigId: ctx.telegramConfigId
            });
        } catch (error) {
            console.error(`❌ [Telegram] Error handling voice:`, error);
        }
    }

    async handleDocumentMessage(ctx, companyId) {
        try {
            const document = ctx.message.document;
            const fileLink = await ctx.telegram.getFileLink(document.file_id);
            const text = ctx.message.caption ? `[Document] ${ctx.message.caption}` : '[Document]';
            await this.processMessage(companyId, ctx.from.id.toString(), {
                firstName: ctx.from.first_name || 'User',
                lastName: ctx.from.last_name || '',
                username: ctx.from.username
            }, text, 'DOCUMENT', {
                fileUrl: fileLink.href,
                fileName: document.file_name,
                fileSize: document.file_size,
                mimeType: document.mime_type,
                telegramConfigId: ctx.telegramConfigId
            });
        } catch (error) {
            console.error(`❌ [Telegram] Error handling document:`, error);
        }
    }

    async handleLocationMessage(ctx, companyId) {
        try {
            const location = ctx.message.location;
            await this.processMessage(companyId, ctx.from.id.toString(), {
                firstName: ctx.from.first_name || 'User',
                lastName: ctx.from.last_name || '',
                username: ctx.from.username
            }, `[Location] ${location.latitude}, ${location.longitude}`, 'LOCATION', {
                latitude: location.latitude,
                longitude: location.longitude,
                telegramConfigId: ctx.telegramConfigId
            });
        } catch (error) {
            console.error(`❌ [Telegram] Error handling location:`, error);
        }
    }

    async handleContactMessage(ctx, companyId) {
        try {
            const contact = ctx.message.contact;
            await this.processMessage(companyId, ctx.from.id.toString(), {
                firstName: ctx.from.first_name || 'User',
                lastName: ctx.from.last_name || '',
                username: ctx.from.username
            }, `[Contact] ${contact.first_name} ${contact.last_name || ''} - ${contact.phone_number}`, 'CONTACT', {
                firstName: contact.first_name,
                lastName: contact.last_name,
                phoneNumber: contact.phone_number,
                userId: contact.user_id,
                telegramConfigId: ctx.telegramConfigId
            });
        } catch (error) {
            console.error(`❌ [Telegram] Error handling contact:`, error);
        }
    }

    async handleVideoNoteMessage(ctx, companyId) {
        try {
            const videoNote = ctx.message.video_note;
            const fileLink = await ctx.telegram.getFileLink(videoNote.file_id);
            await this.processMessage(companyId, ctx.from.id.toString(), {
                firstName: ctx.from.first_name || 'User',
                lastName: ctx.from.last_name || '',
                username: ctx.from.username
            }, '[Video Note]', 'VIDEO_NOTE', {
                fileUrl: fileLink.href,
                fileSize: videoNote.file_size,
                duration: videoNote.duration,
                length: videoNote.length,
                telegramConfigId: ctx.telegramConfigId
            });
        } catch (error) {
            console.error(`❌ [Telegram] Error handling video note:`, error);
        }
    }

    async processMessage(companyId, telegramId, userData, content, type = 'TEXT', metadata = {}) {
        await safeQuery(async () => {
            const prisma = getSharedPrismaClient();
            // One resolver for every channel: links this Telegram sender to an
            // existing customer (phone match) instead of creating a duplicate,
            // upgrades placeholder names, and never throws on a race.
            const { resolveChannelCustomer } = require('../utils/customerIdentity');
            const identity = await resolveChannelCustomer(prisma, {
                companyId,
                channel: 'telegram',
                externalId: telegramId,
                phone: userData.phone || userData.phoneNumber || null,
                displayName: [userData.firstName, userData.lastName].filter(Boolean).join(' ').trim(),
                username: userData.username || null,
                status: 'LEAD',
            });
            const customer = identity.customer;
            if (!customer) {
                console.warn(`🤖 [Telegram] identity skipped (${identity.skipped}) for ${telegramId}`);
                return;
            }
            let conversation = await prisma.conversation.findFirst({
                where: {
                    customerId: customer.id,
                    companyId,
                    channel: 'TELEGRAM',
                    status: { in: ['ACTIVE', 'PENDING'] }
                }
            });
            if (!conversation) {
                conversation = await prisma.conversation.create({
                    data: {
                        customerId: customer.id,
                        companyId,
                        channel: 'TELEGRAM',
                        status: 'ACTIVE',
                        subject: 'Telegram Chat',
                        metadata: JSON.stringify({ lastTelegramConfigId: metadata.telegramConfigId })
                    }
                });
                socketService.emitNewConversation(companyId, conversation);
            }
            // Map Telegram message types to our message types
            const messageTypeMap = {
                'TEXT': 'TEXT',
                'IMAGE': 'IMAGE',
                'VIDEO': 'VIDEO',
                'AUDIO': 'AUDIO',
                'VOICE': 'AUDIO',
                'DOCUMENT': 'TEXT', // Documents are stored as TEXT with fileUrl in metadata
                'LOCATION': 'TEXT',
                'CONTACT': 'TEXT',
                'VIDEO_NOTE': 'VIDEO'
            };

            const messageType = messageTypeMap[type] || 'TEXT';

            const message = await prisma.message.create({
                data: {
                    conversationId: conversation.id,
                    content: content,
                    type: messageType,
                    isFromCustomer: true,
                    metadata: JSON.stringify(metadata)
                }
            });
            await prisma.conversation.update({
                where: { id: conversation.id },
                data: {
                    lastMessageAt: new Date(),
                    lastMessagePreview: content.substring(0, 50),
                    isRead: false
                }
            });
            socketService.sendToConversationSecure(conversation.id, companyId, 'new_message', {
                ...message,
                senderName: `${customer.firstName} ${customer.lastName}`,
                platform: 'telegram',
                channel: 'TELEGRAM',
                companyId: companyId
            });

            const askingUserId = await assistantTelegramLink
                .linkedOwner({
                    companyId,
                    configId: metadata.telegramConfigId || null,
                    telegramId,
                    prisma,
                })
                .catch((err) => {
                    console.warn('⚠️ [TG-OWNER-LINK] lookup failed:', err.message);
                    return null;
                });

            // ── Bot / Smart Replies for Telegram Bot (customers only — skip for linked owner) ──
            let botHandledTg = false;
            if (!askingUserId && content && type === 'TEXT') {
                const configId = metadata.telegramConfigId;
                try {
                    const { evaluateInboundBotReply } = require('./botRuleEngine');
                    const firstContact = (await prisma.message.count({
                        where: { conversationId: conversation.id }
                    })) <= 1;

                    const evaluation = await evaluateInboundBotReply({
                        companyId,
                        text: content,
                        channel: 'TELEGRAM_BOT',
                        customer: {
                            firstName: customer.firstName,
                            lastName: customer.lastName,
                        },
                        isFirstMessage: firstContact,
                    });

                    if (evaluation?.kind && evaluation.replyText && configId && telegramId) {
                        const bot = this.bots.get(configId);
                        if (bot) {
                            await bot.telegram.sendMessage(telegramId, evaluation.replyText);

                            const replySource = evaluation.kind === 'smart_reply'
                                ? 'smart_reply'
                                : (evaluation.kind === 'rule' ? 'rule_reply' : (evaluation.kind === 'welcome' ? 'welcome_reply' : 'default_reply'));

                            const savedReply = await prisma.message.create({
                                data: {
                                    conversationId: conversation.id,
                                    content: evaluation.replyText,
                                    type: 'TEXT',
                                    isFromCustomer: false,
                                    metadata: JSON.stringify({
                                        platform: 'telegram',
                                        source: replySource,
                                        ruleId: evaluation.ruleId || null,
                                        templateName: evaluation.templateName || null,
                                        matchedKeyword: evaluation.matchedKeyword || null,
                                        telegramConfigId: configId,
                                    }),
                                },
                            });

                            await prisma.conversation.update({
                                where: { id: conversation.id },
                                data: {
                                    lastMessageAt: new Date(),
                                    lastMessagePreview: evaluation.replyText.length > 50 ? evaluation.replyText.substring(0, 50) + '...' : evaluation.replyText,
                                    isRead: true,
                                },
                            });

                            socketService.sendToConversationSecure(conversation.id, companyId, 'new_message', {
                                ...savedReply,
                                senderName: evaluation.templateName || 'الرد التلقائي الذكي',
                                platform: 'telegram',
                                channel: 'TELEGRAM',
                                companyId,
                            });

                            botHandledTg = true;
                        }
                    }
                } catch (tgBotErr) {
                    console.error('❌ [Telegram] Bot/Smart Reply error:', tgBotErr.message);
                }
            }

            // ── 🎙️ Egyptian Voice AI Pipeline for Telegram ──
            if (!botHandledTg && (type === 'VOICE' || type === 'AUDIO') && metadata?.fileUrl) {
                setImmediate(async () => {
                    try {
                        const { processInboundVoiceMessage } = require('./voice/voiceChatPipelineService');
                        await processInboundVoiceMessage({
                            companyId,
                            customerId: customer.id,
                            conversationId: conversation.id,
                            channel: 'TELEGRAM',
                            audioSource: metadata.fileUrl,
                            senderId: telegramId,
                            pushName: `${customer.firstName || ''} ${customer.lastName || ''}`.trim(),
                        });
                    } catch (voiceErr) {
                        console.error('❌ [TG-VOICE] Error in Telegram voice pipeline:', voiceErr.message);
                    }
                });
            }

            // ── AI auto-reply (fire-and-forget, never blocks the webhook) ──────────────
            if (!botHandledTg && content && type === 'TEXT') {
                const configId = metadata.telegramConfigId;
                setImmediate(async () => {
                    try {
                        const { isWithinWorkingHours, resolveChannelPolicy, evaluateHumanPause } = require('./aiReplyPolicy');
                        let channelPolicy = { replyDelaySeconds: 0 };
                        if (!askingUserId) {
                            const aiSetting = await getEffectiveAiAutoReplySetting(companyId, prisma);
                            if (!aiSetting?.autoReplyEnabled) { console.log('🤖 [TG-AI-AUTOREPLY] AI auto-reply disabled for company'); return; }
                            channelPolicy = resolveChannelPolicy(aiSetting, 'TELEGRAM');
                            try {
                                if (!isWithinWorkingHours(channelPolicy)) { console.log('🤖 [TG-AI-AUTOREPLY] Outside working hours'); return; }
                            } catch(e) { /* continue if parsing fails */ }
                        }

                        const { accumulateChannel } = require('./facebookDebounceService');
                        const scopedTelegramMessageId = metadata?.telegramMessageId != null
                            ? `${configId || 'tg'}:${telegramId}:${metadata.telegramMessageId}`
                            : null;
                        accumulateChannel('telegram', companyId, `${telegramId}:${conversation.id}`, {
                            message: content,
                            messageId: scopedTelegramMessageId,
                            customerId: customer.id,
                            conversationId: conversation.id,
                            companyId,
                            configId: configId || null,
                            telegramId,
                            askingUserId: askingUserId || null,
                        }, async (entries) => {
                            if (entries.length === 0) return;
                            const first = entries[0];
                            const isOwnerDirect = Boolean(first.askingUserId);

                            if (!isOwnerDirect) {
                                const latestConv = await prisma.conversation.findUnique({
                                    where: { id: first.conversationId },
                                    select: { aiEnabled: true, metadata: true },
                                });
                                if (latestConv?.metadata) {
                                    try {
                                        const convMeta = typeof latestConv.metadata === 'string'
                                            ? JSON.parse(latestConv.metadata)
                                            : latestConv.metadata;
                                        if (convMeta?.aiPausedUntil) {
                                            const pause = evaluateHumanPause({ meta: convMeta, policy: channelPolicy });
                                            if (pause.blocked) {
                                                console.log(`🤖 [TG-AI-AUTOREPLY] AI agent is paused until ${pause.pausedUntil} due to human handover on conversation ${first.conversationId}`);
                                                return;
                                            }
                                            if (pause.clearPause) {
                                                delete convMeta.aiPausedUntil;
                                                delete convMeta.aiPauseSource;
                                                await prisma.conversation.update({
                                                    where: { id: first.conversationId },
                                                    data: { aiEnabled: true, metadata: JSON.stringify(convMeta) },
                                                });
                                                latestConv.aiEnabled = true;
                                            }
                                        }
                                    } catch (e) {}
                                }
                                if (latestConv && latestConv.aiEnabled === false) {
                                    console.log('🤖 [TG-AI-AUTOREPLY] AI auto-reply disabled for conversation');
                                    return;
                                }
                            }

                            const { filterUnclaimedAutoReplyEntries } = require('./inboundDeduplicationGuard');
                            const { entriesToProcess } = await filterUnclaimedAutoReplyEntries({
                                companyId: first.companyId,
                                channel: 'telegram',
                                entries,
                                conversationId: first.conversationId,
                                prisma,
                            });
                            if (entriesToProcess.length === 0) return;

                            const combinedMessage = entriesToProcess.map(e => e.message).join('\n---\n');
                            console.log(`🤖 [TG-AI-AUTOREPLY] Processing ${entriesToProcess.length} debounced message(s) as one request${isOwnerDirect ? ' (TELEGRAM_ADMIN owner)' : ''}`);

                            const ownerAgentId = isOwnerDirect
                                ? await assistantTelegramLink.resolveOwnerAgentId(first.companyId, prisma)
                                : null;

                            const result = await aiSdkClient.sendChatMessage({
                                companyId: first.companyId,
                                customerId: first.customerId,
                                message: combinedMessage,
                                threadId: isOwnerDirect ? `private_${first.conversationId}` : first.conversationId,
                                channel: isOwnerDirect ? 'TELEGRAM_ADMIN' : 'TELEGRAM',
                                channelAccountId: first.configId || null,
                                agentId: ownerAgentId,
                                askingUserId: first.askingUserId || null,
                            });

                            // Silent Escalation: AI failed → flag for human takeover, send nothing to customer
                            if (!isOwnerDirect && result && (result.status === 'escalated' || (result.escalation && !result.reply))) {
                                const { flagThreadForHumanTakeover } = require('./silentEscalationService');
                                await flagThreadForHumanTakeover({
                                    companyId: first.companyId,
                                    conversationId: first.conversationId,
                                    customerId: first.customerId,
                                    reason: result.escalation?.reason || 'ai_failure',
                                    customerMessage: combinedMessage,
                                    channel: 'TELEGRAM',
                                });
                                return;
                            }

                            const replyText = result.reply;
                            if (replyText && first.configId && first.telegramId) {
                                const bot = this.bots.get(first.configId);
                                if (bot) {
                                    await bot.telegram.sendMessage(first.telegramId, replyText);
                                    // Save AI reply to public.messages for conversation continuity (mask private owner replies)
                                    try {
                                        const { getSharedPrismaClient } = require('./sharedDatabase');
                                        await getSharedPrismaClient().message.create({
                                            data: {
                                                conversationId: first.conversationId,
                                                content: isOwnerDirect ? assistantTelegramLink.PRIVATE_REPLY_TEXT : replyText,
                                                type: 'TEXT',
                                                isFromCustomer: false,
                                                metadata: JSON.stringify({
                                                    platform: 'telegram',
                                                    source: isOwnerDirect ? 'ai_owner_reply' : 'ai_reply',
                                                    privateOwnerReply: isOwnerDirect,
                                                    debouncedBatchCount: entriesToProcess.length,
                                                }),
                                            },
                                        });
                                    } catch (e) {
                                        console.error('❌ [TG-AI-AUTOREPLY] Failed to save AI reply to DB:', e.message);
                                    }
                                    console.log(`✅ [TG-AI-AUTOREPLY] AI reply sent to Telegram user ${first.telegramId}`);
                                }
                            }
                        }, askingUserId ? 0 : channelPolicy.replyDelaySeconds);
                    } catch (e) {
                        console.error('❌ [TG-AI-AUTOREPLY] Error generating or sending AI reply:', e.message);
                    }
                });
            }
        });
    }

    async sendDirectMessage({ configId, companyId, chatId, content }) {
        let bot = configId ? this.bots.get(configId) : null;

        if (!bot) {
            const config = await safeQuery(async () => {
                const prisma = getSharedPrismaClient();
                return await prisma.telegramConfig.findFirst({
                    where: {
                        ...(configId ? { id: configId } : { companyId }),
                        companyId,
                        isActive: true,
                        type: 'BOT'
                    }
                });
            }, 'TelegramBotService.directMessage');

            if (config) {
                if (!this.bots.has(config.id)) {
                    await this.startBot(config.id, config.companyId, decryptBotToken(config.botToken));
                }
                bot = this.bots.get(config.id);
            }
        }

        if (!bot) {
            return { success: false, error: 'No active bot found' };
        }

        await bot.telegram.sendMessage(chatId, content);
        return { success: true };
    }

    async sendReply(conversationId, content, options = {}) {
        const conversation = await safeQuery(async () => {
            const prisma = getSharedPrismaClient();
            return await prisma.conversation.findUnique({
                where: { id: conversationId },
                include: { customer: true }
            });
        });

        if (!conversation || !conversation.customer || !conversation.customer.telegramId) {
            return { success: false, error: 'Customer not found' };
        }
        const meta = conversation.metadata ? JSON.parse(conversation.metadata) : {};
        const configId = meta.lastTelegramConfigId;

        // If no specific config ID, try to find one for the company
        let bot;
        if (configId) {
            bot = this.bots.get(configId);
        }

        if (!bot) {
            // Fallback: try to find any active bot for this company
            const config = await safeQuery(async () => {
                const prisma = getSharedPrismaClient();
                return await prisma.telegramConfig.findFirst({
                    where: { companyId: conversation.companyId, isActive: true }
                });
            });

            if (config) {
                if (!this.bots.has(config.id)) {
                    await this.startBot(config.id, config.companyId, decryptBotToken(config.botToken));
                }
                bot = this.bots.get(config.id);
            }
        }

        if (!bot) {
            return { success: false, error: 'No active bot found' };
        }

        try {
            const telegramId = conversation.customer.telegramId;
            const messageOptions = {
                reply_to_message_id: options.replyToMessageId || undefined,
                parse_mode: 'HTML'
            };

            // Handle different message types
            if (options.type === 'video' && options.fileUrl) {
                await bot.telegram.sendVideo(telegramId, options.fileUrl, {
                    caption: content || undefined,
                    ...messageOptions
                });
            } else if (options.type === 'audio' && options.fileUrl) {
                await bot.telegram.sendAudio(telegramId, options.fileUrl, {
                    caption: content || undefined,
                    ...messageOptions
                });
            } else if (options.type === 'voice' && options.fileUrl) {
                await bot.telegram.sendVoice(telegramId, options.fileUrl, messageOptions);
            } else if (options.type === 'document' && options.fileUrl) {
                await bot.telegram.sendDocument(telegramId, options.fileUrl, {
                    caption: content || undefined,
                    ...messageOptions
                });
            } else if (options.type === 'location' && options.latitude && options.longitude) {
                await bot.telegram.sendLocation(telegramId, options.latitude, options.longitude, messageOptions);
            } else if (options.type === 'contact' && options.phoneNumber) {
                await bot.telegram.sendContact(telegramId, options.phoneNumber, options.firstName || '', {
                    last_name: options.lastName,
                    ...messageOptions
                });
            } else {
                // Default: Send text message or images
                if (content && content.trim()) {
                    await bot.telegram.sendMessage(telegramId, content, messageOptions);
                }

                // Send images if they exist (backward compatibility)
                const imageUrls = options.imageUrls || options.attachment || [];
                if (imageUrls && imageUrls.length > 0) {
                    for (const url of imageUrls) {
                        await bot.telegram.sendPhoto(telegramId, url, {
                            caption: content || undefined,
                            ...messageOptions
                        });
                    }
                }
            }

            return { success: true };
        } catch (error) {
            console.error(`❌ [Telegram] Failed to send reply:`, error);
            return { success: false, error: error.message };
        }
    }

    async editMessage(conversationId, messageId, newContent) {
        // Note: Telegram requires message_id from Telegram, not our internal ID
        // This would need to be stored in message metadata
        const conversation = await safeQuery(async () => {
            const prisma = getSharedPrismaClient();
            return await prisma.conversation.findUnique({
                where: { id: conversationId },
                include: { customer: true }
            });
        });

        if (!conversation || !conversation.customer || !conversation.customer.telegramId) {
            return { success: false, error: 'Customer not found' };
        }

        const message = await safeQuery(async () => {
            const prisma = getSharedPrismaClient();
            return await prisma.message.findUnique({
                where: { id: messageId }
            });
        });

        if (!message || message.conversationId !== conversationId) {
            return { success: false, error: 'Message not found' };
        }

        const metadata = message.metadata ? JSON.parse(message.metadata) : {};
        const telegramMessageId = metadata.telegramMessageId;

        if (!telegramMessageId) {
            return { success: false, error: 'Telegram message ID not found' };
        }

        const meta = conversation.metadata ? JSON.parse(conversation.metadata) : {};
        const configId = meta.lastTelegramConfigId;
        let bot = configId ? this.bots.get(configId) : null;

        if (!bot) {
            const config = await safeQuery(async () => {
                const prisma = getSharedPrismaClient();
                return await prisma.telegramConfig.findFirst({
                    where: { companyId: conversation.companyId, isActive: true }
                });
            });

            if (config) {
                if (!this.bots.has(config.id)) {
                    await this.startBot(config.id, config.companyId, decryptBotToken(config.botToken));
                }
                bot = this.bots.get(config.id);
            }
        }

        if (!bot) {
            return { success: false, error: 'No active bot found' };
        }

        try {
            await bot.telegram.editMessageText(
                conversation.customer.telegramId,
                telegramMessageId,
                undefined,
                newContent
            );

            // Update message in database
            await safeQuery(async () => {
                const prisma = getSharedPrismaClient();
                await prisma.message.update({
                    where: { id: messageId },
                    data: { content: newContent }
                });
            });

            return { success: true };
        } catch (error) {
            console.error(`❌ [Telegram] Failed to edit message:`, error);
            return { success: false, error: error.message };
        }
    }

    async deleteMessage(conversationId, messageId) {
        const conversation = await safeQuery(async () => {
            const prisma = getSharedPrismaClient();
            return await prisma.conversation.findUnique({
                where: { id: conversationId },
                include: { customer: true }
            });
        });

        if (!conversation || !conversation.customer || !conversation.customer.telegramId) {
            return { success: false, error: 'Customer not found' };
        }

        const message = await safeQuery(async () => {
            const prisma = getSharedPrismaClient();
            return await prisma.message.findUnique({
                where: { id: messageId }
            });
        });

        if (!message || message.conversationId !== conversationId) {
            return { success: false, error: 'Message not found' };
        }

        const metadata = message.metadata ? JSON.parse(message.metadata) : {};
        const telegramMessageId = metadata.telegramMessageId;

        if (!telegramMessageId) {
            return { success: false, error: 'Telegram message ID not found' };
        }

        const meta = conversation.metadata ? JSON.parse(conversation.metadata) : {};
        const configId = meta.lastTelegramConfigId;
        let bot = configId ? this.bots.get(configId) : null;

        if (!bot) {
            const config = await safeQuery(async () => {
                const prisma = getSharedPrismaClient();
                return await prisma.telegramConfig.findFirst({
                    where: { companyId: conversation.companyId, isActive: true }
                });
            });

            if (config) {
                if (!this.bots.has(config.id)) {
                    await this.startBot(config.id, config.companyId, decryptBotToken(config.botToken));
                }
                bot = this.bots.get(config.id);
            }
        }

        if (!bot) {
            return { success: false, error: 'No active bot found' };
        }

        try {
            await bot.telegram.deleteMessage(conversation.customer.telegramId, telegramMessageId);
            return { success: true };
        } catch (error) {
            console.error(`❌ [Telegram] Failed to delete message:`, error);
            return { success: false, error: error.message };
        }
    }
}

module.exports = new TelegramBotService();
