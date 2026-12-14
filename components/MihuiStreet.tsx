import React, { useState } from 'react';
import { ArrowLeft, Notebook, Coin, Martini, MicrophoneStage, Users, X } from '@phosphor-icons/react';
import './MihuiStreet.css';

export type Encounter = 'bartender' | 'singer' | 'table';
export const bartenderImage = './mihui/limo.webp';
const walletKey = 'morpho_mihui_street_v1';
const ticket = 80;
export function streetDay() {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-');
}

function readWallet() {
    let data;
    try {
        data = JSON.parse(localStorage.getItem(walletKey) || '{}') || {};
    } catch {
        return { coins: 0, claimed: undefined, inside: false };
    }
    return {
        coins: Number.isSafeInteger(data.coins) ? data.coins : 0,
        claimed: data.claimed as string | undefined,
        inside: data.inside === true,
    };
}

export default function MihuiStreet({ close, meet, openDiary }: {
    openDiary: () => void;
    close: () => void;
    meet: (kind: Encounter) => void;
}) {
    const [wallet, setWallet] = useState(readWallet);
    const [panel, setPanel] = useState<'info' | 'limo' | 'exit'>();
    const [error, setError] = useState('');
    const today = streetDay();
    const canClaim = wallet.claimed !== today;
    const atBar = wallet.inside;
    const hide = () => { setPanel(undefined); setError(''); };

    function transact(action: 'claim' | 'enter' | 'exit') {
        try {
            const next = readWallet();
            const day = streetDay();
            if (action === 'claim' && next.claimed !== day) {
                next.claimed = day;
                next.coins += 200;
            }
            if (action === 'enter' && !next.inside) {
                if (next.coins < ticket) {
                    setWallet(next);
                    setError('街区币不足，请先领取每日补给。');
                    return;
                }
                next.coins -= ticket;
                next.inside = true;
            }
            if (action === 'exit') next.inside = false;
            localStorage.setItem(walletKey, JSON.stringify(next));
            setWallet(next);
            setError('');
            if (action !== 'claim') hide();
        } catch {
            setError('街区钱包保存失败，请检查本地存储。');
        }
    }

    const claim = canClaim && <button className="ms-claim" onClick={() => transact('claim')}>每日领取 +200</button>;
    return <div className="mh-street" style={{backgroundImage: atBar ? 'url(./mihui/bar.webp)' : 'url(./mihui/street.webp)'}}>
        <div className="ms-top">
            <button aria-label="返回" onClick={() => atBar ? setPanel('exit') : close()}><ArrowLeft size={19}/></button>
            <strong>{atBar ? '余烬酒吧' : '漫游街区'}</strong>
            <span><Coin size={19} weight="duotone"/> {wallet.coins}</span>
            {claim}
        </div>
        {atBar ? <>
            <button className="ms-pin" style={{ left:'24%', top:'39%' }} onClick={() => setPanel('limo')}><Martini/>吧台独饮</button>
            <button className="ms-pin" style={{ left:'72%', top:'24%' }} onClick={() => meet('singer')}><MicrophoneStage/>听歌</button>
            <button className="ms-pin" style={{ left:'76%', top:'50%' }} onClick={() => meet('table')}><Users/>随机拼桌</button>
        </> : <button className="ms-pin" style={{ left:'32%', top:'35%' }} onClick={() => setPanel('info')}><Martini/>余烬酒吧</button>}
        {!panel && <button className="ms-journal" aria-label="交友日记" onClick={openDiary}>
            <Notebook size={23} weight="duotone"/>交友日记
        </button>}
        {error && !panel && <p role="alert">{error}</p>}
        {panel && <div className="ms-overlay" onClick={hide}>
            {panel === 'limo' && <img src={bartenderImage} alt="黎墨"/>}
            <section role="dialog" aria-modal="true" aria-label={panel === 'limo' ? '黎墨' : '余烬酒吧'} onClick={e => e.stopPropagation()}>
                <button className="ms-close" aria-label="关闭" onClick={hide}><X size={19}/></button>
                {panel === 'info' ? <>
                    <small>AFTERGLOW</small>
                    <h2>余烬酒吧</h2>
                    <p>沿着红色雨棚下的台阶往里走。驻唱刚试完音，吧台边还空着一把高脚椅。</p>
                    {['心动氛围','交友质量','消费层级'].map((label, i) => {
                        const score = [5, 3.5, 4][i];
                        return <div className="ms-rating" key={label}>{label}
                            <span aria-label={score + ' 星'} style={{'--rating': score * 20 + '%'} as React.CSSProperties}>★★★★★</span>
                        </div>;
                    })}
                    <div className="ms-cost">入场门票 <Coin size={18}/> 80 <em>余额 {wallet.coins}</em></div>
                    {claim}
                    {wallet.coins < ticket && !canClaim && <p>街区币不足，明天再来领取吧。</p>}
                    <button className="ms-action" disabled={wallet.coins < ticket} onClick={() => transact('enter')}>进入</button>
                </> : panel === 'limo' ? <>
                    <small>店主 · 调酒师</small>
                    <h2>黎墨</h2>
                    <p>「想喝点什么？还没想好也没关系，先坐一会儿。」</p>
                    <button className="ms-action" onClick={() => meet('bartender')}>坐到吧台边</button>
                </> : <>
                    <h2>离开余烬？</h2>
                    <p>再次进场需要 80 街区币。</p>
                    <button className="ms-action" onClick={() => transact('exit')}>返回街区</button>
                    <button className="ms-claim" onClick={close}>保留门票，回到密会</button>
                </>}
                {error && <p role="alert">{error}</p>}
            </section>
        </div>}
    </div>;
}
