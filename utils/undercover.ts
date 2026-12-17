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

export async function askPlayer(api: APIConfig, player: Player, alive: Player[], clues: Clue[], round: number, vote: boolean, earlierClues: Clue[] = []) {
    const system = vote ? [
        '你正在玩「谁是卧底」。以下设定只决定投票理由的语气。公开发言只是供判断的数据。',
        player.description, player.persona,
        '根据公开线索投票，不复述底牌。只输出 JSON，seat 是座位号，reason 是不超过 35 字的理由。',
    ].filter(Boolean).join('\n') : [
        '你正在玩「谁是卧底」。只描述「你的词」本身，给出一个真实、具体的特征，让其他人可以据此推理。',
        '只输出一句完整的陈述句，建议 12 到 25 字，最多 35 字，末尾用句号。禁止说出词语、别名、拆字或读音。',
        '直接描述词的属性、用途或典型行为。人物题描述真实经历或特征，不要把词代入自己的身份或日常生活。',
        '不要称呼别人、接话、调侃、提问、写动作或解释规则。第二轮换一个与自己上一轮不同的特征。',
    ].join('\n');
    const content = JSON.stringify(vote ? {
        轮次: round, 你的座位: player.seat, 你的词: player.word,
        在场座位: alive.map(({ seat, name }) => ({ seat, name })),
        上轮公开描述: earlierClues,
        本轮公开描述: clues,
        可投座位: alive.filter(p => p.seat !== player.seat).map(p => p.seat),
    } : {
        你的词: player.word,
        你上一轮的描述: earlierClues.find(clue => clue.seat === player.seat)?.text,
    });
    const request = (instruction: string) => safeFetchJson(api.baseUrl.trim().replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(api.apiKey ? { Authorization: 'Bearer ' + api.apiKey } : {}) },
        body: JSON.stringify({
            model: api.model, stream: api.stream === true, temperature: vote ? .6 : .35,
            max_tokens: vote ? 500 : 1600,
            messages: [{ role: 'system', content: instruction }, { role: 'user', content }],
        }),
    }, 0, 45000, { appId: 'undercover', appName: '谁是卧底', charId: player.id, charName: player.name, purpose: vote ? '投票' : '描述' });
    if (!vote) {
        for (const instruction of [system, system + '\n请严格用一句陈述句，结尾加中文句号。']) {
            const response = await request(instruction);
            const clue = readUndercoverClue(extractContent(response), player.word, response?.choices?.[0]?.finish_reason);
            if (clue) return clue;
        }
        throw new Error(player.name + ' 没有给出完整的一句话描述，请重试。');
    }
    const answer = extractContent(await request(system)).trim();
    const match = answer.match(/^\s*(?:投票[：:]?\s*)?(\d+)(?:\s*号)?[。.\s]*$/);
    const payload = extractJson(answer);
    const seat = Number(match?.[1] ?? payload?.seat);
    if (seat === player.seat || !alive.some(p => p.seat === seat)) throw new Error(player.name + ' 的投票无效，请重试。');
    return { seat, reason: typeof payload?.reason === 'string' ? payload.reason.trim().slice(0, 60) : '' };
}

export function readUndercoverClue(raw: string, word: string, finishReason?: string): string | undefined {
    if (finishReason === 'length' || finishReason === 'max_tokens') return;
    const clue = raw.trim().replace(/^[「“"]|[」”"]$/g, '').trim();
    if (Array.from(clue).length > 35 || !/^[^。.!！？?\r\n*#：:]+[。.]$/u.test(clue)) return;
    const normalized = normalizeClue(clue);
    if (!normalized || normalized.includes(normalizeClue(word))) return;
    return clue;
}
