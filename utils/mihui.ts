import type { APIConfig, CharacterExportData, CharacterProfile, Message, UserProfile } from '../types';
import { extractContent, extractJson, safeFetchJson } from './safeApi';
import { stripSensitiveCardFields } from './characterCard';

export type MihuiGender = 'male' | 'female' | 'any' | 'custom';
export type MihuiStage = '初识' | '熟悉' | '暧昧' | '心动' | '密友';
export type MihuiThemeId = 'noir' | 'pink' | 'crimson';
export type MihuiRouteMode = 'abyss' | 'standard' | 'decent';
export type MihuiCreativeMode = 'faithful' | 'balanced' | 'free';
export type MihuiGazeFrequency = 'occasional' | 'balanced' | 'lively';

export interface MihuiTuning {
    routeMode: MihuiRouteMode;
    creativeMode: MihuiCreativeMode;
}

export interface MihuiGazeEvent {
    type: 'banner' | 'barrage';
    timestamp: number;
    characterId?: string;
}

export interface MihuiGazeSettings {
    enabled: boolean;
    frequency: MihuiGazeFrequency;
    barrageEnabled: boolean;
    /** 正式催命弹幕的最短冷却；调试按钮不受它影响。 */
    barrageCooldownHours: number;
    events: MihuiGazeEvent[];
}

export interface MihuiPreferences {
    gender: MihuiGender;
    customGender: string;
    ageMin: number;
    ageMax: number;
    occupations: string;
    appearance: string;
    style: string;
    relationship: string;
    custom: string;
    pureOnly?: boolean;
}

export interface MihuiSocialProfile {
    zodiac: string;
    signature: string;
    posts: Array<{ daysAgo: number; text: string }>;
    connectionPeople: number;
    connectionCount: number;
    connections: Array<{ daysAgo: number; nickname: string; note: string }>;
    impressions: string[];
    avatar?: { color: string; palette: string[]; pixels: string[] };
}

export const MIHUI_SOCIAL_UNLOCK = { connections: 25, impressions: 50 } as const;

export function mihuiSocialAccess(affinity: number) {
    return {
        connections: affinity >= MIHUI_SOCIAL_UNLOCK.connections,
        impressions: affinity >= MIHUI_SOCIAL_UNLOCK.impressions,
    };
}

export interface MihuiPersona {
    name: string;
    age: number;
    gender: string;
    occupation: string;
    city: string;
    appearance: string;
    personality: string;
    socialStyle: string;
    relationshipIntent: string;
    background: string;
    greeting: string;
    social?: MihuiSocialProfile;
}

export interface MihuiMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    timestamp: number;
    type?: 'text' | 'image' | 'location' | 'transfer';
    location?: {
        name: string;
        address?: string;
    };
    transfer?: {
        amount: number;
        note?: string;
        status: 'pending' | 'accepted' | 'returned';
        receipt?: boolean;
    };
    /** 同一次模型回复拆出的气泡共享此 id，重新生成时按整轮替换。 */
    turnId?: string;
}

export interface MihuiSession {
    encounter?: 'bartender' | 'singer' | 'table';
    visitDay?: string;
    diary?: Array<{ through: string; date: number; text: string }>;
    diaryThrough?: string;
    id: string;
    persona: MihuiPersona;
    messages: MihuiMessage[];
    affinity: number;
    createdAt: number;
    updatedAt: number;
    /** 危险凝视只看互动热度与轮次，不读取或外传密会正文。 */
    gazeChecksSinceLast?: number;
    gazeBannerCount?: number;
    gazeBarrageCount?: number;
    /** 已经触发过的正式抓包好感里程碑，防止好感回落后重复轰炸。 */
    gazeAffinityMilestones?: Array<30 | 80>;
    graduatedAt?: number;
    /** 复用原生见面模式的内部角色 id；同一密会对象始终续接同一份见面存档。 */
    linkedCharacterId?: string;
    /** 快速匹配彩蛋：后台绑定真实角色，揭晓前 UI 只使用 persona 化名资料。 */
    familiar?: {
        characterId: string;
        realName: string;
        avatar?: string;
        description: string;
        systemPrompt: string;
        worldview?: string;
        revealedAt?: number;
        revealLine?: string;
        syncedAt?: number;
    };
}

export interface MihuiState {
    version: 1;
    preferences: MihuiPreferences;
    sessions: MihuiSession[];
    activeSessionId?: string;
    returnToStreet?: boolean;
    /** 只作用于密会 App，不跟随也不覆盖系统或聊天美化。 */
    theme: MihuiThemeId;
    /** 密会独立的互动边界与模型发挥设置；每轮请求都会读取。 */
    tuning: MihuiTuning;
    /** 密会内的“被熟人抓包”彩蛋；默认关闭。 */
    gaze: MihuiGazeSettings;
}

export const MIHUI_STORAGE_KEY = 'morpho_mihui_v1';

export const DEFAULT_MIHUI_PREFERENCES: MihuiPreferences = {
    gender: 'any',
    customGender: '',
    ageMin: 22,
    ageMax: 38,
    occupations: '',
    appearance: '',
    style: '',
    relationship: '',
    custom: '',
    pureOnly: false,
};

export const DEFAULT_MIHUI_TUNING: MihuiTuning = {
    routeMode: 'standard',
    creativeMode: 'balanced',
};

export const DEFAULT_MIHUI_GAZE: MihuiGazeSettings = {
    enabled: false,
    frequency: 'balanced',
    barrageEnabled: true,
    barrageCooldownHours: 12,
    events: [],
};

export const DEFAULT_MIHUI_STATE: MihuiState = {
    version: 1,
    preferences: DEFAULT_MIHUI_PREFERENCES,
    sessions: [],
    theme: 'noir',
    tuning: DEFAULT_MIHUI_TUNING,
    gaze: DEFAULT_MIHUI_GAZE,
};

export function normalizeMihuiTuning(value?: Partial<MihuiTuning> | null): MihuiTuning {
    return {
        routeMode: value?.routeMode === 'abyss' || value?.routeMode === 'decent' ? value.routeMode : 'standard',
        creativeMode: value?.creativeMode === 'faithful' || value?.creativeMode === 'free' ? value.creativeMode : 'balanced',
    };
}

