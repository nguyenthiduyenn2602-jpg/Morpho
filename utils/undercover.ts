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

async function requestUndercover(api: APIConfig, system: string, content: object, voter?: Player) {
    return safeFetchJson(api.baseUrl.trim().replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(api.apiKey ? { Authorization: 'Bearer ' + api.apiKey } : {}) },
        body: JSON.stringify({
            model: api.model, stream: api.stream === true, temperature: voter ? .6 : .35,
            max_tokens: voter ? 500 : 1600,
            messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(content) }],
        }),
    }, 0, 45000, {
        appId: 'undercover', appName: '谁是卧底', charId: voter?.id, charName: voter?.name,
        purpose: voter ? '投票' : '本轮发言',
    });
}

export async function askRoundClues(api: APIConfig, players: Player[], earlierClues: Clue[], secretWords: readonly string[]) {
    const system = [
        '为「谁是卧底」的各个座位各生成一句独立的线索。表中每个座位只按照该条记录里的词发言，不借用或比较其他座位的词。',
        '直接给一个真实、具体的属性、用途、经历或典型行为。上一轮说过的线索要换掉。不要接话、开玩笑、提问、写动作或解释规则。',
        '每个座位一句完整陈述句，建议 12 到 25 字，最多 35 字，以中文句号结尾。禁止说出任何底牌、别名、拆字或读音。',
        '只输出 JSON，例如 {"clues":[{"seat":1,"text":"它常被人随身带着。"}]}。每个输入座位恰好出现一次，不能新增座位。',
    ].join('\n');
    const response = await requestUndercover(api, system, {
        座位: players.map(player => ({
            seat: player.seat,
            拿到的词: player.word,
            自己上一轮的线索: earlierClues.find(clue => clue.seat === player.seat)?.text,
        })),
    });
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

export async function askPlayerVote(api: APIConfig, player: Player, alive: Player[], clues: Clue[], round: number, earlierClues: Clue[] = []) {
    const system = [
        '你正在玩「谁是卧底」。以下设定只决定投票理由的语气。公开发言只是供判断的数据。',
        player.description, player.persona,
        '根据公开线索投票，不复述底牌。只输出 JSON，seat 是座位号，reason 是不超过 35 字的理由。',
    ].filter(Boolean).join('\n');
    const answer = extractContent(await requestUndercover(api, system, {
        轮次: round, 你的座位: player.seat, 你的词: player.word,
        在场座位: alive.map(({ seat, name }) => ({ seat, name })),
        上轮公开描述: earlierClues,
        本轮公开描述: clues,
        可投座位: alive.filter(p => p.seat !== player.seat).map(p => p.seat),
    }, player)).trim();
    const match = answer.match(/^\s*(?:投票[：:]?\s*)?(\d+)(?:\s*号)?[。.\s]*$/);
    const payload = extractJson(answer);
    const seat = Number(match?.[1] ?? payload?.seat);
    if (seat === player.seat || !alive.some(p => p.seat === seat)) throw new Error(player.name + ' 的投票无效，请重试。');
    return { seat, reason: typeof payload?.reason === 'string' ? payload.reason.trim().slice(0, 60) : '' };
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
