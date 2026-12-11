import React, { useEffect, useRef, useState } from 'react';
import { CaretLeft, CaretRight, LockSimple, Question, X } from '@phosphor-icons/react';
import { MIHUI_SOCIAL_UNLOCK, affinityStage, mihuiAvatarColor, mihuiSocialAccess, type MihuiSession } from '../utils/mihui';

export function MihuiPixelAvatar({ session, size }: { session: MihuiSession; size: string }) {
    const avatar = session.persona.social?.avatar;
    const color = avatar?.color || mihuiAvatarColor(session.id);
    const canvas = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const ctx = canvas.current?.getContext('2d');
        if (!avatar || !ctx) return;
        avatar.pixels.forEach((row, y) => {
            Array.from(row).forEach((pixel, x) => {
                ctx.fillStyle = avatar.palette[Number(pixel) - 1] || color;
                ctx.fillRect(x, y, 1, 1);
            });
        });
    }, [avatar, color]);
    const className = `${size} block shrink-0 rounded-full border border-white object-cover shadow-sm`;
    return avatar?.pixels.length
        ? <canvas ref={canvas} aria-hidden="true" className={className} width={8} height={8} style={{ imageRendering: 'pixelated', backgroundColor: color }} />
        : <span aria-hidden="true" className={className} style={{ backgroundColor: color }} />;
}

const tabs = ['最近动态', '近期连接', '印象标签'];

