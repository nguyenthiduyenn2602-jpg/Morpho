import React, { useState } from 'react';
import { X } from '@phosphor-icons/react';
import { pendingDiaryTurns, type MihuiSession } from '../utils/mihui';

export default function StreetDiary({ sessions, palace, busy, record, close }: {
    sessions: MihuiSession[];
    palace: boolean;
    busy: boolean;
    record: (session: MihuiSession) => void;
    close: () => void;
}) {
    const people = sessions.filter(item => item.encounter).sort((a, b) => b.updatedAt - a.updatedAt);
    const [selected, setSelected] = useState(people[0]?.id);
    const person = people.find(item => item.id === selected);
    const count = person ? pendingDiaryTurns(person).length : 0;
    return <div className="absolute inset-0 z-[65] grid place-items-center bg-black/50 p-5 backdrop-blur-sm" onClick={close}>
        <section role="dialog" aria-label="交友日记" className="w-full max-w-sm max-h-[80%] overflow-y-auto rounded-3xl bg-[#fff4df] p-5 text-[#533522] shadow-xl"
            onClick={event => event.stopPropagation()}>
            <div className="flex items-center justify-between">
                <h2 className="font-serif font-bold text-xl">交友日记</h2>
                <button aria-label="关闭日记" className="p-2" onClick={close}><X size={20}/></button>
            </div>
            {person ? <>
                <select aria-label="选择人物" className="mt-3 w-full rounded-xl bg-[#f5e4c9] px-3 py-2" value={selected} onChange={event => setSelected(event.target.value)}>
                    {people.map(item => <option key={item.id} value={item.id}>{item.persona.name} · {item.persona.occupation}</option>)}
                </select>
                <p className="mt-4 text-xs leading-5">{palace ? '记忆宫殿轻量模型每 10 轮自动整理一次。' : '可用全局 API 手动整理，每次最多 10 轮。'}</p>
                <button disabled={!count || busy} onClick={() => record(person)}
                    className="mt-3 w-full rounded-xl py-3 bg-[#683f30] text-[#fff6de] disabled:opacity-50">
                    {busy ? '正在整理…' : count ? '整理' + (palace ? '' : ' · 全局 API') + '（' + Math.min(count, 10) + ' 轮）' : '暂无新对话'}
                </button>
                {person.diary?.map(entry => <article key={entry.through} className="border-t border-[#dbc4a8] mt-5 pt-4">
                    <time className="text-xs">{new Date(entry.date).toLocaleDateString()} · 余烬酒吧</time>
                    <p className="mt-2 text-sm leading-7 whitespace-pre-wrap break-words">{entry.text}</p>
                </article>)}
            </> : <p className="mt-4 text-sm">在余烬酒吧遇见第一个人后，就可以来这里写日记了。</p>}
        </section>
    </div>;
}
