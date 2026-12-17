import { topicWords } from './undercoverTopicWords';
import type { APIConfig } from '../types';
import { extractContent, extractJson, safeFetchJson } from './safeApi';

export type WordPair = readonly [string, string];

// 部分常见词对参考 https://cooljev.com/guides/undercover-game-words-list/
const starterPairs: readonly WordPair[] = [
    ['奶茶', '拿铁'], ['地铁', '轻轨'], ['扇子', '雨伞'], ['狐狸', '小狗'],
    ['邮票', '明信片'], ['煎饼', '蛋卷'], ['水母', '章鱼'], ['雪人', '沙堡'],
    ['窗帘', '屏风'], ['烟花', '流星'], ['电影院', '剧院'], ['滑板', '冲浪板'],
    ['糯米饭', '粽子'], ['台灯', '手电筒'], ['铃铛', '风铃'], ['地图', '指南针'],
    ['饭团', '三明治'], ['饺子', '馄饨'], ['闹钟', '秒表'], ['桥', '隧道'],
    ['食堂', '餐厅'], ['歌手', '演员'], ['抱枕', '坐垫'], ['蒸饺', '小笼包'],
    ['曲奇', '司康'], ['米酒', '果酒'], ['柚子', '橘子'], ['烤鸭', '烧鹅'],
    ['酥皮派', '蛋挞'], ['寿喜锅', '关东煮'], ['冻梨', '水果冰沙'], ['年糕', '汤圆'],
    ['玻璃杯', '马克杯'], ['书签', '便签'], ['饭盒', '保温桶'], ['钥匙扣', '手机挂绳'],
    ['订书机', '回形针'], ['竹篮', '帆布袋'], ['软尺', '卷尺'], ['磁铁', '吸盘'],
    ['候车室', '登机口'], ['动物园', '水族馆'], ['花店', '苗圃'], ['灯塔', '瞭望台'],
    ['天文馆', '气象站'], ['民宿', '青旅'], ['面包房', '甜品铺'], ['凉亭', '走廊'],
    ['翻译', '导游'], ['牙医', '兽医'], ['花艺师', '园艺师'], ['摄影师', '画家'],
    ['化妆师', '造型师'], ['主持人', '配音员'], ['棋手', '牌手'], ['鼓手', '贝斯手'],
    ['迷路', '迟到'], ['顺风', '顺流'], ['借条', '收据'], ['口令', '暗号'],
    ['采访', '问卷'], ['首映', '试映'], ['约会', '聚餐'], ['开幕式', '颁奖礼'],
];

export function pairKey(pair: WordPair) {
    return [...pair].sort().join('|');
}

export const wordTopics = Object.keys(topicWords) as (keyof typeof topicWords)[];
export type WordTopic = typeof wordTopics[number] | '混合' | 'AI 新词' | '自定义';

// 保留原始词表，抽签时避开明确的别名或容易当作同一个答案的词对。
const indistinguishable = new Set<WordPair>([
    ['哆啦A梦', '机器猫小叮当'], ['高铁', '动车'], ['水母', '海蜇'],
    ['胡同', '巷子'], ['网红', '主播'], ['厨师', '面点师'],
    ['猫', '狸花猫'], ['猪', '野猪'], ['马', '斑马'], ['青蛙', '牛蛙'],
    ['轮胎', '备胎'], ['电池', '纽扣电池'], ['关注', '取关'],
]);
const excluded = new Set([...indistinguishable].map(pairKey));

function uniquePairs(pairs: readonly WordPair[]) {
    const unique = new Map<string, WordPair>();
    for (const pair of pairs) {
        const key = pairKey(pair);
        if (!excluded.has(key) && !unique.has(key)) unique.set(key, pair);
    }
    return [...unique.values()];
}

export const builtinWordPairs = uniquePairs([...starterPairs, ...Object.values(topicWords).flat()]);

export function wordsFor(topic: WordTopic, saved: readonly WordPair[]) {
    if (topic === 'AI 新词') return saved;
    if (topic === '自定义') return [];
    if (topic === '混合') return [...builtinWordPairs, ...saved];
    return uniquePairs(topicWords[topic]);
}

export function validateWordPairs(raw: unknown, existing: readonly WordPair[]): WordPair[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set(existing.map(pairKey));
    const pairs: WordPair[] = [];
    for (const item of raw.slice(0, 96)) {
        if (!Array.isArray(item) || item.length !== 2 || item.some(word => typeof word !== 'string')) continue;
        const [a, b] = item.map(word => word.trim());
        if (!/^[\p{Script=Han}]{1,7}$/u.test(a) || !/^[\p{Script=Han}]{1,7}$/u.test(b)) continue;
        if (a.includes(b) || b.includes(a)) continue;
        const pair: WordPair = [a, b];
        const key = pairKey(pair);
        if (seen.has(key) || excluded.has(key)) continue;
        seen.add(key);
        pairs.push(pair);
    }
    return pairs;
}

export function parseJudgeWords(input: string) {
    const pairs: WordPair[] = [];
    const badLines: number[] = [];
    let duplicates = 0;
    const seen = new Set<string>();
    input.split(/\r?\n/).forEach((line, index) => {
        if (!line.trim()) return;
        const [a, b, ...extra] = line.split('--').map(word => word.trim());
        if (!a || !b || extra.length || a.normalize('NFKC').toLowerCase() === b.normalize('NFKC').toLowerCase()) {
            badLines.push(index + 1);
            return;
        }
        const pair: WordPair = [a, b];
        const key = pairKey([a.normalize('NFKC').toLowerCase(), b.normalize('NFKC').toLowerCase()]);
        if (seen.has(key)) { duplicates++; return; }
        seen.add(key);
        pairs.push(pair);
    });
    return { pairs, badLines, duplicates };
}

export async function generateWordPairs(api: APIConfig, saved: readonly WordPair[]) {
    const existing = [...builtinWordPairs, ...saved];
    const response = await safeFetchJson(api.baseUrl.trim().replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(api.apiKey ? { Authorization: 'Bearer ' + api.apiKey } : {}) },
        body: JSON.stringify({
            model: api.model, stream: api.stream === true, temperature: .8, max_tokens: 1600,
            messages: [{
                role: 'system',
                content: '为「谁是卧底」出 8 组中文词对，覆盖饮食、日用品、地点、职业、活动等主题。选两个大家都熟悉的具体概念，处于相近的分类层级，至少有一个真实且具体的共同点，同时在用途、形态、来源或使用情境上有一个可用两轮描述慢慢发现的差异。避免完全不相关、同义词、地区别称、上下位词、单向包含、冷僻专名和只有字形相似的词。只输出 JSON 对象，字段 pairs 为二维数组，每组只含两个 1 到 7 字的中文词，不附说明。',
            }, { role: 'user', content: '避开已收录的词对，也不要交换词序后重复出题。' + JSON.stringify([...builtinWordPairs.slice(0, 20), ...saved.slice(-40)]) }],
        }),
    }, 0, 45000, { appId: 'undercover', appName: '谁是卧底', purpose: '生成词对' });
    const parsed = extractJson(extractContent(response));
    const pairs = validateWordPairs(parsed?.pairs, existing);
    if (!pairs.length) throw new Error('这次没有可用的新词对，请重试。');
    return pairs.slice(0, 8);
}
