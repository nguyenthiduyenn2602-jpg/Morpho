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

async function requestUndercover(api: APIConfig, system: string, content: object, purpose: '本轮投票' | '本轮发言') {
    return safeFetchJson(api.baseUrl.trim().replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(api.apiKey ? { Authorization: 'Bearer ' + api.apiKey } : {}) },
        body: JSON.stringify({
            model: api.model, stream: api.stream === true, temperature: purpose === '本轮投票' ? .6 : .5,
            max_tokens: 1600,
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
    const finishReason = response?.choices?.[0]?.finish_reason;
    const bySeat = new Map<number, string>();
    for (const entry of entries) {
        if (!entry || typeof entry !== 'object' || !('seat' in entry) || !('text' in entry)) continue;
        const { seat, text } = entry;
        if (typeof seat !== 'number' || typeof text !== 'string' || bySeat.has(seat)) continue;
        const clue = readUndercoverClue(text, secretWords, finishReason);
        if (clue) bySeat.set(seat, clue);
    }
    if (entries.length !== players.length || bySeat.size !== players.length || players.some(player => !bySeat.has(player.seat))) {
        throw new Error('本轮发言不完整或包含底牌，请点「请玩家们发言」重试。');
    }
    return players.map(player => ({ seat: player.seat, text: bySeat.get(player.seat)! }));
}

export async function askRoundVotes(
    api: APIConfig, voters: Player[], alive: Player[], clues: Clue[], round: number,
    earlierClues: Clue[], secretWords: readonly string[],
): Promise<Ballot[]> {
    const system = [
        '为「谁是卧底」分别模拟各位玩家的独立投票。每个座位只根据自己的词、自己的人设和公开发言判断。',
        '模拟某一位投票者时，不用其他投票者的词或随后会投谁来推理。不假设知道谁是卧底，不刻意让所有人投给同一个人。',
        '每位投票者只能投给另一名在场玩家。理由可带一点角色语气，只说哪句公开发言可疑，不能提到底牌。',
        '只输出 JSON，例如 {"votes":[{"from":1,"to":2,"reason":"他那句绕得有点远。"}]}。每位投票者恰好一票。',
    ].join('\n');
    const response = await requestUndercover(api, system, {
        轮次: round,
        在场座位: alive.map(({ seat, name }) => ({ seat, name })),
        投票者: voters.map(({ seat, word, description, persona }) => ({ seat, 自己的词: word, description, persona })),
        上轮公开发言: earlierClues,
        本轮公开发言: clues,
    }, '本轮投票');
    const payload = extractJson(extractContent(response));
    const entries: unknown[] = Array.isArray(payload?.votes) ? payload.votes : [];
    const seats = new Set(alive.map(player => player.seat));
    const allowed = new Set(voters.map(player => player.seat));
    const ballots = new Map<number, Ballot>();
    for (const entry of entries) {
        if (!entry || typeof entry !== 'object' || !('from' in entry) || !('to' in entry)) break;
        const { from, to } = entry;
        if (typeof from !== 'number' || typeof to !== 'number' || from === to ||
            !allowed.has(from) || !seats.has(to) || ballots.has(from)) break;
        const reason = 'reason' in entry && typeof entry.reason === 'string' ? entry.reason.trim().slice(0, 60) : '';
        const hasSecret = secretWords.some(word => {
            const secret = normalizeClue(word);
            return secret && normalizeClue(reason).includes(secret);
        });
        ballots.set(from, { from, to, ...(reason && !hasSecret ? { reason } : {}) });
    }
    if (entries.length !== voters.length || ballots.size !== voters.length || response?.choices?.[0]?.finish_reason === 'length') {
        throw new Error('本轮票型不完整或有无效票，请点「收集投票并开票」重试。');
    }
    return voters.map(player => ballots.get(player.seat)!);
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
