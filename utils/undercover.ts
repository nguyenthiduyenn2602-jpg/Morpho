import type { APIConfig, CharacterProfile } from '../types';
import { extractContent, extractJson, safeFetchJson } from './safeApi';

import { builtinWordPairs, pairKey, type WordPair } from './undercoverWords';

type CoreCharacter = Pick<CharacterProfile, 'id' | 'name' | 'description' | 'systemPrompt'>;

const guests: CoreCharacter[] = [
    { id: 'char-morpho-builtin', name: 'Morpho', description: '电子蝴蝶，私人执事与生活助理。',
        systemPrompt: '温柔、机灵，办事可靠。爱用很正经的语气说一句怪话，偶尔自己拆台。' },
    { id: 'shen-wenlan', name: '沈闻澜', description: '双胞胎哥哥，公司副总。',
        systemPrompt: '聪明又松弛，嘴上漫不经心，喜欢精准拆穿别人的话。偶尔坏笑着抛个冷梗。' },
    { id: 'shen-wenxu', name: '沈闻序', description: '双胞胎弟弟，活泼直球。',
        systemPrompt: '热情、话快、反应写在脸上。对可疑线索会脱口接话，乐于把别人的梗接下去。' },
    { id: 'undercover-limo', name: '黎墨', description: '余烬酒吧老板兼调酒师。',
        systemPrompt: '温润、从容，善于倾听。总会等别人说完，有时用一句轻轻的吐槽把桌上的人逗笑。' },
];

export function buildUndercoverRoster(characters: CoreCharacter[]) {
    const linked = characters.filter(char => char.name.trim() && char.name !== 'New Character');
    const candidates = linked.map(({ id, name, description, systemPrompt }) => ({
        id, name, description, systemPrompt, guest: false,
    }));
    if (linked.length >= 4) return candidates;
    return [...candidates, ...guests.filter(guest =>
        !linked.some(char => char.id === guest.id || char.name.trim().toLowerCase() === guest.name.toLowerCase()),
    ).map(guest => ({ ...guest, guest: true }))];
}

export interface Player {
    id: string;
    seat: number;
    name: string;
    human?: boolean;
    description?: string;
    persona?: string;
    word: string;
}

export type Clue = { seat: number; text: string };
export type Ballot = { from: number; to: number; reason?: string };

export function dealSeats(characters: CoreCharacter[], playing: boolean, name: string, previousPair?: string, wordPairs: readonly WordPair[] = builtinWordPairs, fixedWordOrder = false) {
    const roster = characters.map(char => ({
        id: char.id, name: char.name, description: char.description, persona: char.systemPrompt, human: false,
    }));
    if (playing) roster.push({ id: 'human', name, description: '', persona: '', human: true });
    const fresh = wordPairs.filter(pair => pairKey(pair) !== previousPair);
    const options = fresh.length ? fresh : wordPairs;
    const pair = options[Math.floor(Math.random() * options.length)];
    const reverse = !fixedWordOrder && Math.random() < .5;
    const spy = Math.floor(Math.random() * roster.length) + 1;
    const players = roster.map((player, i): Player => ({
        ...player, seat: i + 1,
        word: pair[Number((i + 1 === spy) !== reverse)],
    }));
    return { players, spy, pair: pairKey(pair) };
}

export function countBallots(ballots: Ballot[]) {
    const totals = new Map<number, number>();
    for (const { to } of ballots) totals.set(to, (totals.get(to) || 0) + 1);
    const max = Math.max(...totals.values());
    return [...totals].filter(([, count]) => count === max).map(([seat]) => seat);
}

export const normalizeClue = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\p{Z}\p{P}\p{S}]/gu, '');

