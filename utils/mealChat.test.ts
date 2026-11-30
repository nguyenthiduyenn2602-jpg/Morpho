import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '../types';
import { DB } from './db';
import { applyAssistantPostProcessing, type PostProcessCtx } from './applyAssistantPostProcessing';
import { buildLifeRecordInjection, executeLifeDirectives } from './lifeRecords';
import { ChatPrompts } from './chatPrompts';
import { appendMealChatReplyCard, arrangeChatMeal, buildMealChatContext, completeQuotedMeal, confirmMealChat, isChatMealFinished, matchMealChat, mealChatReceiptKey, mealChatReplySource, mealChatSourceForTurn, mealChatStockQuantity, placeMealCardsBeforeReplies, requestedChatMeal } from './mealChat';
import { emptyMealPlannerState, loadMealPlannerState, MEAL_STORAGE_CHANGED, saveMealPlannerState, updateMealChatCharacter, type PantryItem } from './mealPlanner';

const milk: PantryItem = { id: 'whole', name: '普通牛奶', category: '奶豆', quantity: 3, unit: '盒', expiresAt: '2026-11-24' };
const skim: PantryItem = { ...milk, id: 'skim', name: '脱脂牛奶', expiresAt: '2026-12-03' };
const apple: PantryItem = { id: 'apple', name: '苹果', category: '水果', quantity: 1, unit: '个' };