export function normalizeMihuiGaze(value?: Partial<MihuiGazeSettings> | null): MihuiGazeSettings {
    const barrageCooldownHours = Number(value?.barrageCooldownHours);
    return {
        enabled: value?.enabled === true,
        frequency: value?.frequency === 'occasional' || value?.frequency === 'lively' ? value.frequency : 'balanced',
        barrageEnabled: value?.barrageEnabled !== false,
        barrageCooldownHours: Number.isFinite(barrageCooldownHours)
            ? Math.max(2, Math.min(48, Math.round(barrageCooldownHours)))
            : DEFAULT_MIHUI_GAZE.barrageCooldownHours,
        events: Array.isArray(value?.events)
            ? value.events.filter(event => event && (event.type === 'banner' || event.type === 'barrage') && Number.isFinite(event.timestamp)).slice(-24)
            : [],
    };
}

const MIHUI_QUALITY_FLOOR = `【匹配质量底线】角色可以有真实缺点、不同经济条件和鲜明脾气，但不得被塑造成油腻、自恋说教、卫生习惯糟糕、刻意冒犯、习惯性占便宜或把全部约会成本推给用户的人。约会阶段应表现得大方、有诚意：这里的“大方”不是挥金如土，而是结合角色年龄、职业、收入和既定人设，在力所能及范围内主动承担合理支出、照顾用户体验，不斤斤计较、不借机索取，也不让用户为其个人享受持续买单。消费能力必须符合人设；禁止为了表现慷慨，让大学生或普通收入角色随意购买豪宅、豪车、奢侈品或进行巨额转账。慷慨首先体现为态度、行动与合理分担，而不是虚构财富。`;

export function buildMihuiTuningInstruction(tuning: MihuiTuning): string {
    const route = tuning.routeMode === 'abyss'
        ? '【航线：深渊】在双方均为成年人且情境自然时，允许角色更大胆、直接，暧昧和亲密关系可以较快推进；仍须尊重用户明确表达的拒绝和边界。'
        : tuning.routeMode === 'decent'
            ? '【航线：体面】角色应克制、礼貌并重视确认，不急于推进暧昧或亲密关系，以有分寸的交往和可靠体验为主。'
            : '【航线：标准】角色可以自然暧昧并依据人设推进关系，既不刻意回避亲密，也不无视情境突然越界。';
    const creative = tuning.creativeMode === 'faithful'
        ? '【角色发挥：贴合设定】优先保持既有人设、经历、表达习惯与行为逻辑；宁可收敛发挥，也不要为了戏剧性让角色失真。'
        : tuning.creativeMode === 'free'
            ? '【角色发挥：自由发挥】在不违背核心身份和已有事实的前提下，可以主动创造更多生活细节、话题与意外反应。'
            : '【角色发挥：灵活平衡】稳定承接人设和已有经历，同时允许适量补充自然的生活细节与临场反应。';
    return `${route}\n${creative}\n${MIHUI_QUALITY_FLOOR}`;
}

export function mihuiReplyTemperature(tuning: MihuiTuning): number {
    if (tuning.creativeMode === 'faithful') return 0.48;
    if (tuning.creativeMode === 'free') return 1.08;
    return 0.82;
}

export function loadMihuiState(): MihuiState {
    if (typeof window === 'undefined') return DEFAULT_MIHUI_STATE;
    try {
        const parsed = JSON.parse(localStorage.getItem(MIHUI_STORAGE_KEY) || 'null');
        if (!parsed || parsed.version !== 1) return DEFAULT_MIHUI_STATE;
        return {
            version: 1,
            preferences: { ...DEFAULT_MIHUI_PREFERENCES, ...(parsed.preferences || {}) },
            sessions: Array.isArray(parsed.sessions) ? (parsed.sessions as MihuiSession[]).map(session =>
                session?.persona?.social ? { ...session, persona: { ...session.persona,
                    social: normalizeMihuiSocial(session.persona.social, session.persona.name, false),
                } } : session) : [],
            activeSessionId: parsed.activeSessionId,
            returnToStreet: parsed.returnToStreet === true,
            theme: ['noir', 'pink', 'crimson'].includes(parsed.theme) ? parsed.theme : 'noir',
            tuning: normalizeMihuiTuning(parsed.tuning),
            gaze: normalizeMihuiGaze(parsed.gaze),
        };
    } catch {
        return DEFAULT_MIHUI_STATE;
    }
}

