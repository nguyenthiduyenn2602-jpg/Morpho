/// <reference types="vite/client" />
import React, { useEffect, useRef } from 'react';
import { useOS } from '../context/OSContext';
import game from './shuan/game.html?raw';

export default function ShuanApp() {
  const { closeApp } = useOS();
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin) return;
      if (event.data?.type === 'morpho:shuan:close') closeApp();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [closeApp]);
  return (
    <div style={{ width:'100%', height:'100%', minHeight:0, background:'#fff4d9',
      paddingTop:'var(--chrome-top, var(--safe-top, 0px))', paddingBottom:'var(--safe-bottom, 0px)', boxSizing:'border-box' }}>
      <iframe title="大壮爱消除 · 鲜果捞" ref={frame} srcDoc={game}
        style={{ display:'block', border:0, width:'100%', height:'100%' }}/>
    </div>
  );
}
