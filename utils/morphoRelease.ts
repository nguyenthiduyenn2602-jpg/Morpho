const PREVIOUS_MORPHO_RELEASE = {
    id: 'morpho-2026-11-14', date: '2026.11.14',
    title: '让心事有回音，让故事有画面',
    subtitle: 'Morpho 热线上线 · 见面剧情配图优化',
    seenKey: 'morpho_update_2026_11_14_seen',
    path: 'updates/morpho-2026-11-14.html',
};

const MEAL_MORPHO_RELEASE = {
    id: 'morpho-2026-11-22', date: '2026.11.22',
    title: '吃了吗 2.0',
    subtitle: '私聊饮食卡片 · 确认后扣库存',
    seenKey: 'morpho_update_2026_11_22_seen',
    path: 'updates/morpho-2026-11-22.html',
};

const SOCIAL_MORPHO_RELEASE = {
    id: 'morpho-2026-12-11', date: '2026.12.11',
    title: '密会 2.5 · 社交主页',
    subtitle: '点开头像，看看 TA 的另一面',
    seenKey: 'morpho_update_2026_12_11_seen',
    path: 'updates/morpho-2026-12-11.html',
};

const STREET_MORPHO_RELEASE = {
    id: 'morpho-2026-12-16', date: '2026.12.16',
    title: '密会 3.0 · 余烬酒吧',
    subtitle: '漫游街区 · 吧台邂逅 · 交友日记',
    seenKey: 'morpho_update_2026_12_16_seen',
    path: 'updates/morpho-2026-12-16.html',
};

export const MORPHO_RELEASE = {
    id: 'morpho-2026-12-17', date: '2026.12.17',
    title: '谁是卧底 · 上线啦',
    subtitle: '和四位 AI 同桌，听线索、找卧底',
    seenKey: 'morpho_update_2026_12_17_seen',
    showOnStartup: false,
    path: 'updates/morpho-2026-12-17.html',
};

export const MORPHO_RELEASE_HISTORY = [MORPHO_RELEASE, STREET_MORPHO_RELEASE, SOCIAL_MORPHO_RELEASE, MEAL_MORPHO_RELEASE, PREVIOUS_MORPHO_RELEASE];

let dismissedInSession = false;
export function shouldShowMorphoRelease(): boolean {
    if (MORPHO_RELEASE.showOnStartup === false || dismissedInSession) return false;
    try { return localStorage.getItem(MORPHO_RELEASE.seenKey) !== '1'; } catch { return true; }
}
export function dismissMorphoRelease(): void {
    dismissedInSession = true;
    try { localStorage.setItem(MORPHO_RELEASE.seenKey, '1'); } catch { /* session guard prevents repeated popups */ }
}