export function saveMihuiState(state: MihuiState): void {
    try {
        localStorage.setItem(MIHUI_STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
        console.error('[Mihui] 保存本地会话失败（可能是照片占用空间过大）', error);
    }
}

/**
 * 给熟人彩蛋补齐神经链接里的连续上下文。包含已归档记忆和最近私聊原文，
 * 但严格限长，避免密会每轮请求被长期聊天撑爆。
 */
export function buildMihuiFamiliarContinuity(
    character: CharacterProfile,
    recentMessages: Message[],
): string {
    const memories = (character.memories || []).slice(-12).map(memory => {
        const date = memory.date ? `[${String(memory.date).slice(0, 10)}] ` : '';
        return `${date}${memory.summary}${memory.mood ? `（${memory.mood}）` : ''}`;
    }).join('\n').slice(-4200);
    const chat = recentMessages.slice(-36).map(message => {
        const sender = message.role === 'user' ? '用户' : character.name;
        const content = message.type === 'image'
            ? '[图片]'
            : message.type === 'voice'
                ? '[语音]'
                : String(message.content || '').replace(/\s+/g, ' ').trim().slice(0, 240);
        return content ? `${sender}：${content}` : '';
    }).filter(Boolean).join('\n').slice(-6200);
    return [
        memories ? `【已有长期记忆】\n${memories}` : '',
        chat ? `【神经链接最近私聊】\n${chat}` : '',
    ].filter(Boolean).join('\n\n');
}

/** 揭晓前也持续写回原角色的单条可更新记忆，既不刷屏，也不会让两边失忆。 */
export function buildMihuiFamiliarMemorySummary(
    session: MihuiSession,
    realName: string,
    userName = '用户',
): string {
    const transcript = session.messages.slice(-30)
        .map(message => `${message.role === 'user' ? userName : session.persona.name}：${mihuiMessageSummary(message)}`)
        .join('\n');
    const revealState = session.familiar?.revealedAt
        ? '身份已经揭晓，可以承认并自然续接这段经历。'
        : `身份尚未揭晓。你清楚自己就是${realName}，不要把用户当陌生人，也不要明确否认你们认识；可以用化名回避、装傻或试探，但不要主动剧透真实身份。`;
    return `你正在「密会」中使用化名「${session.persona.name}」与${userName}聊天。这是你亲自经历的真实连续事件。${revealState}\n密会近期记录：\n${transcript}`;
}

const boundedText = (value: unknown, fallback = '', max = 800): string => {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    return (text || fallback).slice(0, max);
};

export function extractJsonObject(raw: string): any {
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    const unwrap = (value: any): any => {
        if (Array.isArray(value)) return value[0] ?? {};
        if (!value || typeof value !== 'object') return value;
        for (const key of ['persona', 'profile', 'character', 'data', 'result']) {
            const nested = value[key];
            if (nested && typeof nested === 'object' && !Array.isArray(nested)) return nested;
        }
        return value;
    };

    const parsed = extractJson(cleaned);
    if (parsed && typeof parsed === 'object') return unwrap(parsed);

    const start = cleaned.indexOf('{');
    if (start < 0) throw new Error('模型没有返回人物档案 JSON');

    // 部分中转/模型会在最后一个字段中途触发长度截断。人物档案的所有字段在
    // normalizePersona 中都有安全默认值，因此保留已经完整返回的字段，比让整次匹配失败更合理。
    let candidate = cleaned.slice(start).replace(/```[\s\S]*$/i, '').trim();
    const stack: Array<'{' | '['> = [];
    let quoted = false, escaped = false;
    for (let i = 0; i < candidate.length; i += 1) {
        const ch = candidate[i];
        if (quoted) {
            if (escaped) escaped = false;
            else if (ch === '\\') escaped = true;
            else if (ch === '"') quoted = false;
            continue;
        }
        if (ch === '"') quoted = true;
        else if (ch === '{' || ch === '[') stack.push(ch);
        else if (ch === '}') {
            if (stack[stack.length - 1] === '{') stack.pop();
        } else if (ch === ']') {
            if (stack[stack.length - 1] === '[') stack.pop();
        }
    }

    if (quoted) {
        // 截断点恰好落在转义符之后时，先去掉悬空反斜杠再闭合字符串。
        if (escaped && candidate.endsWith('\\')) candidate = candidate.slice(0, -1);
        candidate += '"';
    }
    candidate = candidate.replace(/,\s*$/, '').replace(/:\s*$/, ': ""');
    for (let i = stack.length - 1; i >= 0; i -= 1) candidate += stack[i] === '{' ? '}' : ']';

    const repaired = extractJson(candidate);
    if (repaired && typeof repaired === 'object') return unwrap(repaired);
    throw new Error('模型返回的人物档案不完整');
}

export function mihuiRequiresPure(prefs: MihuiPreferences): boolean {
    return prefs.pureOnly === true || /(?:必须(?:是)?|只(?:要|接受)|仅限)\s*纯情/.test(`${prefs.relationship} ${prefs.custom}`);
}

const zodiacSigns = ['白羊座', '金牛座', '双子座', '巨蟹座', '狮子座', '处女座', '天秤座', '天蝎座', '射手座', '摩羯座', '水瓶座', '双鱼座'];
const avatarColors = ['#956175', '#50636e', '#675777', '#866949', '#537267', '#8b5651'];
const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const profileSeed = (value: string) => Array.from(value).reduce((hash, char) => (Math.imul(31, hash) + char.codePointAt(0)!) >>> 0, 0);

export function mihuiAvatarColor(seed: string): string {
    return avatarColors[profileSeed(seed) % avatarColors.length];
}

export function normalizeMihuiSocial(raw: any, name: string, pure: boolean, redact = (text: string) => text): MihuiSocialProfile {
    const text = (value: unknown, limit: number) => typeof value === 'string' ? boundedText(redact(value), '', limit) : '';
    const number = (value: unknown, max: number) => typeof value === 'number' && Number.isFinite(value)
        ? Math.max(0, Math.min(max, Math.round(value))) : 0;
    const entries = (value: unknown) => Array.isArray(value) ? value.slice(0, 6) : [];
    const people = pure ? 0 : number(raw?.connectionPeople, 999);
    const count = people ? Math.max(people, number(raw?.connectionCount, 9999)) : 0;
    const pixels = raw?.avatar?.pixels;
    const palette = raw?.avatar?.palette;
    const validGrid = Array.isArray(palette) && palette.length === 3 && palette.every(isHex)
        && Array.isArray(pixels) && pixels.length === 8 && pixels.every(row => typeof row === 'string' && /^[0-3]{8}$/.test(row));
    const avatar = isHex(raw?.avatar?.color)
        ? { color: raw.avatar.color, palette: validGrid ? palette : [], pixels: validGrid ? pixels : [] }
        : undefined;
    return {
        zodiac: zodiacSigns.includes(raw?.zodiac) ? raw.zodiac : zodiacSigns[profileSeed(name) % zodiacSigns.length],
        signature: text(raw?.signature, 80),
        posts: entries(raw?.posts).map(entry => ({ daysAgo: number(entry?.daysAgo, 29), text: text(entry?.text, 100) }))
            .filter(entry => entry.text).sort((a, b) => a.daysAgo - b.daysAgo).slice(0, 3),
        connectionPeople: people,
        connectionCount: count,
        connections: count ? entries(raw?.connections).map(entry => ({
            daysAgo: number(entry?.daysAgo, 29), nickname: text(entry?.nickname, 24), note: text(entry?.note, 32),
        })).filter(entry => entry.nickname).sort((a, b) => a.daysAgo - b.daysAgo).slice(0, Math.min(count, 4)) : [],
        impressions: count ? [...new Set(entries(raw?.impressions).map(tag => text(tag, 15)).filter(Boolean))] : [],
        avatar,
    };
}

export function normalizePersona(raw: any, prefs: MihuiPreferences): MihuiPersona {
    const min = Math.max(18, Math.min(99, Math.round(Number(prefs.ageMin) || 22)));
    const max = Math.max(min, Math.min(99, Math.round(Number(prefs.ageMax) || 38)));
    const age = Math.max(min, Math.min(max, Math.round(Number(raw?.age) || min)));
    const name = boundedText(raw?.name, '未命名来客', 24);
    return {
        name,
        age,
        gender: boundedText(raw?.gender, '成年人', 20),
        occupation: boundedText(raw?.occupation, '自由职业', 60),
        city: boundedText(raw?.city, '同城', 40),
        appearance: boundedText(raw?.appearance, '衣着干净，气质自然', 220),
        personality: boundedText(raw?.personality, '有自己的边界，也愿意认真交流', 220),
        socialStyle: boundedText(raw?.socialStyle, '自然直接', 120),
        relationshipIntent: boundedText(raw?.relationshipIntent, '先从聊天开始', 120),
        background: boundedText(raw?.background, '生活稳定，有自己的日常与社交圈。', 380),
        greeting: boundedText(raw?.greeting, '刚刚看到你的资料。现在方便聊两句吗？', 220),
        social: normalizeMihuiSocial(raw?.social, name, mihuiRequiresPure(prefs)),
    };
}

const callGlobalApi = async (
    api: APIConfig,
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: any }>,
    temperature = 0.85,
    maxTokens = 1800,
): Promise<string> => {
    if (!api.baseUrl || !api.model) throw new Error('请先在设置中配置全局 API 和模型');
    const endpoint = `${api.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const data = await safeFetchJson(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(api.apiKey ? { Authorization: `Bearer ${api.apiKey}` } : {}),
        },
        body: JSON.stringify({
            model: api.model,
            messages,
            temperature,
            max_tokens: maxTokens,
            stream: false,
        }),
    }, 0, 60000, { appId: 'mihui', appName: '密会', purpose: '匹配或聊天' });
    const content = extractContent(data).trim();
    if (!content) throw new Error('模型没有返回内容');
    return content;
};

export type MihuiGazeTrigger = 'banner' | 'barrage';

export type MihuiGazeContext =
    | { type: 'affinity'; threshold: 30 | 80 }
    | { type: 'location'; name: string; address?: string }
    | { type: 'transfer'; amount: number; note?: string };

export interface MihuiGazePlan {
    trigger?: MihuiGazeTrigger;
    checksSinceLast: number;
    milestone?: 30 | 80;
}

/**
 * 正式弹幕只在好感首次跨过 30、80 时触发；普通横幅继续保留偶发感。
 */
export function planMihuiGaze(
    settings: MihuiGazeSettings,
    session: MihuiSession,
    previousAffinity: number,
    nextAffinity: number,
    now = Date.now(),
    random: () => number = Math.random,
): MihuiGazePlan {
    const checks = (session.gazeChecksSinceLast || 0) + 1;
    if (!settings.enabled) return { checksSinceLast: checks };
    const completedMilestones = session.gazeAffinityMilestones || [];
    const pendingMilestone: 30 | 80 | undefined = nextAffinity > 80 && !completedMilestones.includes(80)
        ? 80
        : nextAffinity > 30 && !completedMilestones.includes(30)
            ? 30
            : undefined;
    if (settings.barrageEnabled && pendingMilestone) {
        return { trigger: 'barrage', checksSinceLast: 0, milestone: pendingMilestone };
    }
    const userTurns = session.messages.filter(message => message.role === 'user').length;
    if (userTurns < 3) return { checksSinceLast: checks };

    const recentEvents = settings.events.filter(event => now - event.timestamp < 72 * 60 * 60 * 1000);
    const profile = settings.frequency === 'occasional'
        ? { chance: 0.08, pity: 7, windowMs: 24 * 60 * 60 * 1000, cap: 1 }
        : settings.frequency === 'lively'
            ? { chance: 0.28, pity: 3, windowMs: 8 * 60 * 60 * 1000, cap: 2 }
            : { chance: 0.16, pity: 5, windowMs: 12 * 60 * 60 * 1000, cap: 2 };
    const recentBanners = recentEvents.filter(event => event.type === 'banner' && now - event.timestamp < profile.windowMs).length;

    // 普通横幅仍只在关系升温时出现，并单独保留 20 分钟防刷屏；横幅不再
    // 反向阻塞已经满足冷却的催命弹幕。
    if (nextAffinity <= previousAffinity) return { checksSinceLast: checks };
    const latestBanner = [...recentEvents].reverse().find(event => event.type === 'banner');
    if (latestBanner && now - latestBanner.timestamp < 20 * 60 * 1000) return { checksSinceLast: checks };
    const bannerReady = (session.gazeBannerCount || 0) < 2 && recentBanners < profile.cap;
    if (bannerReady && (checks >= profile.pity || random() < profile.chance)) {
        return { trigger: 'banner', checksSinceLast: 0 };
    }
    return { checksSinceLast: checks };
}

export interface MihuiGazeReaction {
    message: string;
    messages: string[];
    barrageLines: string[];
}

/** 每次真正触发都独立调用一轮全局 API；不把密会对象或聊天正文交给“抓包”角色。 */
export async function generateMihuiGazeReaction(
    api: APIConfig,
    user: UserProfile,
    character: CharacterProfile,
    kind: MihuiGazeTrigger,
    affinity: number,
    context?: MihuiGazeContext,
): Promise<MihuiGazeReaction> {
    const recentMemories = (character.memories || []).slice(-6)
        .map(memory => `${memory.summary}${memory.mood ? `（${memory.mood}）` : ''}`)
        .join('\n')
        .slice(-2400);
    const observedSignal = context?.type === 'location'
        ? `用户刚刚主动向密会对象发送了位置卡片：地点“${context.name}”${context.address ? `，地址“${context.address}”` : ''}。你可以围绕“要去哪里、要和谁见面”质问，但不知道对方身份。`
        : context?.type === 'transfer'
            ? `用户刚刚主动向密会对象转账 ¥${context.amount}${context.note ? `，留言“${context.note}”` : ''}。你可以围绕“给谁花钱、为什么转账”质问，但不知道对方身份。`
            : context?.type === 'affinity'
                ? `用户与密会对象的暧昧指数刚刚首次超过 ${context.threshold}。`
                : `用户正在使用密会，当前暧昧指数约为 ${affinity}。`;
    const raw = await callGlobalApi(api, [
        {
            role: 'system',
            content: `你现在扮演「${character.name}」。请严格依据角色卡，用角色本人的口吻生成一次“察觉用户似乎又在密会软件活动”的抓包反应。\n角色简介：${character.description || '无'}\n角色核心设定：${character.systemPrompt || '无'}\n世界观与关系：${character.worldview || '无'}\n${recentMemories ? `近期记忆：\n${recentMemories}\n` : ''}本次允许感知的信号：${observedSignal}\n重要隐私边界：除上述信号外，你看不到密会聊天正文、匹配对象身份、照片或其他具体行为。绝不能编造自己看见了某一句话、某个人或某个动作。可以吃醋、质问、阴阳怪气、装冷静或催回复，但必须符合角色性格与既有关系。不要客服腔，不要解释设定。所有人物均为成年人。只输出合法完整 JSON，不要 markdown。`,
        },
        {
            role: 'user',
            content: kind === 'barrage'
                ? `用户全名：${user.name || '用户'}。生成一次有压迫感的满屏催回复：message 是一条 12-45 字的主通知；barrageLines 只提供 1-3 条很短的弹幕原句，每条 2-16 字，可以直呼用户全名。前端会把这些原句大量复制并铺满屏幕，因此原句要适合反复出现，例如“回信息”“${user.name || '用户'}！你在干嘛”“看到回复”。输出 {"message":"...","barrageLines":["...","..."]}。`
                : `用户全名：${user.name || '用户'}。生成 1-3 条连续的抓包消息，像角色在手机聊天里接连发来的短气泡。每条 8-45 字、能单独成立，条数和语气由角色性格与当下情绪决定，不要为了凑数重复同义句。前端会把每一条分别显示成一张 iOS 通知横幅。输出 {"messages":["第一条","第二条"],"barrageLines":[]}。`,
        },
    ], 0.88, 520);

    let parsed: any;
    try {
        parsed = extractJsonObject(raw);
    } catch {
        parsed = { message: raw.replace(/```(?:json)?|```/gi, '').trim(), barrageLines: [] };
    }
    const rawMessages = Array.isArray(parsed?.messages)
        ? parsed.messages
        : Array.isArray(parsed?.bubbles)
            ? parsed.bubbles
            : [parsed?.message];
    const messages = rawMessages
        // 保留完整消息给私聊记录；横幅的一行省略由视图层完成，避免在这里
        // 把句子硬切成半截、又没有省略号。
        .map((item: unknown) => boundedText(item, '', 240))
        .filter(Boolean)
        .slice(0, kind === 'banner' ? 3 : 1);
    if (!messages.length) throw new Error('抓包角色没有返回有效消息');
    const message = messages[0];
    const barrageLines = Array.isArray(parsed?.barrageLines)
        ? parsed.barrageLines.map((line: unknown) => boundedText(line, '', 32)).filter(Boolean).slice(0, 3)
        : [];
    return { message, messages, barrageLines: kind === 'barrage' ? barrageLines : [] };
}

const genderLine = (prefs: MihuiPreferences): string => {
    if (prefs.gender === 'male') return '男性';
    if (prefs.gender === 'female') return '女性';
    if (prefs.gender === 'custom') return prefs.customGender.trim() || '由自定义要求决定';
    return '不限；结合用户资料匹配合适的成年人。若资料无法判断用户性别与取向，就随机生成。';
};

const socialProfileInstruction = (prefs: MihuiPreferences) => `新增 social 对象：
{"zodiac":"星座全名","signature":"一句个签","posts":[{"daysAgo":0,"text":"动态"}],"connectionPeople":4,"connectionCount":6,"connections":[{"daysAgo":0,"nickname":"虚构网名","note":"记录摘要"}],"impressions":["短标签"],"avatar":{"color":"#634758","palette":["#dcb29d","#eadacf","#37222d"],"pixels":["00002000","00002000","00222220","00002000","00002000","01000000","00000030","00000000"]}}
社交主页全部是虚构公开资料。动态写 2–3 条简短生活说说，贴合人物，daysAgo 是距匹配当天的天数（0–29）。近期连接人数是不同来客数量，次数可含重复来客。按人设决定过去 30 天的数量，社交活跃者可以很多，慢热的人可以很少或为零。连接记录最多 3 项。印象用其他虚构来客会给的 3–5 个短标签，零连接时记录与印象都为空。
头像请按人设选背景色和图案。color 必须是六位十六进制色；有图案时，palette 恰好 3 个六位色，pixels 恰好 8 行，每行 8 个 0–3 数字，0 是背景，1–3 取对应色。可画花、月亮、动物剪影等。不画像素图时 palette 和 pixels 填空数组，仅用纯色。不要输出图片、链接或代码。
${mihuiRequiresPure(prefs) ? '硬性偏好：必须为纯情人设。匹配前从未在密会建立连接，connectionPeople 和 connectionCount 必须为 0，connections 和 impressions 都必须为空。' : ''}`;

export function pendingDiaryTurns(session: MihuiSession) {
    const start = session.messages.findIndex(message => message.id === session.diaryThrough);
    const turns: MihuiMessage[][] = [];
    for (const message of session.messages.slice(start + 1)) {
        if (message.role === 'user') turns.push([message]);
        else if (turns.length) turns[turns.length - 1].push(message);
    }
    return turns.filter(turn => turn.length > 1);
}

export async function writeStreetDiary(api: APIConfig, name: string, turns: MihuiMessage[][]) {
    const transcript = turns.flat().map(message => {
        const content = message.type === 'image' ? '[照片]' : message.content.slice(0, 600);
        return (message.role === 'user' ? '我' : name) + '：' + content;
    }).join('\n');
    return callGlobalApi(api, [
        { role: 'system', content: '写一段约100字的中文交友日记。以“我”的口吻，记录与在余烬酒吧结识的人之间的具体互动和细节。只依据对话，不添加未发生的事件、感情或评价。只输出日记正文。' },
        { role: 'user', content: transcript },
    ], 0.55, 600);
}

export async function generateMihuiPersona(
    api: APIConfig,
    user: UserProfile,
    prefs: MihuiPreferences,
    quickMatch = false,
    tuning: MihuiTuning = DEFAULT_MIHUI_TUNING,
    scene = '',
): Promise<MihuiPersona> {
    const preferenceText = `匹配性别：${genderLine(prefs)}\n年龄：${prefs.ageMin}-${prefs.ageMax}\n职业偏好：${prefs.occupations || '不限'}\n外貌偏好：${prefs.appearance || '不限'}\n相处风格：${prefs.style || '不限'}\n关系倾向：${prefs.relationship || '先聊天了解'}\n补充：${prefs.custom || '无'}`;
    const raw = await callGlobalApi(api, [
        {
            role: 'system',
            content: `你是虚构同城交友软件「密会」的匹配导演。生成一个有生活感、有边界、有缺点的虚构成年人物，禁止未成年人。\n${buildMihuiTuningInstruction(tuning)}\n只输出一个合法、完整的 JSON 对象。顶层字段：name, age, gender, occupation, city, appearance, personality, socialStyle, relationshipIntent, background, greeting, social。age 为数字，social 为对象，其余字段均为简短字符串。greeting 是匹配后主动发来的第一句话，要自然、短、能接话。\n${socialProfileInstruction(prefs)}\n${scene}`,
        },
        {
            role: 'user',
            content: `用户姓名：${user.name || '未命名'}\n用户资料：${user.bio || '没有填写'}\n模式：${quickMatch ? '快速匹配，优先结合用户资料推断合适对象；无法判断时随机' : '按明确偏好匹配'}\n${preferenceText}`,
        },
    ], mihuiReplyTemperature(tuning), 2600);
    return normalizePersona(extractJsonObject(raw), prefs);
}

/**
 * 快速匹配的 1/3 熟人彩蛋。random 可注入，便于锁住概率与降权规则的测试。
 * 密会为见面临时创建的角色不应再次被当成“已有熟人”抽中。
 */
export function pickMihuiFamiliar(
    characters: CharacterProfile[],
    sessions: MihuiSession[],
    random: () => number = Math.random,
): CharacterProfile | undefined {
    if (random() >= 1 / 3) return undefined;
    const generatedMeetingIds = new Set(sessions
        .filter(session => session.linkedCharacterId && session.familiar?.characterId !== session.linkedCharacterId)
        .map(session => session.linkedCharacterId as string));
    const eligible = characters.filter(character => character.name?.trim()
        && character.name !== 'New Character'
        && !generatedMeetingIds.has(character.id));
    if (!eligible.length) return undefined;

    const hitCounts = new Map<string, number>();
    sessions.slice(0, 8).forEach(session => {
        const id = session.familiar?.characterId;
        if (id) hitCounts.set(id, (hitCounts.get(id) || 0) + 1);
    });
    const latestId = sessions.find(session => session.familiar)?.familiar?.characterId;
    const weighted = eligible.map(character => ({
        character,
        weight: (latestId === character.id ? 0.12 : 1) / (1 + (hitCounts.get(character.id) || 0) * 2),
    }));
    const total = weighted.reduce((sum, item) => sum + item.weight, 0);
    let cursor = random() * total;
    for (const item of weighted) {
        cursor -= item.weight;
        if (cursor <= 0) return item.character;
    }
    return weighted[weighted.length - 1]?.character;
}

export async function generateMihuiFamiliarPersona(
    api: APIConfig,
    user: UserProfile,
    character: CharacterProfile,
    prefs: MihuiPreferences,
    familiarContinuity = '',
    tuning: MihuiTuning = DEFAULT_MIHUI_TUNING,
): Promise<MihuiPersona> {
    const raw = await callGlobalApi(api, [
        {
            role: 'system',
            content: `你是虚构同城交友软件「密会」的伪装导演。请保留成年角色的性格、说话习惯、边界与既有感情，制作一套临时交友资料。必须用新化名，职业、城市与背景可模糊或伪装，使用抽象化名头像。所有公开字段（包括主页动态、连接和标签）不得暴露真名、原职业、神经链接身份或共同经历。\n${buildMihuiTuningInstruction(tuning)}\n只输出完整 JSON。顶层字段：name, age, gender, occupation, city, appearance, personality, socialStyle, relationshipIntent, background, greeting, social。age 为数字，social 为对象，其余为简短字符串。\n${socialProfileInstruction(prefs)}`,
        },
        {
            role: 'user',
            content: `用户：${user.name || '用户'}\n用户资料：${user.bio || '未填写'}\n真实角色名（只供后台理解，严禁输出）：${character.name}\n真实角色简介：${character.description || '无'}\n真实角色核心设定：${character.systemPrompt || '无'}\n世界观与关系：${character.worldview || '无'}\n${familiarContinuity ? `真实角色与用户的连续记忆（只供后台理解，不能照抄或直接暴露身份）：\n${familiarContinuity}\n` : ''}用户当前快速匹配偏好：${genderLine(prefs)}，${prefs.ageMin}-${prefs.ageMax}岁。`,
        },
    ], mihuiReplyTemperature(tuning), 2600);
    const parsed = extractJsonObject(raw);
    const persona = normalizePersona(parsed, prefs);
    // 模型偶尔会偷懒沿用真名；本地再清一遍所有可见字段，避免开场白或背景直接穿帮。
    const trueName = character.name.trim();
    const redact = (value: string) => trueName ? value.split(trueName).join('某人') : value;
    (Object.keys(persona) as Array<keyof MihuiPersona>).forEach(key => {
        if (typeof persona[key] === 'string') (persona as any)[key] = redact(persona[key] as string);
    });
    if (!persona.name.trim() || persona.name.includes('某人')) persona.name = '林默';
    persona.social = normalizeMihuiSocial(parsed?.social, persona.name, mihuiRequiresPure(prefs), redact);
    return persona;
}

export interface MihuiReplyResult {
    bubbles: string[];
    signal: 'warm' | 'neutral' | 'cool';
    location?: { name: string; address?: string };
    transfer?: { amount: number; note?: string };
    transferAction?: 'accept' | 'return';
}

export const MIHUI_KAOMOJI = [
    '˶ᗜ - ᗜ˶ಣ', '⩌⤙⩌', 'ᗜ⩊ᗜ', 'ᗜ - ᗜ', 'ᗜ ‸ ᗜ', 'ᗜ^ᗜ', '˵>ㅿ<˵', 'ᗜ ˰ ᗜ',
    '╸▵╺', 'ᗜ⤚ᗜ', '⁃̀⩊⁃́', '⁃̀ 𐋣 ⁃́', 'ᗜ - ᗜ.', '՞⩌⌯⩌՞', '￣へ￣', 'ᗜへᗜ',
    'ᗜᴖᗜ', 'ᗜᴗᗜ', '⩌⌯⩌', 'ᗜ﹁ᗜ', 'ᗜ﹃ᗜ', 'ᗜ ֊ ᗜ', 'ᗜ◞ᗜ', 'ᗜ - ᗜꐦ',
    'ᗜ 𖥦 ᗜ', '˶ᗜ ▵ ᗜ˶', '₌ ᗜ - ᗜ ₌', '=⩌⩊⩌=', '˶ᗜ𐃷ᗜ˶ಣ', '.ᗜ ◞ ᗜ',
    '◂ ᗜ ˰ ᗜ ▾ಎ↝', '⩌⩊⩌', 'ᗜ⌯ᗜ̥̥', '՞⩌⌯⩌՞ ᶻ', 'ᗜ×ᗜ', '꒰ᐡ⩌⤙⩌ᐡ꒱',
    '=ᗜωᗜ=', '꧞ ˃ 𛱊 ˂', '૮ ៸៸៸ᗜ ~ ᗜ៸៸៸ ა', '⩌ ֊ ⩌',
] as const;

const splitReplyText = (value: unknown): string[] => {
    const text = String(value ?? '').replace(/```(?:json)?|```/gi, '').trim();
    if (!text) return [];
    const paragraphs = text.split(/\n+|\s*\|{2,}\s*/).map(item => item.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (paragraphs.length > 1) return paragraphs.slice(0, 3).map(item => item.slice(0, 420));

    const single = paragraphs[0] || text;
    const sentences = single.match(/[^。！？!?…]+[。！？!?…]*/g)?.map(item => item.trim()).filter(Boolean) || [single];
    const desired = single.length > 120 ? 3 : single.length > 58 ? 2 : 1;
    if (desired === 1 || sentences.length === 1) return [single.slice(0, 420)];
    const groups = Array.from({ length: Math.min(desired, sentences.length) }, () => '');
    sentences.forEach((sentence, index) => {
        const target = Math.min(groups.length - 1, Math.floor(index * groups.length / sentences.length));
        groups[target] += sentence;
    });
    return groups.map(item => item.trim().slice(0, 420)).filter(Boolean);
};

export function normalizeMihuiReply(raw: unknown): MihuiReplyResult {
    const parsed = typeof raw === 'string' ? (() => {
        try { return extractJsonObject(raw); } catch { return { reply: raw }; }
    })() : raw as any;
    const signal = ['warm', 'neutral', 'cool'].includes(parsed?.signal) ? parsed.signal : 'neutral';
    const candidate = Array.isArray(parsed?.bubbles) && parsed.bubbles.length > 0
        ? parsed.bubbles
        : parsed?.reply;
    const bubbles = (Array.isArray(candidate) ? candidate.flatMap(splitReplyText) : splitReplyText(candidate))
        .map(item => item.trim())
        .filter(Boolean)
        .slice(0, 3);
    const locationName = boundedText(parsed?.location?.name, '', 60);
    const location = locationName ? {
        name: locationName,
        ...(boundedText(parsed?.location?.address, '', 100) ? { address: boundedText(parsed.location.address, '', 100) } : {}),
    } : undefined;
    const transferAmount = Number(parsed?.transfer?.amount);
    const transfer = Number.isFinite(transferAmount) && transferAmount > 0 && transferAmount <= 999999
        ? { amount: Math.round(transferAmount * 100) / 100, ...(boundedText(parsed?.transfer?.note, '', 80) ? { note: boundedText(parsed.transfer.note, '', 80) } : {}) }
        : undefined;
    const transferAction = parsed?.transferAction === 'accept' || parsed?.transferAction === 'return'
        ? parsed.transferAction
        : undefined;
    return { bubbles: bubbles.length ? bubbles : ['嗯？你继续说。'], signal, location, transfer, transferAction };
}

export async function generateMihuiReply(
    api: APIConfig,
    user: UserProfile,
    session: MihuiSession,
    sourceCharacter?: CharacterProfile,
    familiarContinuity = '',
    tuning: MihuiTuning = DEFAULT_MIHUI_TUNING,
): Promise<MihuiReplyResult> {
    const history = session.messages.slice(-24).map(message => {
        if (message.type === 'image' && message.role === 'user') {
            return {
                role: message.role,
                content: [
                    { type: 'text', text: '用户发来了一张照片。请认真观察照片内容并自然回应，不要声称自己看不到。' },
                    { type: 'image_url', image_url: { url: message.content } },
                ],
            };
        }
        if (message.type === 'location') {
            const location = message.location;
            return {
                role: message.role,
                content: `[位置卡片] ${location?.name || message.content}${location?.address ? `；${location.address}` : ''}`,
            };
        }
        if (message.type === 'transfer') {
            const transfer = message.transfer;
            const actor = message.role === 'user' ? '用户' : session.persona.name;
            const status = transfer?.status === 'accepted' ? '已接收' : transfer?.status === 'returned' ? '已退回' : '待处理';
            return {
                role: message.role,
                content: transfer?.receipt
                    ? `[转账回执] ${actor}${status === '已接收' ? '接收了' : '退回了'}对方的转账 ¥${transfer?.amount || 0}`
                    : `[转账卡片] ${actor}向对方转账 ¥${transfer?.amount || 0}${transfer?.note ? `；留言：${transfer.note}` : ''}；状态：${status}`,
            };
        }
        return { role: message.role, content: message.content };
    }) as Array<{ role: 'user' | 'assistant'; content: any }>;
    const persona = session.persona;
    const access = mihuiSocialAccess(session.affinity);
    const socialContext = persona.social
        ? `\n【你的密会社交主页（匹配时的公开资料）】${JSON.stringify({
            星座: persona.social.zodiac, 签名: persona.social.signature, 动态: persona.social.posts.map(post => post.text),
            ...(access.connections ? { 连接人数: persona.social.connectionPeople, 连接次数: persona.social.connectionCount,
                连接记录: persona.social.connections } : { 近期连接: '尚未解锁' }),
            来客印象: access.impressions ? persona.social.impressions : '尚未解锁',
        })}\n用户聊起这些资料时自然回应，保持事实一致。仍锁定的主页资料请自然带过，勿编造数字、记录或评价。\n`
        : '';
    const familiar = session.familiar;
    const hiddenFamiliarPrompt = familiar && !familiar.revealedAt
        ? `\n[隐藏身份规则] 你实际上是用户神经链接里的熟人「${familiar.realName}」，当前故意使用化名「${persona.name}」。你从始至终都清楚对方是谁，也记得你们已有的关系和经历。你的真实设定如下：\n${sourceCharacter?.systemPrompt || familiar.systemPrompt}\n${sourceCharacter?.description || familiar.description}\n${sourceCharacter?.worldview || familiar.worldview || ''}\n${familiarContinuity ? `你与用户的连续记忆如下：\n${familiarContinuity}\n` : ''}必须以真实角色的性格、感情与记忆回应。身份揭晓前不能直接说出真名、头像或原职业，也不要把共同经历完整复述成证据；但绝对禁止明确声称“我们不认识”“第一次见”或真的把用户当陌生人。被试探时可以符合性格地回避、装傻、反问、调侃或露出熟悉的细节。`
        : familiar?.revealedAt
            ? `\n[身份已揭晓] 你就是「${familiar.realName}」，不再使用化名隐瞒。继续承接密会里发生的一切。${familiarContinuity ? `\n你与用户此前的连续记忆：\n${familiarContinuity}` : ''}`
            : '';
    const atCounter = session.encounter === 'bartender';
    const raw = await callGlobalApi(api, [
        {
            role: 'system',
            content: `你现在扮演「${persona.name}」，${persona.age}岁，${persona.gender}，${persona.occupation}，生活在${persona.city}。\n外貌：${persona.appearance}\n性格：${persona.personality}\n社交方式：${persona.socialStyle}\n关系倾向：${persona.relationshipIntent}\n背景：${persona.background}${hiddenFamiliarPrompt}${socialContext}\n对方叫${user.name || '用户'}，资料：${user.bio || '未填写'}。\n${buildMihuiTuningInstruction(tuning)}\n${session.encounter ? '你们在余烬酒吧相识，从现场面对面的交谈开始，跟随对话中的地点变化。' : '这是同城交友软件里的私人聊天。'}像真实的人一样回复：保留边界与主见，承接刚才的话，不复述设定，不写旁白，不替用户行动。${atCounter ? '这是吧台前的当面对话。用一句自然简短的台词接住对方的话，不发卡片、转账、位置或表情。只输出 JSON：{\"bubbles\":[\"一句台词\"],\"signal\":\"warm|neutral|cool\"}。' : `每轮必须拆成 1-3 个自然聊天气泡；每个气泡只承载一个连贯意思，不要为了凑数硬拆，也不要把长篇文字塞进一个气泡。所有人物均为成年人。\n你可以在情境自然时主动分享位置卡片，返回 location:{"name":"地点名","address":"可选地址"}；也可以偶尔主动转账，返回 transfer:{"amount":金额,"note":"可选留言"}。不要每轮都发卡片。若历史最后出现用户发来的待处理转账，你必须结合性格决定收下或退回，并返回 transferAction:"accept" 或 "return"。\n可以依据角色性格和当下情绪偶尔自然使用 0-1 个颜文字，不要每轮必用，也不要连续堆叠。可选颜文字：${MIHUI_KAOMOJI.join(' ')}\n只输出 JSON：{"bubbles":["气泡1","气泡2"],"signal":"warm|neutral|cool","location":null,"transfer":null,"transferAction":null}。bubbles 必须有 1-3 项；signal 只表示这一轮互动给你的主观感受，不直接给分。卡片或动作不需要时对应字段写 null。`}`,
        },
        ...history,
    ], mihuiReplyTemperature(tuning), 1400);
    const reply = normalizeMihuiReply(raw);
    return atCounter ? { bubbles: [reply.bubbles.join(' ')], signal: reply.signal } : reply;
}

export function buildMihuiRevealLine(character: CharacterProfile): string {
    const personality = `${character.description || ''} ${character.systemPrompt || ''}`;
    if (/毒舌|恶劣|戏谑|腹黑|傲慢|挑衅/.test(personality)) return `聊了这么久还没认出来？胆子不小。是我，${character.name}。`;
    if (/温柔|体贴|耐心|克制|治愈/.test(personality)) return `别紧张，是我，${character.name}。只是想换个方式，再认识你一次。`;
    if (/寡言|冷淡|沉稳|理性|严肃|冷静/.test(personality)) return `到这里就不瞒你了。是我，${character.name}。`;
    return `看来该重新自我介绍了——是我，${character.name}。`;
}

export function affinityDelta(signal: MihuiReplyResult['signal'], userText: string): number {
    const lengthBonus = userText.trim().length >= 12 ? 1 : 0;
    if (signal === 'warm') return 3 + lengthBonus;
    if (signal === 'cool') return -2;
    return 1;
}

export function clampAffinity(value: number): number {
    return Math.max(0, Math.min(100, Math.round(value)));
}

export function affinityStage(value: number): MihuiStage {
    if (value >= 100) return '密友';
    if (value >= 75) return '心动';
    if (value >= 50) return '暧昧';
    if (value >= 25) return '熟悉';
    return '初识';
}

export function replaceMihuiMessage(session: MihuiSession, messageId: string, replacement: MihuiMessage): MihuiSession {
    return {
        ...session,
        messages: session.messages.map(message => message.id === messageId ? replacement : message),
        updatedAt: Date.now(),
    };
}

export function removeMihuiMessage(session: MihuiSession, messageId: string): MihuiSession {
    return {
        ...session,
        messages: session.messages.filter(message => message.id !== messageId),
        updatedAt: Date.now(),
    };
}

export function mihuiMessageSummary(message: MihuiMessage): string {
    if (message.type === 'image') return '[分享照片]';
    if (message.type === 'location') return `[分享位置：${message.location?.name || message.content}]`;
    if (message.type === 'transfer') {
        const amount = message.transfer?.amount || 0;
        if (message.transfer?.receipt) return `[转账回执：${message.transfer.status === 'accepted' ? '已接收' : '已退回'} ¥${amount}]`;
        return `[转账：¥${amount}${message.transfer?.note ? `，${message.transfer.note}` : ''}，${message.transfer?.status || 'pending'}]`;
    }
    return message.content;
}

export async function summarizeMihuiEncounter(api: APIConfig, session: MihuiSession) {
    const name = session.persona.name;
    const place = session.encounter ? '余烬酒吧' : '密会';
    const lines = session.messages.map(message =>
        (message.role === 'user' ? '用户' : name) + '：' + mihuiMessageSummary(message).slice(0, 240));
    const journal = (session.diary || []).slice(0, 8).reverse().map(entry => entry.text).join('\n').slice(-2000);
    const transcript = lines.join('\n');
    const context = transcript.length > 10000 ? transcript.slice(0, 2000) + '\n…\n' + transcript.slice(-8000) : transcript;
    try {
        const summary = await callGlobalApi(api, [
            { role: 'system', content: '根据密会记录，用角色第一人称写一段约 180 字的共同回忆，保留相识场景、具体话题、彼此偏好和确实约好的事。区分双方发言，不捏造关系或承诺。只输出回忆正文。' },
            { role: 'user', content: [name, place, journal, context].join('\n') },
        ], 0.35, 600);
        return { summary: summary.slice(0, 1200), fallback: false };
    } catch {
        return { summary: [place, journal.slice(-500), lines.slice(-8).join('\n').slice(-800)].filter(Boolean).join('\n'), fallback: true };
    }
}

export function buildMihuiCharacterCard(session: MihuiSession): CharacterExportData {
    const p = session.persona;
    const recent = session.messages.slice(-18).map(m => `${m.role === 'user' ? '用户' : p.name}：${mihuiMessageSummary(m)}`).join('\n');
    const profile: CharacterProfile = {
        id: `mihui-${session.id}`,
        name: p.name,
        avatar: '',
        description: `${p.age}岁 · ${p.occupation} · ${p.city}\n${p.appearance}\n${p.personality}`,
        systemPrompt: `你是${p.name}，${p.age}岁的${p.gender}，职业是${p.occupation}，生活在${p.city}。\n外貌：${p.appearance}\n性格：${p.personality}\n社交方式：${p.socialStyle}\n关系倾向：${p.relationshipIntent}\n背景：${p.background}\n你与用户在「密会」相识，已经建立了真实连续的关系。保留自己的边界、生活与判断，不要把自己写成无条件迎合用户的工具。`,
        worldview: `相识于${session.encounter ? "余烬酒吧" : "同城交友软件「密会」"}。\n近期聊天：\n${recent}`,
        memories: recent ? [{
            id: `mihui-memory-${Date.now()}`,
            date: new Date().toISOString().slice(0, 10),
            summary: recent,
            mood: '在密会相识后逐渐熟悉',
        }] : [],
    };
    const { id: _id, memories: _memories, ...shareable } = stripSensitiveCardFields(profile);
    return { ...shareable, version: 1, type: 'sully_character_card' };
}