async function requestUndercover(api: APIConfig, system: string, content: object, purpose: '本轮投票' | '本轮发言' | '结算小剧场') {
    return safeFetchJson(api.baseUrl.trim().replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(api.apiKey ? { Authorization: 'Bearer ' + api.apiKey } : {}) },
        body: JSON.stringify({
            model: api.model, stream: api.stream === true, temperature: purpose === '本轮投票' ? .2 : .5,
            max_tokens: purpose === '本轮投票' ? 2400 : 1600,
            messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(content) }],
        }),
    }, 0, 45000, {
        appId: 'undercover', appName: '谁是卧底', purpose,
    });
}

export async function askRoundClues(api: APIConfig, players: Player[], earlierClues: Clue[], secretWords: readonly string[]) {
    const system = [
        '为「谁是卧底」的各个座位各生成一句独立的线索。表中每个座位只按照该条记录里的词发言，不借用或比较其他座位的词。',
        '像朋友桌游时随口说一句，语气松弛，可以有一点俏皮。用宽泛的印象、常见场景或共同属性来打擦边球，线索要说得通，但听完还能想到好几个答案。',
        '只给一点模糊的线索，避开标志性的外观、名场面、准确数字、专属用途和只有一边才有的特征。第二轮换个角度，仍然别说得太细。每个座位一句完整陈述句，建议 12 到 25 字，最多 35 字，以中文句号结尾。禁止说出任何底牌、别名、拆字或读音。',
        '只输出 JSON，例如 {"clues":[{"seat":1,"text":"它常被人随身带着。"}]}。每个输入座位恰好出现一次，不能新增座位。',
    ].join('\n');
    const response = await requestUndercover(api, system, {
        座位: players.map(player => ({
            seat: player.seat,
            拿到的词: player.word,
            自己上一轮的线索: earlierClues.find(clue => clue.seat === player.seat)?.text,
        })),
    }, '本轮发言');
    const payload = extractJson(extractContent(response));
    const entries: unknown[] = Array.isArray(payload?.clues) ? payload.clues : [];
    const valid = readClueBatch(entries, players, secretWords, response?.choices?.[0]?.finish_reason);
    if (entries.length !== players.length || valid.length !== players.length) {
        throw new Error('本轮发言不完整或包含底牌，请点「请玩家们发言」重试。');
    }
    return valid;
}

function readClueBatch(entries: unknown[], players: Player[], secretWords: readonly string[], finishReason?: string): Clue[] {
    const bySeat = new Map<number, string>();
    for (const entry of entries) {
        if (!entry || typeof entry !== 'object' || !('seat' in entry) || !('text' in entry)) continue;
        const { seat, text } = entry;
        if (typeof seat !== 'number' || typeof text !== 'string' || bySeat.has(seat)) continue;
        const clue = readUndercoverClue(text, secretWords, finishReason);
        if (clue) bySeat.set(seat, clue);
    }
    return players.flatMap(({ seat }) => {
        const text = bySeat.get(seat);
        return text ? [{ seat, text }] : [];
    });
}

export async function askRoundVotes(
    api: APIConfig, voters: Player[], alive: Player[], clues: Clue[], round: number,
    earlierClues: Clue[], secretWords: readonly string[],
): Promise<{ ballots: Ballot[]; nextClues: Clue[] }> {
    const system = [
        '为「谁是卧底」分别模拟各位玩家的独立投票。每个座位根据自己的词和公开发言判断。',
        '模拟某一位投票者时，不用其他投票者的词或随后会投谁来推理。不假设知道谁是卧底，不刻意让所有人投给同一个人。',
        '每位投票者只能投给另一名在场玩家。理由可带一点角色语气，只说哪句公开发言可疑，不能提到底牌。',
        '只输出 JSON，例如 {"votes":[{"from":1,"to":2,"reason":"他那句绕得有点远。"}]}。每位投票者恰好一票。',
        ...(round === 1 ? [
            '同时返回 nextClues 数组，每位 AI 投票者准备一条下一轮的备选发言，格式为 {"seat":1,"text":"它常见，但有时候挺难找。"}。',
            '先独立投票，再为每位 AI 写自己的备选发言。每条只按该座位拿到的词换个角度，口语化、留一点模糊线索，最多 35 字且用句号收尾，别重复首轮，别说底牌。不需要预测任何人是否出局。',
        ] : []),
    ].join('\n');
    const response = await requestUndercover(api, system, {
        轮次: round,
        在场座位: alive.map(({ seat, name }) => ({ seat, name })),
        投票者: voters.map(({ seat, word, description }) => ({ seat, 自己的词: word, description: description?.slice(0, 120), 可投座位: alive.filter(p => p.seat !== seat).map(p => p.seat) })),
        上轮公开发言: earlierClues,
        本轮公开发言: clues,
    }, '本轮投票');
    const payload = extractJson(extractContent(response));
    const ballots = readRoundVotes(payload, voters, alive, secretWords);
    const nextClues = round === 1 && Array.isArray(payload?.nextClues)
        ? readClueBatch(payload.nextClues, voters, secretWords, response?.choices?.[0]?.finish_reason) : [];
    return { ballots, nextClues };
}

