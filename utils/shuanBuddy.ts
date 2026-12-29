import { DB } from './db';

const BUDDY = 'morpho.shuan.buddy';
const BAG = 'morpho.shuan.gifts.v1';
export type Battle = { level: number; done: number; total: number; left: number; full: boolean };
export function buddyId() {
  try { return localStorage.getItem(BUDDY) || ''; } catch { return ''; }
}
export function selectBuddy(id: string) {
  if (id) localStorage.setItem(BUDDY, id);
  else localStorage.removeItem(BUDDY);
}
export function reportBattle(charId: string, battle: Battle) {
  const { level, done, total, left, full } = battle;
  const status = done === total ? '过关啦！' : full ? '暂存盘满了，快来救场！' : '还剩 ' + left + ' 盘。';
  return DB.saveMessage({ charId, role: 'user', type: 'text',
    content: '【大壮爱消除 · 战况】我在第 ' + level + ' 关，已完成 ' + done + '/' + total + ' 单，' + status,
    metadata: { shuan: { kind: 'battle', ...battle } },
  });
}

export function requestsGift(charId: string, text: string) {
  return !!charId && charId === buddyId() && /^给我也整一个[！!。~～]*$/.test(text.trim());
}

export async function sendGift(charId: string, requestId: number) {
  const raw = localStorage.getItem(BAG);
  const bag = raw ? JSON.parse(raw) : { counts: [0,0,0,0] };
  if (bag.lastRequest === requestId) return;
  const updated = JSON.stringify({ lastRequest: requestId, counts: bag.counts.map((n: number) => n + 6) });
  localStorage.setItem(BAG, updated);
  try {
    await DB.saveMessage({ charId, role: 'assistant', type: 'text',
      content: '【大壮爱消除 · 搭子补给】给你整了一整套！撤回、加位、洗牌、补单各 6 个，已经放进背包啦。',
      metadata: { shuan: { kind: 'gift', requestId, amount: 6 } },
    });
  } catch (error) {
    if (localStorage.getItem(BAG) === updated) {
      if (raw) localStorage.setItem(BAG, raw);
      else localStorage.removeItem(BAG);
    }
    throw error;
  }
}