export default function MihuiSocialSheet({ session, name, avatar, onClose, onRemove }: {
    session: MihuiSession;
    name: string;
    avatar: React.ReactNode;
    onClose: () => void;
    onRemove: () => void;
}) {
    const [page, setPage] = useState(0);
    const touch = useRef<{ x: number; y: number }>();
    const content = useRef<HTMLDivElement>(null);
    const persona = session.persona;
    const social = persona.social;
    const access = mihuiSocialAccess(session.affinity);
    const hidden = session.familiar && !session.familiar.revealedAt;
    const dateLabel = (daysAgo: number) => {
        const date = new Date(session.createdAt);
        date.setDate(date.getDate() - daysAgo);
        return date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
    };
    const turnTo = (index: number) => setPage(Math.max(0, Math.min(tabs.length - 1, index)));
    useEffect(() => { if (content.current) content.current.scrollTop = 0; }, [page]);
    const card = 'rounded-2xl border border-[var(--mh-border)] bg-[var(--mh-panel)] px-4 py-3';
    const empty = (label: string) => <p className={`${card} py-7 text-center text-xs text-[var(--mh-muted)]`}>{label}</p>;
    const locked = (threshold: number) => <div className={`${card} py-6 text-center`}>
        <LockSimple size={24} className="mx-auto text-[var(--mh-accent)]" />
        <p className="mt-2 text-sm font-bold">好感度 {threshold} · {affinityStage(threshold)}解锁</p>
        <p className="mt-1 text-xs text-[var(--mh-muted)]">当前好感度 {session.affinity} / {threshold}</p>
    </div>;

    return (
        <div className="absolute inset-0 z-40 flex items-end bg-black/35 backdrop-blur-sm" onClick={onClose}>
            <section role="dialog" aria-modal="true" aria-labelledby="mihui-social-name" onClick={event => event.stopPropagation()}
                onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
                className="flex max-h-[90%] min-h-0 w-full flex-col overflow-hidden rounded-t-[1.75rem] bg-[var(--mh-bg)] text-[var(--mh-text)] shadow-2xl">
                <header className="relative shrink-0 px-5 pb-4 pt-3 text-white"
                    style={{ background: 'radial-gradient(ellipse at top right,var(--mh-hero-3),transparent 68%),linear-gradient(110deg,var(--mh-hero-1),var(--mh-hero-2))' }}>
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-bold tracking-widest">社交主页</p>
                        <button type="button" aria-label="关闭社交主页" autoFocus onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full border border-white/30"><X size={18} /></button>
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                        {avatar}
                        <div className="min-w-0">
                            <h3 id="mihui-social-name" className="break-words text-2xl font-bold" style={{ fontFamily: 'Georgia, "Songti SC", SimSun, serif' }}>{name}</h3>
                            <p className="mt-1 text-xs text-white/85">{persona.age} 岁{social?.zodiac && ` · ${social.zodiac}`}{session.familiar?.revealedAt && ` · 曾用化名 ${persona.name}`}</p>
                        </div>
                    </div>
                    {social?.signature && <p className="mt-3 break-words border-l-2 border-white/40 pl-2.5 text-xs leading-5">{social.signature}</p>}
                </header>
                <div className="flex min-h-0 flex-1 flex-col px-4 pb-3 pt-3" style={{ paddingBottom: 'max(.75rem, env(safe-area-inset-bottom))' }}>
                    <div role="tablist" aria-label="社交主页分页" className="grid shrink-0 grid-cols-3 gap-1 rounded-xl bg-[var(--mh-soft)] p-1">
                        {tabs.map((label, index) => <button key={label} id={`mh-social-tab-${index}`} type="button" role="tab"
                            aria-controls="mh-social-page" aria-selected={page === index} onClick={() => turnTo(index)}
                            className={`flex min-w-0 items-center justify-center gap-0.5 rounded-lg py-2 text-xs text-[var(--mh-accent)] ${page === index ? 'bg-[var(--mh-panel)] font-bold shadow-sm' : ''}`}>
                            {((index === 1 && !access.connections) || (index === 2 && !access.impressions)) && <LockSimple size={11} aria-label="未解锁" />}
                            {label}
                        </button>)}
                    </div>
                    <div id="mh-social-page" ref={content} role="tabpanel" aria-labelledby={`mh-social-tab-${page}`}
                        className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pb-1 text-sm"
                        style={{ height: 'min(290px, 38dvh)', touchAction: 'pan-y' }}
                        onTouchStart={event => { const point = event.touches[0]; touch.current = { x: point.clientX, y: point.clientY }; }}
                        onTouchCancel={() => { touch.current = undefined; }}
                        onTouchEnd={event => {
                            const start = touch.current;
                            touch.current = undefined;
                            if (!start) return;
                            const point = event.changedTouches[0];
                            const dx = point.clientX - start.x;
                            if (Math.abs(dx) > 55 && Math.abs(dx) > 1.4 * Math.abs(point.clientY - start.y)) turnTo(page + (dx < 0 ? 1 : -1));
                        }}>
                        {page === 0 && (social?.posts.length ? social.posts.map((post, i) => <article key={i} className={card}>
                            <p className="text-[11px] text-[var(--mh-muted)]">{dateLabel(post.daysAgo)}</p>
                            <p className="mt-1 break-words text-[13px] leading-6">{post.text}</p>
                        </article>) : empty('暂无公开动态'))}
                        {page === 1 && (!access.connections ? locked(MIHUI_SOCIAL_UNLOCK.connections) : social ? <>
                            <div className={`${card} grid grid-cols-2 text-center`}>
                                {[[social.connectionPeople, '近 30 天连接人数'], [social.connectionCount, '近 30 天连接次数']].map(([value, label]) => <div key={label} className="last:border-l last:border-[var(--mh-border)]">
                                    <strong className="block text-2xl tabular-nums text-[var(--mh-accent)]">{value}</strong><span className="text-[11px] text-[var(--mh-muted)]">{label}</span>
                                </div>)}
                            </div>
                            <h4 className="px-1 text-xs font-bold">匹配前的近期连接记录</h4>
                            {social.connections.length ? <ul>{social.connections.map((entry, i) => <li key={i}
                                className="flex items-center justify-between gap-2 border-b border-[var(--mh-border)] px-1 py-2 text-xs">
                                <div className="min-w-0 break-words"><strong>{entry.nickname}</strong><p className="text-[11px] text-[var(--mh-muted)]">{dateLabel(entry.daysAgo)}</p></div>
                                <span className="shrink-0 text-[var(--mh-muted)]">{entry.note}</span>
                            </li>)}</ul> : empty(social.connectionPeople ? '暂无公开连接记录' : '暂无历史连接')}
                        </> : empty('暂无公开连接数据'))}
                        {page === 2 && (!access.impressions ? locked(MIHUI_SOCIAL_UNLOCK.impressions) : social?.impressions.length ? <div className={card}>
                            <h4 className="text-xs font-bold">其他来客留下的印象</h4>
                            <ul className="mt-3 flex flex-wrap gap-2">{social.impressions.map(tag => <li key={tag} className="rounded-full bg-[var(--mh-soft)] px-3 py-1 text-xs text-[var(--mh-accent)]">{tag}</li>)}</ul>
                        </div> : empty('还没有印象标签'))}
                    </div>
                    <nav aria-label="翻页" className="mt-2 flex shrink-0 items-center justify-between border-t border-[var(--mh-border)] pt-2 text-xs text-[var(--mh-muted)]">
                        <button type="button" aria-label="上一页" disabled={page === 0} onClick={() => turnTo(page - 1)} className="rounded-lg border border-[var(--mh-border)] px-3 py-1.5 disabled:opacity-40"><CaretLeft size={15} /></button>
                        <span aria-live="polite">{page + 1} / {tabs.length}</span>
                        <button type="button" aria-label="下一页" disabled={page === tabs.length - 1} onClick={() => turnTo(page + 1)} className="rounded-lg border border-[var(--mh-border)] px-3 py-1.5 disabled:opacity-40"><CaretRight size={15} /></button>
                    </nav>
                    <div className="mt-2 flex shrink-0 items-start justify-between gap-3 px-1 text-[11px]">
                        {hidden ? <span className="flex items-center gap-1 text-[var(--mh-muted)]"><Question size={13} />对方暂未公开更多资料</span> : (
                            <details className="min-w-0 text-[var(--mh-muted)]">
                                <summary className="cursor-pointer">更多资料</summary>
                                <div className="max-h-20 space-y-1 overflow-auto pt-1">{[
                                    ['职业', persona.occupation], ['所在城市', persona.city], ['关系倾向', persona.relationshipIntent],
                                    ['外貌', persona.appearance], ['性格', persona.personality], ['相处方式', persona.socialStyle], ['背景', persona.background],
                                ].map(([label, value]) => <p key={label}><strong>{label} </strong>{value}</p>)}</div>
                            </details>
                        )}
                        <button type="button" onClick={onRemove} className="shrink-0 font-semibold text-[var(--mh-accent)]">结束这次匹配</button>
                    </div>
                </div>
            </section>
        </div>
    );
}
