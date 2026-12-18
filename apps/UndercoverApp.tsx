import React, { useRef, useState } from 'react';
import { ArrowLeft, Detective, Trophy } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import { askRoundVotes, askRoundClues, askUndercoverTheater, buildUndercoverRoster, countBallots, dealSeats, type Ballot, type Clue } from '../utils/undercover';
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
    theater?: string;
};
const wordsKey = 'morpho_undercover_extra_words_v1';
const judgeWordsKey = 'morpho_undercover_judge_words_v1';
const scoreKey = 'morpho_undercover_scores_v1';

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
                各轮结果: game.results,
            });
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
                        <span>{c.name}{c.guest && <small>内置 NPC</small>}</span><small><Trophy size={14}/> {scores[c.id] || 0}</small>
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
                <section>
                    <h2>公开发言</h2>
                    {game.clues.map(c => <div className="undercover-clue" key={c.seat}><b>{c.seat} 号 · {name(c.seat)}</b><p>{c.text}</p></div>)}
                    {!game.clues.length && !game.skippedClues.length && <p>请按座位顺序描述自己的词。</p>}
                    {game.skippedClues.length > 0 && <p role="status">{game.skippedClues.map(seat => name(seat)).join('、')}未返回可公开的线索，本轮跳过发言。</p>}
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
                {game.phase === 'finished' && <section className="undercover-theater">
                    <h2>散场小剧场</h2>
                    {game.theater ? <p>{game.theater}</p> : <>
                        <p>最后一张底牌翻过来，桌边安静了一拍。原来{spy?.name}拿到的是「{spy?.word}」。</p>
                        <p>{game.spyWins ? '卧底把赢到的那一分记下，桌边这才响起笑声。' : '平民赢了这一局，桌边有人把刚才的线索又念了一遍。'}</p>
                        <button disabled={busy} onClick={() => void writeTheater()}>{busy ? '正在写尾声…' : '生成角色番外 · 1 次 API'}</button>
                    </>}
                </section>}
                {game.phase === 'finished' && <button className="undercover-primary" disabled={busy} onClick={() => { setGame(undefined); setError(''); }}>再玩一局</button>}
                {game.phase !== 'finished' && <button className="undercover-quiet" disabled={busy} onClick={() => {
                    if (window.confirm('结束这局并返回选人？本局不计分。')) { setGame(undefined); setError(''); }
                }}>结束本局</button>}
            </>}
            {error && <p role="alert" className="undercover-error">{error}</p>}
        </main>
    </div>;
}
