import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Detective, Trophy } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import { askRoundVotes, askRoundClues, askUndercoverTheater, buildUndercoverRoster, countBallots, dealSeats, type Ballot, type Clue, type Player } from '../utils/undercover';
import { builtinWordPairs, generateWordPairs, parseJudgeWords, validateWordPairs, wordsFor, wordTopics, type WordTopic } from '../utils/undercoverWords';
import './UndercoverApp.css';

type Result = { round: number; eliminated: number; tied: boolean; votes: Ballot[]; clues: Clue[]; skippedClues: number[]; abstained: number[]; random: boolean; voteFailed: boolean };
type Game = ReturnType<typeof dealSeats> & {
    round: number;
    clues: Clue[];
    skippedClues: number[];
    nextClues?: Clue[];
    reusedClues?: boolean;
    results: Result[];
    phase: 'describe' | 'vote' | 'finished';
    spyWins?: boolean;
    theater?: Clue[];
};
const wordsKey = 'morpho_undercover_extra_words_v1';
const judgeWordsKey = 'morpho_undercover_judge_words_v1';
const scoreKey = 'morpho_undercover_scores_v1';

function ChatAvatar({ player }: { player: Pick<Player, 'name' | 'avatar'> }) {
    return <span className="undercover-avatar" aria-hidden="true">
        {Array.from(player.name)[0] || '·'}
        {player.avatar && <img src={player.avatar} alt="" onError={event => { event.currentTarget.hidden = true; }}/>}
    </span>;
}

function TableChat({ players, messages }: { players: Player[]; messages: Clue[] }) {
    return <div className="undercover-messages">
        {messages.map(({ seat, text }, index) => {
            const player = players.find(item => item.seat === seat);
            if (!player) return null;
            return <div className="undercover-message" data-seat={seat} key={seat + '-' + index}>
                <ChatAvatar player={player}/>
                <div>
                    <div className="undercover-sender">{player.name}<span>{seat} 号</span></div>
                    <p className="undercover-bubble">{text}</p>
                </div>
            </div>;
        })}
    </div>;
}