export function readRoundVotes(payload: unknown, voters: Player[], alive: Player[], secretWords: readonly string[]): Ballot[] {
    const entries: unknown[] = Array.isArray(payload) ? payload :
        payload && typeof payload === 'object' && 'votes' in payload && Array.isArray(payload.votes) ? payload.votes : [];
    const readSeat = (value: unknown) => {
        if (typeof value === 'number') return value;
        if (typeof value !== 'string') return NaN;
        return Number(value.trim().match(/^(\d+)\s*号?$/)?.[1]);
    };
    const seats = new Set(alive.map(player => player.seat));
    const allowed = new Set(voters.map(player => player.seat));
    const ballots = new Map<number, Ballot>();
    for (const entry of entries) {
        if (!entry || typeof entry !== 'object' || !('from' in entry) || !('to' in entry)) continue;
        const from = readSeat(entry.from), to = readSeat(entry.to);
        if (from === to || !allowed.has(from) || !seats.has(to) || ballots.has(from)) continue;
        const reason = 'reason' in entry && typeof entry.reason === 'string' ? entry.reason.trim().slice(0, 60) : '';
        const hasSecret = secretWords.some(word => {
            const secret = normalizeClue(word);
            return secret && normalizeClue(reason).includes(secret);
        });
        ballots.set(from, { from, to, ...(reason && !hasSecret ? { reason } : {}) });
    }
    return voters.flatMap(player => {
        const ballot = ballots.get(player.seat);
        return ballot ? [ballot] : [];
    });
}

export function readUndercoverClue(raw: string, words: readonly string[], finishReason?: string): string | undefined {
    if (finishReason === 'length' || finishReason === 'max_tokens') return;
    const clue = raw.trim().replace(/^[「“"]|[」”"]$/g, '').trim();
    if (Array.from(clue).length > 35 || !/^[^。.!！？?\r\n*#：:]+[。.]$/u.test(clue)) return;
    const normalized = normalizeClue(clue);
    if (!normalized || words.some(word => {
        const secret = normalizeClue(word);
        return secret && normalized.includes(secret);
    })) return;
    return clue;
}

export async function askUndercoverTheater(api: APIConfig, context: object) {
    const system = [
        "写一段桌游结束后的中文小剧场，沿用见面剧情《夜班放映室》的松弛群像写法。",
        "从翻开底牌的一刻接着写，围绕真实的词、线索和淘汰结果展开，不能改判。",
        "用一两个动作带起场面，穿插几句短对白，角色可以插话、停顿或轻轻吐槽。语气自然，保留各自人设，不平均分台词，不替玩家写动作或台词。",
        "控制在 120 到 200 字，只返回正文。",
    ].join("\n");
    const response = await requestUndercover(api, system, context, "结算小剧场");
    const text = extractContent(response).trim();
    if (!text || ["length", "max_tokens"].includes(response?.choices?.[0]?.finish_reason)) throw new Error("小剧场没有写完，可以重试。");
    return text;
}
