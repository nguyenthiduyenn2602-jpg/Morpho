import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowClockwise, ArrowLeft, BookOpen, Heart, IdentificationCard, PaperPlaneTilt, PencilSimple, X } from '@phosphor-icons/react';
import { affinityStage, mihuiMessageSummary, type MihuiSession } from '../utils/mihui';
import { bartenderImage } from './MihuiStreet';
import './LimoScene.css';

interface Props {
    session: MihuiSession;
    busy: boolean;
    back: () => void;
    profile: () => void;
    card: () => void;
    meetup: () => void;
    regenerate: (editedText?: string) => Promise<boolean | undefined>;
    submit: (text: string) => Promise<boolean>;
}

export default function LimoScene({ session, busy, back, profile, card, meetup, regenerate, submit }: Props) {
    const [writing, setWriting] = useState(false);
    const [text, setText] = useState('');
    const [history, setHistory] = useState(false);
    const [edit, setEdit] = useState<string | null>(null);
    const log = useRef<HTMLDivElement>(null);
    const last = session.messages[session.messages.length - 1];
    const previous = [...session.messages].reverse().find(m => m.role === 'user');
    const canRetry = last?.role === 'assistant' && Boolean(previous);
    useLayoutEffect(() => {
        if (history && log.current) log.current.scrollTop = log.current.scrollHeight;
    }, [history, last?.id, edit !== null]);

    const latest = [...session.messages].reverse().find(m => m.role === 'assistant' && (!m.type || m.type === 'text'));
    const line = latest?.turnId
        ? session.messages.filter(m => m.turnId === latest.turnId && m.type === 'text').map(m => m.content).join(' ')
        : latest?.content || session.persona.greeting;

    async function send() {
        const content = text.trim();
        if (!content || busy) return;
        setWriting(false);
        if (await submit(content)) setText('');
        else setWriting(true);
    }

    return <div className="limo-scene" style={{'--bar-art': "url(./mihui/bar.webp)"} as React.CSSProperties}>
        <img src={bartenderImage} alt="黎墨" className="limo-art"/>
        <nav>
            <button aria-label="返回" disabled={busy} onClick={back}><ArrowLeft/></button>
            <button onClick={profile}>黎墨</button>
            <button className="limo-tool" onClick={() => setHistory(true)}><BookOpen/>聊天记录</button>
        </nav>
        <aside aria-label={'好感度 ' + session.affinity}>
            <Heart weight="fill"/>
            <strong>{session.affinity}</strong>
            <div role="meter" aria-valuenow={session.affinity} aria-valuemin={0} aria-valuemax={100} aria-label="好感度">
                <i style={{height: session.affinity + '%'}}/>
            </div>
            {affinityStage(session.affinity)}
            {(session.graduatedAt || session.affinity >= 100) && <button aria-label="角色卡" onClick={card}><IdentificationCard/></button>}
        </aside>
        <section>
            <header>
                <b>{writing ? '我' : '黎墨'}</b>
                {writing ? <button aria-label="收起输入" onClick={() => setWriting(false)}><X/></button> : canRetry
                    ? <button className="limo-tool" disabled={busy} onClick={() => void regenerate()}><ArrowClockwise/>重新生成</button>
                    : <span>余烬 · 吧台</span>}
            </header>
            <div className="limo-line">
                {writing ? <textarea autoFocus aria-label="回复黎墨" placeholder="想对他说什么？" value={text}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            void send();
                        }
                    }}/> : <p key={latest?.id} aria-live="polite">{busy ? '…' : line}</p>}
                <button aria-label={writing ? '发送' : '写回复'} disabled={busy || (writing && !text.trim())}
                    onClick={() => writing ? void send() : setWriting(true)}>
                    {writing ? <PaperPlaneTilt weight="fill"/> : <PencilSimple/>}
                </button>
            </div>
        </section>
        {history && <article role="dialog" aria-label="聊天记录">
            <header>
                <b>聊天记录</b>
                <button onClick={meetup} disabled={busy || edit !== null}>见面</button>
                <button aria-label="关闭记录" onClick={() => { setHistory(false); setEdit(null); }}><X/></button>
            </header>
            <div ref={log} className="limo-log">
                {session.messages.map(m => <p key={m.id}>
                    <small>{m.role === 'user' ? '我' : '黎墨'}</small>
                    {mihuiMessageSummary(m)}
                </p>)}
            </div>
            {canRetry && <footer>
                {edit === null ? <>
                    {previous && (!previous.type || previous.type === 'text') &&
                        <button className="limo-tool" disabled={busy} onClick={() => setEdit(previous.content)}><PencilSimple/>修改上一句</button>}
                    <button className="limo-tool" disabled={busy} onClick={() => void regenerate()}><ArrowClockwise/>重新生成</button>
                </> : <>
                    <textarea autoFocus aria-label="修改上一句" disabled={busy} value={edit} onChange={e => setEdit(e.target.value)}/>
                    <button className="limo-tool" disabled={busy} onClick={() => setEdit(null)}>取消</button>
                    <button className="limo-tool" disabled={busy || !edit.trim()} onClick={async () => {
                        if (await regenerate(edit)) setEdit(null);
                    }}>{busy ? '生成中…' : '修改并重新生成'}</button>
                </>}
            </footer>}
        </article>}
    </div>;
}
