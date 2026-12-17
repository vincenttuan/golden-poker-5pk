const SUITS=['♠','♥','♣','♦'];const NAMES=['黑桃','紅心','梅花','方塊'];
const POS={2:[[0,1],[6,1]],3:[[0,1],[3,1],[6,1]],4:[[0,0],[0,2],[6,0],[6,2]],5:[[0,0],[0,2],[3,1],[6,0],[6,2]],6:[[0,0],[0,2],[3,0],[3,2],[6,0],[6,2]],7:[[0,0],[0,2],[2,1],[3,0],[3,2],[6,0],[6,2]],8:[[0,0],[0,2],[2,1],[3,0],[3,2],[4,1],[6,0],[6,2]],9:[[0,0],[0,2],[2,0],[2,2],[3,1],[4,0],[4,2],[6,0],[6,2]],10:[[0,0],[0,2],[1,1],[2,0],[2,2],[4,0],[4,2],[5,1],[6,0],[6,2]]};
function faceArt(rank,suit){
  const crown=rank===13?'M18 25 L12 9 L26 16 L34 5 L43 16 L54 9 L49 25 Z':rank===12?'M19 25 L18 12 L28 19 L34 8 L41 19 L49 12 L49 25 Z':'M15 25 Q18 5 38 13 L54 24 Z';
  const half=`<path d="M8 72 L15 51 L27 45 L45 45 L60 59 L60 84 L8 84Z" fill="#b1373e" stroke="#172344" stroke-width="2"/><path d="M14 69 L48 49 L55 56 L19 80Z" fill="#e6bd56" stroke="#172344"/><path d="M26 25 H47 V40 L40 48 H30 L24 40Z" fill="#f3e5c5" stroke="#172344" stroke-width="2"/><path d="${crown}" fill="#e2b644" stroke="#172344" stroke-width="2"/><path d="M28 32 H33 M42 32 H46 M38 32 L36 39 H40 M32 43 H40" fill="none" stroke="#172344" stroke-width="2"/><path d="M13 55 V15 M10 18 L13 11 L16 18" stroke="#e5c268" stroke-width="3"/><text x="47" y="73" font-size="17" fill="#f7df99">${suit}</text>`;
  return `<svg class="face-art" viewBox="0 0 68 160" aria-hidden="true"><rect width="68" height="160" fill="#e8d5a3"/>${half}<g transform="translate(68 160) rotate(180)">${half}</g><path d="M5 80 H63" stroke="#172344" stroke-width="2"/></svg>`;
}
export function cardMarkup(card,{back=false,discard=false,enabled=false,index=null}={}){
  if(back)return '<div class="playing-card card-back" role="img" aria-label="蓋牌"></div>';
  const rank=card%13+2,s=Math.floor(card/13),label=rank===14?'A':rank===13?'K':rank===12?'Q':rank===11?'J':String(rank),suit=SUITS[s];
  const center=rank===14?`<div class="ace-pip">${suit}</div>`:rank>10?faceArt(rank,suit):`<div class="pips">${POS[rank].map(([r,c])=>`<span class="pip ${r>3?'bottom-pip':''}" style="grid-row:${r+1};grid-column:${c+1}">${suit}</span>`).join('')}</div>`;
  return `<button class="playing-card ${s===1||s===3?'red-suit':''} ${discard?'is-discarded':''}" ${index===null?'':`data-card="${index}"`} ${enabled?'':'disabled'} aria-label="${NAMES[s]}${label}${discard?'，將換掉':''}" aria-pressed="${discard}"><span class="card-corner">${label}<span>${suit}</span></span>${center}<span class="card-corner bottom">${label}<span>${suit}</span></span></button>`;
}
