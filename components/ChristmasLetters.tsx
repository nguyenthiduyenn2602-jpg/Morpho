import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, TreeEvergreen, X } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import type { CharacterProfile } from '../types';
import { christmasTreeUrl, formatChristmasLetter, IncompleteChristmasLetter, openChristmasLetter, readChristmasLetter } from '../utils/christmasLetters';
import './ChristmasLetters.css';

export function ChristmasLetterButton({ onClick }: { onClick: () => void }) {
    return <button className="christmas-tree-button" title="圣诞来信" aria-label="圣诞来信" onClick={onClick} type="button">
        <TreeEvergreen size={19} weight="duotone"/>
    </button>;
}

function LetterPaper({ text }: { text: string }) {
    const blocks = formatChristmasLetter(text);
    return <article className="christmas-letter">
        <div className="christmas-paper-mark"><span/>圣诞来信<span/></div>
        {blocks.map((block, index) => {
            if (block.kind === 'divider') return <hr key={index}/>;
            if (block.kind === 'heading') return <h3 key={index}>{block.text}</h3>;
            return <p key={index} className={'christmas-' + block.kind}>{block.text}</p>;
        })}
    </article>;
}

export default function ChristmasLetters({ onClose, opening = false }: { onClose: () => void; opening?: boolean }) {
    const { characters, apiConfig, userProfile } = useOS();
    const [selected, setSelected] = useState<CharacterProfile>();
    const [text, setText] = useState('');
    const [draft, setDraft] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => { if (element?.open) element.close(); };
    }, []);

    async function choose(char: CharacterProfile) {
        setSelected(char);
        setError('');
        setDraft('');
        const saved = readChristmasLetter(char.id);
        setText(saved);
        if (saved) return;
        setBusy(true);
        try { setText(await openChristmasLetter(apiConfig, char, userProfile.name || '你')); }
        catch (err) {
            if (err instanceof IncompleteChristmasLetter) setDraft(err.draft);
            setError(err instanceof Error ? err.message : '生成失败。');
        }
        finally { setBusy(false); }
    }

    const available = characters.filter(char => char.name.trim() && char.name !== 'New Character');
    return <dialog ref={dialog} aria-labelledby="christmas-title" className="christmas-dialog"
        onCancel={event => { event.preventDefault(); onClose(); }}>
        <iframe title="粉色圣诞树" className="christmas-tree" src={christmasTreeUrl} sandbox="allow-scripts" />
        <button type="button" className="christmas-close" aria-label="关闭圣诞来信" onClick={onClose}><X size={19}/></button>
        {selected && !busy && <button type="button" className="christmas-back" aria-label="返回角色列表" onClick={() => setSelected(undefined)}>
            <ArrowLeft size={18}/>
        </button>}
        <section className={'christmas-sheet' + (text || draft ? ' christmas-reading' : '')}>
            <h2 id="christmas-title">{selected ? selected.name + '的圣诞来信' : '想先看谁的圣诞来信？'}</h2>
            {!selected && (available.length ? <div className="christmas-people">
                {available.map(char => <button key={char.id} type="button" onClick={() => void choose(char)}>
                    <span className="christmas-avatar">
                        {Array.from(char.name)[0]}
                        {char.avatar && <img alt="" src={char.avatar} onError={event => { event.currentTarget.hidden = true; }}/>}
                    </span>
                    <span>{char.name}</span>
                    {readChristmasLetter(char.id) && <small>已写好</small>}
                </button>)}
            </div> : <p>神经链接里有角色之后，就可以来拆信了。</p>)}
            {busy && <div className="christmas-bubble" role="status"><i/>正在打开{selected?.name}的信…</div>}
            {error && <div className="christmas-error" role="alert">
                <p>{error}</p>
                <p>{opening ? '可以先收下这棵树，之后从「手账本 → 圣诞来信」重试。' : '这封信还没存下，可以重试。'}</p>
                {!opening && selected && <button type="button" onClick={() => void choose(selected)}>重新打开</button>}
            </div>}
            {(text || draft) && <LetterPaper text={text || draft}/>}
            {!selected && opening && <button className="christmas-later" type="button" onClick={onClose}>晚点去手账拆信</button>}
        </section>
    </dialog>;
}
