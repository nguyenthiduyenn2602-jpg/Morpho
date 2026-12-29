import React from 'react';
import type { Battle } from '../../utils/shuanBuddy';

type Card = ({kind: 'battle'} & Battle) | {kind: 'gift'; amount: number};
export function ShuanCard({ data }: { data: Card }) {
  const gift = data.kind === 'gift';
  return <div style={{width:'min(56vw,238px)',whiteSpace:'normal',lineHeight:1.5,color:'#623421',
    background:'#fff6da',border:'1px solid #dfa863',borderRadius:16,overflow:'hidden',textAlign:'left'}}>
    <div style={{padding:'8px 12px',background:gift?'#ffc88a':'#abe4ce',fontSize:12,fontWeight:700}}>
      {gift?'🎁 搭子补给':'🍓 今日战况'} · 大壮爱消除
    </div>
    <div style={{padding:12,fontSize:13}}>
      {gift ? <>
        <strong style={{fontSize:16}}>给你整了一整套！</strong>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:5,margin:'9px 0'}}>
          {['撤回','加位','洗牌','补单'].map((name,i)=><span key={name} style={{background:['#d9efff','#ffddbd','#d2f4df','#e8dbff'][i],borderRadius:8,padding:'5px 0',textAlign:'center'}}>{name} ×{data.amount}</span>)}
        </div>
        已放进背包 · 跨关可用
      </> : <>
        <strong style={{fontSize:16}}>第 {data.level} 关 · {data.done}/{data.total} 单</strong>
        <div style={{background:'#eedabb',borderRadius:8,margin:'8px 0',overflow:'hidden'}}>
          <div style={{background:'#2ba587',width:100*data.done/data.total+'%',height:7}} />
        </div>
        {data.done === data.total ? '过关啦！' : data.full ? '暂存盘满了，快来救场！' : '还剩 '+data.left+' 盘，继续冲！'}
      </>}
    </div>
  </div>;
}
