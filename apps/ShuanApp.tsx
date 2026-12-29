/// <reference types="vite/client" />
import React, { useEffect, useRef } from 'react';
import { useOS } from '../context/OSContext';
import { buddyId, reportBattle, selectBuddy } from '../utils/shuanBuddy';
import game from './shuan/game.html?raw';

export default function ShuanApp() {
  const { closeApp, characters, addToast, isDataLoaded } = useOS();
  const frame = useRef<HTMLIFrameElement>(null);
  const sent = useRef(false);
  useEffect(() => {
    const friends = characters.filter(c => c.privateChatFriendStatus !== 'deleted');
    const init = () => {
      if (!isDataLoaded) return;
      frame.current?.contentWindow?.postMessage({
        type:'shuan:friends', selected: buddyId(),
        friends: friends.map(({id,name}) => ({id,name})),
      }, window.location.origin);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin) return;
      const { type, id, battle } = event.data || {};
      if (type === 'morpho:shuan:close') return closeApp();
      if (type === 'shuan:ready') return init();
      if (type !== 'shuan:enter' && type !== 'shuan:select') return;
      if (type === 'shuan:enter' && (sent.current || id !== buddyId())) return;
      const friend = friends.find(c => c.id === id);
      if (id && !friend) return;
      if (type === 'shuan:select') {
        try { selectBuddy(id); } catch { addToast('无法保存搭子，请检查本机存储', 'error'); return; }
        init();
      }
      if (!friend || !battle) return;
      sent.current = true;
      reportBattle(id, battle).then(() => addToast('战况已发给 ' + friend.name, 'success'))
        .catch(() => addToast('战况发送失败，请重新进入游戏', 'error'));
    };
    window.addEventListener('message', onMessage);
    init();
    return () => window.removeEventListener('message', onMessage);
  }, [closeApp, characters, addToast, isDataLoaded]);
  return (
    <div style={{ width:'100%', height:'100%', minHeight:0, background:'#fff4d9',
      paddingTop:'var(--chrome-top, var(--safe-top, 0px))', paddingBottom:'var(--safe-bottom, 0px)', boxSizing:'border-box' }}>
      <iframe title="大壮爱消除 · 鲜果捞" ref={frame} srcDoc={game}
        style={{ display:'block', border:0, width:'100%', height:'100%' }}/>
    </div>
  );
}