export default function UndercoverApp() {
    const { characters, apiConfig, closeApp } = useOS();
    const [topic, setTopic] = useState<WordTopic>('混合');
    const [selected, setSelected] = useState<string[]>();
    const [judgeWords, setJudgeWords] = useState(() => {
        try { return localStorage.getItem(judgeWordsKey) || ''; } catch { return ''; }
    });
    const [judgeDraft, setJudgeDraft] = useState(judgeWords);
    const [judgeStatus, setJudgeStatus] = useState('');
    const [game, setGame] = useState<Game>();
    const [scores, setScores] = useState<Record<string, number>>(() => {
        try { return JSON.parse(localStorage.getItem(scoreKey) || '{}') || {}; } catch { return {}; }
    });
    const [savedPairs, setSavedPairs] = useState(() => {
        try { return validateWordPairs(JSON.parse(localStorage.getItem(wordsKey) || '[]'), builtinWordPairs); }
        catch { return []; }
    });
    const [generating, setGenerating] = useState(false);
    const [wordStatus, setWordStatus] = useState('');
    const [busy, setBusy] = useState(false);
    const [revealing, setRevealing] = useState(false);
    const [error, setError] = useState('');
    const lock = useRef(false);
    const chatEnd = useRef<HTMLDivElement>(null);
    const visibleClueCount = game?.clues.length || 0;
    const activeRound = game?.round;
    const theater = game?.theater;
    useEffect(() => {
        if (visibleClueCount || theater) chatEnd.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [visibleClueCount, activeRound, theater]);
    const previousPair = useRef<string | undefined>(undefined);
    const roster = buildUndercoverRoster(characters);
    const chosenIds = selected?.filter(id => roster.some(c => c.id === id)) ??
        (roster.some(c => c.guest) ? roster.slice(0, 4).map(c => c.id) : []);
    const alive = game?.players.filter(p => !game.results.some(r => r.eliminated === p.seat)) || [];
    const spy = game?.players.find(p => p.seat === game.spy);

    const manual = topic === '自定义';
    const imported = parseJudgeWords(judgeWords).pairs;
    const wordPool = manual ? imported : wordsFor(topic, savedPairs);
    const unsavedWords = manual && judgeDraft.trim() !== judgeWords.trim();

    function importWords() {
        const { pairs, badLines, duplicates } = parseJudgeWords(judgeDraft);
        if (badLines.length) {
            setJudgeStatus('第 ' + badLines.join('、') + ' 行需要填写两个不同的词，中间用 -- 隔开。');
            return;
        }
        if (!pairs.length) {
            setJudgeStatus('请至少填写一组词。');
            return;
        }
        const clean = pairs.map(pair => pair.join('--')).join('\n');
        setJudgeWords(clean);
        setJudgeDraft(clean);
        setTopic('自定义');
        let status = '已导入 ' + pairs.length + ' 组' + (duplicates ? '，合并了 ' + duplicates + ' 组重复词' : '') + '。';
        try { localStorage.setItem(judgeWordsKey, clean); }
        catch { status += '本地保存失败，本次仍可抽取。'; }
        setJudgeStatus(status);
    }

    function start() {
        if (lock.current || unsavedWords) return;
        if (!apiConfig.baseUrl?.trim() || !apiConfig.model?.trim()) {
            setError('请先在系统设置中配置全局 API 和模型。');
            return;
        }
        const chosen = chosenIds.map(id => roster.find(c => c.id === id)).filter(c => c !== undefined);
        if (chosen.length !== 4 || !wordPool.length) return;
        const deal = dealSeats(chosen, previousPair.current, wordPool, manual);
        previousPair.current = deal.pair;
        setError('');
        setGame({ ...deal, round: 1, clues: [], skippedClues: [], results: [], phase: 'describe' });
    }

    async function expandWords() {
        if (lock.current) return;
        setError('');
        setWordStatus('');
        if (!apiConfig.baseUrl?.trim() || !apiConfig.model?.trim()) {
            setError('请先在系统设置中配置全局 API 和模型。');
            return;
        }
        lock.current = true;
        setGenerating(true);
        try {
            const added = await generateWordPairs(apiConfig, savedPairs);
            const next = [...savedPairs, ...added].slice(-96);
            setSavedPairs(next);
            try {
                localStorage.setItem(wordsKey, JSON.stringify(next));
                setWordStatus('已收录 ' + added.length + ' 组新词。');
            } catch {
                setWordStatus('本次可抽取 ' + added.length + ' 组新词，本地保存失败。');
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : '生成词对失败，请重试。');
        } finally {
            setGenerating(false);
            lock.current = false;
        }
    }

    async function writeTheater() {
        if (game?.phase !== 'finished' || lock.current) return;
        lock.current = true;
        setBusy(true);
        setError('');
        try {
            const theater = await askUndercoverTheater(apiConfig, {
                玩家: game.players.map(({ name, seat, word, description, persona }) => ({
                    name, seat, word, description, persona,
                })),
                卧底座位: game.spy, 胜方: game.spyWins ? '卧底' : '平民',
                各轮结果: game.results, 已发群聊: defaultTheater,
            }, game.players.map(player => player.seat));
            setGame({ ...game, theater });
        } catch (err) {
            setError(err instanceof Error ? err.message : '小剧场生成失败，请重试。');
        } finally {
            lock.current = false;
            setBusy(false);
        }
    }

    async function advance() {
        if (!game || lock.current) return;
        setError('');
        lock.current = true;
        setBusy(true);
        try {
            const earlierClues = game.results.flatMap(result => result.clues);
            if (game.phase === 'describe') {
                const players = alive.filter(player => !game.clues.some(clue => clue.seat === player.seat) && !game.skippedClues.includes(player.seat));
                const generated = game.round === 2
                    ? players.flatMap(player => (game.nextClues || []).filter(clue => clue.seat === player.seat))
                    : await askRoundClues(apiConfig, players, earlierClues, game.players.map(player => player.word));
                setRevealing(true);
                const clues = [...game.clues];
                for (const [index, clue] of generated.entries()) {
                    if (index > 0) await new Promise(resolve => window.setTimeout(resolve, 520));
                    clues.push(clue);
                    setGame({ ...game, clues: [...clues] });
                }
                clues.sort((a, b) => a.seat - b.seat);
                const skippedClues = [...game.skippedClues, ...players.filter(player => !generated.some(clue => clue.seat === player.seat)).map(player => player.seat)];
                setGame({ ...game, clues, skippedClues, phase: clues.length + skippedClues.length === alive.length ? 'vote' : 'describe' });
            } else if (game.phase === 'vote') {
                const votes: Ballot[] = [];
                let voteFailed = false;
                let nextClues: Clue[] = [];
                try {
                    const batch = await askRoundVotes(apiConfig, alive, alive, game.clues, game.round,
                        earlierClues, game.players.map(player => player.word));
                    votes.push(...batch.ballots);
                    nextClues = batch.nextClues;
                } catch {
                    voteFailed = true;
                }
                const abstained = alive.filter(player => !votes.some(vote => vote.from === player.seat)).map(player => player.seat);
                const leaders = votes.length ? countBallots(votes) : alive.map(player => player.seat);
                const eliminated = leaders[Math.floor(Math.random() * leaders.length)];
                const finished = eliminated === game.spy || game.round === 2;
                const spyWins = finished && eliminated !== game.spy;
                if (spyWins && spy) {
                    const next = { ...scores, [spy.id]: (scores[spy.id] || 0) + 1 };
                    try { localStorage.setItem(scoreKey, JSON.stringify(next)); }
                    catch { setError('积分已计入本次游玩，本地保存失败。'); }
                    setScores(next);
                }
                const result = { round: game.round, eliminated, votes, clues: game.clues, skippedClues: game.skippedClues,
                    tied: votes.length > 0 && leaders.length > 1, abstained, random: !votes.length, voteFailed };
                const nextPlayers = finished ? [] : alive.filter(player => player.seat !== eliminated);
                let reusedClues = false;
                const prepared = nextPlayers.flatMap(player => {
                    const next = nextClues.find(clue => clue.seat === player.seat);
                    if (next) return [next];
                    const previous = game.clues.find(clue => clue.seat === player.seat);
                    if (!previous) return [];
                    reusedClues = true;
                    return [previous];
                });
                setGame({
                    ...game, results: [...game.results, result], spyWins,
                    ...(finished ? { phase: 'finished' } : { phase: 'describe', round: 2, clues: [], skippedClues: [], nextClues: prepared, reusedClues }),
                });
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : '请求失败，请重试。');
        } finally {
            lock.current = false;
            setRevealing(false);
            setBusy(false);
        }
    }

    const name = (seat: number) => game?.players.find(p => p.seat === seat)?.name;
    const firstResult = game?.results[0];
    const civilian = game?.players.find(player => player.seat !== game.spy);
    const defaultTheater: Clue[] = spy && civilian ? [
        { seat: spy.seat, text: '我的词是「' + spy.word + '」。刚才点头点得我自己都快信了。' },
        { seat: civilian.seat, text: '等等，我拿的是「' + civilian.word + '」。你刚才那句，拿去描述半个词库都行。' },
        { seat: spy.seat, text: game?.spyWins ? '谢谢各位，这一分主要靠大家不追问。' : '被你们逮到了。下次我争取少点两次头。' },
    ] : [];
    return <div className="undercover-app">
        <header><button aria-label="返回" disabled={busy || generating} onClick={closeApp}><ArrowLeft size={22}/></button>
            <h1><Detective weight="duotone" size={24}/>谁是卧底</h1>
        </header>
        <main>
            {!game ? <>
                <section>
                    <h2>挑四位玩家</h2>
                    <p>你是裁判，可以查看所有人的词和身份，并主持每轮发言和开票。</p>
                    <p>每局一名卧底。两轮后还在场，卧底加 1 分。</p>
                </section>
                <section>
                    <h2>选择角色 <small>{chosenIds.length} / 4</small></h2>
                    {roster.some(c => c.guest) && <p>神经链接的角色不足四位，已邀请内置 NPC 补位。你也可以换人。</p>}
                    <div className="undercover-roster">{roster.map(c => <button key={c.id}
                        aria-pressed={chosenIds.includes(c.id)} disabled={!chosenIds.includes(c.id) && chosenIds.length >= 4}
                        onClick={() => setSelected(chosenIds.includes(c.id) ? chosenIds.filter(id => id !== c.id) : [...chosenIds, c.id])}>
                        <ChatAvatar player={c}/><span>{c.name}{c.guest && <small>内置 NPC</small>}</span><small className="undercover-score"><Trophy size={14}/> {scores[c.id] || 0}</small>
                    </button>)}</div>
                </section>
                <section>
                    <h2>词库</h2>
                    <label>主题 <select aria-label="词库主题" value={topic} onChange={event => setTopic(event.target.value as WordTopic)}>
                        <option>混合</option>
                        {wordTopics.map(item => <option key={item}>{item}</option>)}
                        <option disabled={!savedPairs.length}>AI 新词</option>
                        <option disabled={!imported.length}>自定义</option>
                    </select></label>
                    <p>当前主题有 {wordPool.length} 组词，开局随机抽取。</p>
                    <button disabled={generating} onClick={() => void expandWords()}>{generating ? '正在出题…' : '生成新词对 · 全局 API'}</button>
                    {wordStatus && <p role="status">{wordStatus}</p>}
                    <div className="undercover-judge">
                        <label htmlFor="undercover-judge-words">裁判自定义词对</label>
                        <p>每行一组，格式为 AA--BB。左边是平民词，右边是卧底词。</p>
                        <textarea id="undercover-judge-words" rows={4} placeholder={'汽水--果汁\n豆浆--牛奶'}
                            value={judgeDraft} onChange={event => { setJudgeDraft(event.target.value); setJudgeStatus(''); }}/>
                        <button onClick={importWords}>导入并使用</button>
                        {judgeStatus && <p role="status">{judgeStatus}</p>}
                        {unsavedWords && <p>本次修改还未导入。</p>}
                    </div>
                </section>
                <button className="undercover-primary" disabled={generating || unsavedWords || !wordPool.length || chosenIds.length !== 4} onClick={start}>发词开局</button>
            </> : <>
                <section>
                    <h2>{game.phase === 'finished' ? game.spyWins ? '卧底获胜 · +1 分' : '平民获胜' : '第 ' + game.round + ' / 2 轮'}</h2>
                    {game.round === 2 && game.phase !== 'finished' && firstResult && <p className="undercover-elimination" role="status">
                        {name(firstResult.eliminated)} 在首轮出局，剩余 {alive.length} 位继续。
                        {game.reusedClues && ' 部分玩家沿用首轮线索。'}
                        {firstResult.random ? ' 首轮没有有效票，随机抽签淘汰。' : firstResult.abstained.length > 0 ? ' 无效票按弃票处理。' : ''}
                    </p>}
                    <div className="undercover-roster">{(game.phase === 'finished' ? game.players : alive).map(p => {
                        const out = game.results.some(r => r.eliminated === p.seat);
                        return <div key={p.id}><b>{p.seat} 号 · {p.name}</b>
                            <small>{out ? '出局' : '在场'} · {p.word}
                            {p.seat === game.spy ? ' · 卧底' : ''}</small>
                        </div>;
                    })}</div>
                </section>
                <section className="undercover-chat" aria-label="对局群聊">
                    <div className="undercover-chat-heading"><h2>对局群聊</h2><small>{alive.length} 位在场</small></div>
                    {game.results.filter(result => result.round < game.round).map(result => <React.Fragment key={result.round}>
                        <div className="undercover-chat-notice">第 {result.round} 轮</div>
                        <TableChat players={game.players} messages={result.clues}/>
                        <div className="undercover-chat-notice">{name(result.eliminated)} 出局</div>
                    </React.Fragment>)}
                    <div className="undercover-chat-notice">第 {game.round} 轮</div>
                    <div aria-live="polite">
                        <TableChat players={game.players} messages={game.clues}/>
                        {!game.clues.length && !game.skippedClues.length && <div className="undercover-chat-notice">等待玩家发言</div>}
                        {game.skippedClues.length > 0 && <div className="undercover-chat-notice">
                            {game.skippedClues.map(seat => name(seat)).join('、')}本轮跳过发言
                        </div>}
                    </div>
                    {game.phase === 'finished' && <div className="undercover-theater">
                        <h2 className="undercover-chat-notice">散场小剧场 · {game.spyWins ? '卧底获胜' : '平民获胜'}</h2>
                        <TableChat players={game.players} messages={[...defaultTheater, ...(game.theater || [])]}/>
                        {!game.theater && <button disabled={busy} onClick={() => void writeTheater()}>{busy ? '大家正在打字…' : '继续群聊 · 1 次 API'}</button>}
                    </div>}
                    <div ref={chatEnd} />
                </section>
                {game.phase === 'finished' && game.results.map(r => <section key={r.round}>
                    <h2>第 {r.round} 轮 · {name(r.eliminated)} 出局</h2>
                    {r.voteFailed && <p>AI 投票请求失败，按弃票处理。</p>}
                    {r.abstained.length > 0 && <p>弃票 {r.abstained.map(seat => name(seat)).join('、')}</p>}
                    {r.random && <p>没有有效票，从在场玩家中抽签淘汰一位。</p>}
                    {r.tied && <p>最高票并列，本轮从并列者中随机淘汰一位。</p>}
                    {r.round < game.round && <details><summary>查看本轮发言</summary>
                        {r.clues.map(clue => <p key={clue.seat}>{name(clue.seat)} · {clue.text}</p>)}
                        {r.skippedClues.length > 0 && <p>跳过发言 {r.skippedClues.map(seat => name(seat)).join("、")}</p>}
                    </details>}
                    {r.votes.map(v => <p key={v.from}><b>{name(v.from)} → {name(v.to)}</b>{v.reason ? ' · ' + v.reason : ''}</p>)}
                </section>)}
                {busy && game.phase !== 'finished' && <p role="status">{game.phase === 'vote' ? '正在开票…' : revealing ? '玩家正在依次发言…' : '玩家正在想怎么描述…'}</p>}
                {game.phase === 'describe' && <button className="undercover-primary" disabled={busy} onClick={() => void advance()}>
                    请玩家们发言
                </button>}
                {game.phase === 'vote' && <button className="undercover-primary" disabled={busy} onClick={() => void advance()}>收集投票并开票</button>}
                {game.phase === 'finished' && <button className="undercover-primary" disabled={busy} onClick={() => { setGame(undefined); setError(''); }}>再玩一局</button>}
                {game.phase !== 'finished' && <button className="undercover-quiet" disabled={busy} onClick={() => {
                    if (window.confirm('结束这局并返回选人？本局不计分。')) { setGame(undefined); setError(''); }
                }}>结束本局</button>}
            </>}
            {error && <p role="alert" className="undercover-error">{error}</p>}
        </main>
    </div>;
}