function prepareStorage() {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key), setItem: (key: string, value: string) => data.set(key, value) });
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('navigator', {});
    saveMealPlannerState({ ...emptyMealPlannerState(), inventory: [milk, skim, apple] });
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('私聊吃了没', () => {
    it('两处授权共用单选设置，取消旧角色不会清掉新角色或改动库存', async () => {
        prepareStorage();
        const onChange = vi.fn();
        window.addEventListener(MEAL_STORAGE_CHANGED, onChange);
        await updateMealChatCharacter(() => 'first');
        await updateMealChatCharacter(() => 'second');
        await updateMealChatCharacter(current => current === 'first' ? undefined : current);
        expect(loadMealPlannerState().settings.chatCharacterId).toBe('second');
        expect(onChange).toHaveBeenCalledTimes(2);
        await updateMealChatCharacter(current => current === 'second' ? undefined : current);
        expect(loadMealPlannerState().settings.chatCharacterId).toBeUndefined();
        expect(loadMealPlannerState().inventory).toEqual([milk, skim, apple]);
        expect(onChange).toHaveBeenCalledTimes(3);
    });

    it.each(['', '[[LIFE:MEAL]]\n[[LIFE:MEAL]]\n'])('私聊饮食卡先于角色正文落库，重复处理不会多发（%j）', async (directive) => {
        prepareStorage();
        const state = loadMealPlannerState();
        saveMealPlannerState({ ...state, settings: { ...state.settings, chatCharacterId: 'cook' } });
        const messages: Message[] = [
            { id: 1, charId: 'cook', timestamp: 1, role: 'user', type: 'text', content: '我吃了一个苹果，两盒牛奶' },
        ];
        expect(mealChatSourceForTurn([...messages, { ...messages[0], id: 2, content: '今天还不错' }])).toBe(1);
        expect(mealChatSourceForTurn([...messages, { ...messages[0], id: 2, role: 'assistant', content: '好喝吗？' }])).toBeUndefined();
        for (const content of ['我买了3盒牛奶', '我买了3盒牛奶，花了30元']) {
            expect(mealChatReplySource({ ...messages[0], content })).toBeUndefined();
        }
        vi.spyOn(DB, 'getMessagesFromId').mockImplementation(async () => ({ messages: [...messages], totalCount: messages.length }));
        vi.spyOn(DB, 'getRecentMessagesByCharId').mockImplementation(async () => [...messages]);
        const save = vi.spyOn(DB, 'saveMessage').mockImplementation(async message => {
            const id = messages.length + 1;
            messages.push({ ...message, timestamp: message.timestamp ?? id, id });
            return id;
        });
        const sendCard = vi.fn(() => appendMealChatReplyCard('cook', 1));
        const ctx: PostProcessCtx = {
            char: { id: 'cook', name: '角色' } as PostProcessCtx['char'],
            userProfile: { name: '我' } as PostProcessCtx['userProfile'],
            emojis: [], contextMsgs: [...messages], fullMessages: [], initialData: {}, historyMsgCount: 1,
            xhsCaches: { xsecTokenCache: new Map(), noteTitleCache: new Map(), commentUserIdCache: new Map(), commentParentIdCache: new Map() },
            api: { baseUrl: '', headers: {}, effectiveApi: { baseUrl: '', apiKey: '', model: '' } },
            hooks: { setMessages: vi.fn(), addToast: vi.fn() }, instantRender: true,
            beforeReplyBubbles: sendCard,
        };
        vi.spyOn(DB, 'getAllCharacters').mockResolvedValue([ctx.char]);
        await applyAssistantPostProcessing('', ctx);
        expect(save).not.toHaveBeenCalled();
        await applyAssistantPostProcessing(directive + '好喝吗？\n下次再买。', ctx);
        expect(sendCard).toHaveBeenCalledTimes(1);
        expect(await appendMealChatReplyCard('cook', 1)).toBe(false);
        expect(messages.map(message => message.type)).toEqual(['text', 'meal_card', 'meal_card', 'text', 'text']);
        expect(messages.slice(1, 3).map(message => [message.content, message.metadata?.mealChat[0].itemIds])).toEqual([
            ['饮食 · 苹果', ['apple']], ['饮食 · 牛奶', ['whole', 'skim']],
        ]);
        expect(messages[3].content).toBe('好喝吗？');
        expect(messages[1]).toMatchObject({ role: 'assistant', type: 'meal_card', metadata: { mealChatSourceId: 1 } });
        const { apiMessages } = ChatPrompts.buildMessageHistory(messages, 10, ctx.char, ctx.userProfile, []);
        expect(apiMessages[1]).toMatchObject({ role: 'assistant', content: expect.stringContaining('你已发送饮食确认卡') });
        expect(placeMealCardsBeforeReplies(messages).map(message => message.id)).toEqual([1, 2, 3, 4, 5]);
        expect(loadMealPlannerState().inventory[0].quantity).toBe(3);
    });

    it('承接逗号分隔的食物清单，但不把后续的购买或计划识别为已吃', () => {
        const noodles: PantryItem = { ...apple, id: 'pasta', name: '意面', unit: '份' };
        expect(matchMealChat('我吃了一个苹果，两份意面，还有半盒牛奶', [apple, noodles, milk])).toEqual([
            { food: '苹果', itemIds: ['apple'], portion: { quantity: 1, unit: '个' } },
            { food: '意面', itemIds: ['pasta'], portion: { quantity: 2, unit: '份' } },
            { food: '牛奶', itemIds: ['whole'], portion: { quantity: 0.5, unit: '盒' } },
        ]);
        for (const text of ['我吃了一个苹果，两份意面留着明天吃', '我吃了一个苹果，买了两份意面']) {
            expect(matchMealChat(text, [apple, noodles]).map(match => match.food)).toEqual(['苹果']);
        }
    });

    it('只给授权角色提供饮食指令，缺少本轮匹配时不能凭指令发卡', async () => {
        prepareStorage();
        const state = loadMealPlannerState();
        saveMealPlannerState({ ...state, settings: { ...state.settings, chatCharacterId: 'cook' } });
        const cook = { id: 'cook', name: '厨师' } as PostProcessCtx['char'];
        const other = { ...cook, id: 'other' };
        expect(await buildLifeRecordInjection(cook, '我')).toContain('[[LIFE:MEAL]]');
        expect(await buildLifeRecordInjection(other, '我')).toBe('');
        const sendMealCard = vi.fn();
        const save = vi.spyOn(DB, 'saveMessage');
        expect(await executeLifeDirectives('[[LIFE:MEAL]]\n好。', other, vi.fn(), sendMealCard)).toBe('好。');
        expect(await executeLifeDirectives('[[LIFE:MEAL]]\n好。', cook, vi.fn())).toBe('好。');
        expect(sendMealCard).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
    });

    it('未说明时按一份，俩苹果和两盒牛奶各提取成两份库存单位', () => {
        expect(mealChatStockQuantity(matchMealChat('我吃了苹果', [apple])[0].portion, apple.unit)).toBe(1);
        expect(mealChatStockQuantity(matchMealChat('我吃了俩苹果', [apple])[0].portion, apple.unit)).toBe(2);
        expect(mealChatStockQuantity(matchMealChat('我吃俩苹果了', [apple])[0].portion, apple.unit)).toBe(2);
        expect(mealChatStockQuantity(matchMealChat('我喝了两盒牛奶', [milk])[0].portion, milk.unit)).toBe(2);
        expect(mealChatStockQuantity(matchMealChat('我喝了半盒牛奶', [milk])[0].portion, milk.unit)).toBe(0.5);
        expect(mealChatStockQuantity(matchMealChat('我喝了两杯牛奶', [milk])[0].portion, milk.unit)).toBeUndefined();
    });

    it('明确说一个食物时支持库存简称、括号备注和按份库存', () => {
        const puff: PantryItem = { ...apple, id: 'puff', name: '奶油泡芙（冷藏）', unit: '份' };
        const chocolate: PantryItem = { ...puff, id: 'choc', name: '巧克力泡芙' };
        const found = matchMealChat('我吃了一个泡芙', [puff, chocolate]);
        expect(found).toEqual([{ food: '泡芙', itemIds: ['puff', 'choc'], portion: { quantity: 1, unit: '个' } }]);
        expect(matchMealChat('我吃了一个奶油泡芙', [puff, chocolate])[0].itemIds).toEqual(['puff']);
        expect(mealChatStockQuantity(found[0].portion, puff.unit)).toBe(1);
        expect(mealChatStockQuantity(found[0].portion, '袋')).toBeUndefined();
    });

    it('外卖、随手买的零食和无对应库存不出扣减卡，同句明确来自冰箱的食物仍可记', () => {
        const burger: PantryItem = { ...apple, id: 'burger', name: '汉堡', unit: '份' };
        expect(matchMealChat('我吃了一个冰淇淋', [apple, burger])).toEqual([]);
        expect(matchMealChat('我吃了一个外卖点的汉堡', [burger])).toEqual([]);
        expect(matchMealChat('我点的外卖到了，我吃了一个汉堡', [burger])).toEqual([]);
        expect(matchMealChat('我吃了一个苹果，刚在楼下买的', [apple])).toEqual([]);
        expect(matchMealChat('我吃了一个随手买的苹果', [apple])).toEqual([]);
        expect(matchMealChat('吃了一个苹果？', [apple])).toEqual([]);
        expect(matchMealChat('我没点外卖，我吃了一个苹果', [apple]).map(match => match.food)).toEqual(['苹果']);
        expect(matchMealChat('外卖到了，我也吃了一个冰箱里的苹果', [apple, burger]).map(match => match.food)).toEqual(['苹果']);
    });

    it('炒饭优先匹配成品，否则分开提示米饭和原料，并保留各自的库存单位', () => {
        const lamb: PantryItem = { id: 'lamb', name: '羊肉', unit: '克', quantity: 500, category: '肉蛋' };
        const rice: PantryItem = { id: 'rice', name: '米饭', unit: '碗', quantity: 2, category: '主食' };
        const ready: PantryItem = { ...rice, id: 'ready', name: '羊肉炒饭', unit: '份' };
        const message = '我吃了一份羊肉炒饭';
        expect(matchMealChat(message, [lamb, rice])).toEqual([
            { food: '羊肉', itemIds: ['lamb'], fromDish: '羊肉炒饭' },
            { food: '米饭', itemIds: ['rice'], fromDish: '羊肉炒饭' },
        ]);
        expect(matchMealChat(message, [lamb, rice, ready])).toEqual([
            { food: '羊肉炒饭', itemIds: ['ready'], portion: { quantity: 1, unit: '份' } },
        ]);
        expect(mealChatStockQuantity(undefined, rice.unit, '羊肉炒饭')).toBe(1);
        expect(mealChatStockQuantity(undefined, lamb.unit, '羊肉炒饭')).toBeUndefined();
        expect(mealChatStockQuantity(matchMealChat('炒饭用了100克羊肉', [lamb])[0].portion, lamb.unit)).toBe(100);
    });
    it('泛称保留两种候选，明确品类只对应那一种，同时可识别两个食物', () => {
        expect(matchMealChat('我把牛奶喝了', [milk, skim])).toEqual([{ food: '牛奶', itemIds: ['whole', 'skim'] }]);
        expect(matchMealChat('我喝了脱脂牛奶和苹果', [milk, skim, apple])).toEqual([
            { food: '脱脂牛奶', itemIds: ['skim'] }, { food: '苹果', itemIds: ['apple'] },
        ]);
        for (const text of ['还没喝完牛奶', '我打算喝了牛奶再出门', '你喝了牛奶吗', '牛奶还在冰箱，我吃了面包']) {
            expect(matchMealChat(text, [milk, skim])).toEqual([]);
        }
    });

    it('同一组候选只能扣一次，并且用最新库存检测余量和单位', async () => {
        prepareStorage();
        const key = mealChatReceiptKey({ charId: 'char', id: 1, timestamp: 2000 } as Message, '牛奶');
        await expect(confirmMealChat(key, { item: skim, quantity: 4 })).rejects.toThrow('不能超过');
        await Promise.all([confirmMealChat(key, { item: skim, quantity: 2 }), confirmMealChat(key, { item: milk, quantity: 1 })]);
        expect(loadMealPlannerState().inventory.map(item => item.quantity)).toEqual([3, 1, 1]);
        expect(loadMealPlannerState().chatConsumption?.[key]).toMatchObject({ name: '脱脂牛奶', quantity: 2, unit: '盒' });
        await expect(confirmMealChat('stale', { item: { ...skim, unit: '升' }, quantity: 1 })).rejects.toThrow('库存已变动');
        await confirmMealChat('skip');
        await confirmMealChat('skip', { item: milk, quantity: 1 });
        expect(loadMealPlannerState().inventory[0].quantity).toBe(3);
    });

    it('水饺和饺子双向匹配，具体馅料优先，泛称仍保留所有候选', () => {
        const pork: PantryItem = { id: 'pork', name: '猪肉水饺', category: '冷冻', quantity: 6, unit: '个' };
        const veg: PantryItem = { ...pork, id: 'veg', name: '素馅饺子' };
        expect(matchMealChat('我吃了饺子', [pork])).toEqual([{ food: '饺子', itemIds: ['pork'] }]);
        expect(matchMealChat('我吃了水饺', [veg])).toEqual([{ food: '饺子', itemIds: ['veg'] }]);
        expect(matchMealChat('我吃了水饺', [pork, veg])).toEqual([{ food: '饺子', itemIds: ['pork', 'veg'] }]);
        expect(matchMealChat('我吃了猪肉饺子', [pork, veg])).toEqual([{ food: '猪肉饺子', itemIds: ['pork'] }]);
    });

    it('仅授权角色安排一人份晚餐，引用完成只扣一次，库存不足时整餐不扣', async () => {
        prepareStorage();
        const state = loadMealPlannerState();
        saveMealPlannerState({ ...state, settings: { ...state.settings, diners: 4, chatCharacterId: 'cook' } });
        const response = { title: '一人食', meals: [{ dishes: [{ name: '牛奶燕麦', ingredients: [
            { name: '普通牛奶', inventoryId: 'whole', quantity: 2, unit: '盒', fromStock: true },
            { name: '燕麦', quantity: 1, unit: '份', fromStock: false },
        ] }] }] };
        const fetchMock = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(response) } }] }));
        vi.stubGlobal('fetch', fetchMock);
        const api = { baseUrl: 'https://example.test/v1', apiKey: 'test', model: 'test' };
        const text = '晚上吃什么';
        const type = requestedChatMeal(text)!;
        expect(type).toBe('晚餐');
        expect(requestedChatMeal('你晚上吃什么')).toBeUndefined();
        expect(isChatMealFinished('已经吃完了！')).toBe(true);
        expect(isChatMealFinished('还没吃完')).toBe(false);
        await expect(arrangeChatMeal(api, 'other', '2026-11-22', type, text)).rejects.toThrow('授权');
        expect(fetchMock).not.toHaveBeenCalled();
        const plan = await arrangeChatMeal(api, 'cook', '2026-11-22', type, text);
        expect(plan.meals.map(meal => meal.type)).toEqual(['晚餐']);
        expect(loadMealPlannerState().chatPlans?.[0].id).toBe(plan.id);
        expect(loadMealPlannerState().inventory[0].quantity).toBe(3);
        await Promise.all([completeQuotedMeal('cook', plan.id, type), completeQuotedMeal('cook', plan.id, type)]);
        expect(loadMealPlannerState().inventory.map(item => item.quantity)).toEqual([1, 3, 1]);
        const another = await arrangeChatMeal(api, 'cook', '2026-11-22', type, text);
        await expect(completeQuotedMeal('cook', another.id, type)).rejects.toThrow('库存已不足');
        expect(loadMealPlannerState().chatPlans?.[0].completedMeals).toBeUndefined();
        expect(loadMealPlannerState().inventory[0].quantity).toBe(1);
    });

    it('仅在相关话题提供库存，并从本地日期计算三天内到期', () => {
        prepareStorage();
        const date = new Date(2026, 10, 22, 18);
        for (const content of ['下班了吗', '晚饭吃了苹果', '刚喝了牛奶', '冰箱里的牛奶我喝了', '动画怎么做']) {
            expect(buildMealChatContext({ type: 'text', content } as Message, date)).toBe('');
        }
        const context = buildMealChatContext({ type: 'text', content: '冰箱还有什么能吃' } as Message, date);
        expect(context).toContain('"临期提醒":{"名称":"普通牛奶","分区":"生鲜区","到期日":"2026-11-24"}');
        expect(buildMealChatContext({ type: 'text', content: '冷冻区有没有快到期的' } as Message, date)).not.toContain('普通牛奶');
    });
});
