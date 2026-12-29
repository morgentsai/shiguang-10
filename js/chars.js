// 扭蛋角色：84 隻原創像素角色（g1–g84），全部用程式畫，不用圖檔
/* ---------- 像素工具 ---------- */
const lum=c=>.299*c[0]+.587*c[1]+.114*c[2], clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const dist=(a,b)=>Math.hypot((a[0]-b[0])*.9,(a[1]-b[1])*1.2,(a[2]-b[2])*.8);
const hex=c=>'#'+c.map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join('');
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function hsl([r,g,b]){r/=255;g/=255;b/=255;const M=Math.max(r,g,b),m=Math.min(r,g,b),d=M-m,l=(M+m)/2;if(!d)return[0,0,l];
 const h=M===r?((g-b)/d+6)%6:M===g?(b-r)/d+2:(r-g)/d+4;return[h*60,d/(1-Math.abs(2*l-1)),l]}
function unhsl([h,s,l]){const f=n=>{const k=(n+h/30)%12;return 255*(l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1)))};return[f(0),f(8),f(4)]}
const cv=(w,h=w)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
function cap(set,cx,y,w){const h=Math.round(w*.34);for(let j=0;j<=h*2;j++){const r=Math.round(w*(1-Math.abs(j-h)/h));for(let i=-r;i<=r;i++)set(cx+i,y+j,j<h?'#33443F':'#1F2A27')}
 const b=Math.round(w*.56);for(let j=h+1;j<=h*2+2;j++)for(let i=-b;i<=b;i++)if(Math.abs(i)>w*(1-Math.abs(j-h)/h)||j>h*2)set(cx+i,y+j,'#2B3A36');
 for(let i=0;i<=w*.72;i++)set(cx+i,y+h,'#D32F3F');const t=cx+Math.round(w*.72);for(let j=0;j<w*.55;j++)set(t,y+h+j,'#D32F3F');set(t-1,y+h+Math.round(w*.55),'#D32F3F');set(t,y+h+Math.round(w*.55),'#D32F3F')}
function grid(n){const g={};return{g,set:(x,y,c)=>{if(x>=0&&y>=0&&x<n&&y<n)g[y*n+x]=c},has:(x,y)=>g[y*n+x]}}
const rng=s=>()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const shade=(c,t)=>hex(mix(rgb(c),t<0?[25,12,30]:[255,250,235],Math.abs(t)));
const oval=(set,cx,cy,rx,ry,fn)=>{for(let y=0;y<32;y++)for(let x=0;x<32;x++)if(((x-cx)/rx)**2+((y-cy)/ry)**2<=1){const c=typeof fn==='function'?fn(x,y):fn;if(c)set(x,y,c)}};
const both=(set,x,y,c)=>{set(x,y,c);set(31-x,y,c)};
function outline(G){const o=[];for(let y=0;y<32;y++)for(let x=0;x<32;x++)if(!G.has(x,y)&&[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>x+a>=0&&x+a<32&&y+b>=0&&y+b<32&&G.has(x+a,y+b)))o.push([x,y]);o.forEach(([x,y])=>G.set(x,y,'#2B2230'))}
function ears(set,[id,,c,i,type]){const e=id==='panda'?i:c;
 const pair=(cx,cy,rx,ry,k)=>{oval(set,cx,cy,rx,ry,k);oval(set,31-cx,cy,rx,ry,k)};
 if(type==='round'){pair(7,8,3.4,3.4,e);pair(7,8,1.6,1.6,id==='panda'?'#3A4844':i)}
 if(type==='big'){pair(5.5,12,4.4,4.6,e);pair(5.5,12,2.3,2.6,i)}
 if(type==='long'){pair(8.5,7,2.6,5.6,e);pair(8.5,7,1.1,3.8,i)}
 if(type==='point')for(let y=0;y<8;y++)for(let x=0;x<=Math.min(y,6);x++){both(set,6+x,4+y,x>1&&x<y-1&&y>2?i:e)}
 if(type==='tuft')for(let y=0;y<5;y++)for(let x=0;x<=y;x++)both(set,7+x,6+y,shade(c,-.2));
 if(type==='frog'){pair(9,8,3.6,3.6,e);pair(9,8,1.9,1.9,'#fff');both(set,9,8,'#1F2A27');both(set,9,9,'#1F2A27')}
 if(type==='crest'){for(const[x,y]of[[15,5],[16,4],[16,5],[15,6],[16,6],[14,6],[17,6]])set(x,y,'#F28C28')}}
function mark(set,id){if(id==='tiger')for(const[x,y]of[[15,8],[16,8],[15,9],[16,9],[12,8],[12,9],[7,15],[8,15],[7,18],[8,18]])both(set,x,y,'#1F2A27')}
const spec=(set,a)=>{for(let y=0;y<6;y++){for(let x=0;x<6;x++)if(x===0||y===0||x===5||y===5)if(!((x===0||x===5)&&(y===0||y===5))){both(set,9+x,14+y,'#39424A')}}set(15,16,'#39424A');set(16,16,'#39424A')};
const shirt=(set,f)=>oval(set,15.5,31,8.6,6.6,(x,y)=>x>19?shade(f.cloth,-.22):f.cloth);
/* ---------- 三種角色 ---------- */
/* 穿動物連帽裝的公仔 */
function hood(f, a) {const G=grid(32),{set}=G,[id,,c,i]=a,S=f.skin;
 ears(set,a);oval(set,15.5,32,9.6,8,(x,y)=>x>20?shade(c,-.2):c);oval(set,15.5,32,4.6,6,i);
 oval(set,15.5,16.2,11,10,(x,y)=>x>23?shade(c,-.16):c);mark(set,id);if(id==='owl'||id==='penguin'||id==='chick')for(const[x,y]of[[15,9],[16,9],[15,10],[16,10]])set(x,y,'#F2A33D');
 oval(set,15.5,18,8,6.6,(x,y)=>y>22||x>21?shade(S,-.12):S);
 if(f.cut!=='bald'){const line=x=>f.fringe?15-(x%4===1?1:0):f.cut==='long'?12+Math.abs(x-15.5)*.55:12.6+(x>12?(x-12)*.16:(12-x)*.5);oval(set,15.5,18,8,6.6,(x,y)=>y<=line(x)||(f.cut==='long'||f.cut==='bob')&&(x<9||x>22)?(x>21?shade(f.hair,-.28):f.hair):0)}
 for(const x of[11,12]){for(let y=17;y<20;y++)both(set,x,y,'#2A1D22')}set(11,17,'#fff');set(19,17,'#fff');
 both(set,10,21,hex(mix(rgb(S),[235,90,90],.42)));for(const[x,y]of[[14,21],[17,21],[15,22],[16,22]])set(x,y,'#8E3B35');
 if(f.glass){for(let y=0;y<6;y++)for(let x=0;x<6;x++)if((x===0||x===5)!==(y===0||y===5))both(set,9+x,15+y,'#39424A');set(15,17,'#39424A');set(16,17,'#39424A')}
 for(const x of[14,15,16,17])set(x,25,f.cloth);
 outline(G);return G}
/* 動物同學 */
function buddy(f, a, hat) {const G=grid(32),{set}=G,[id,,c,i]=a;
 ears(set,a);shirt(set,f);for(let x=11;x<21;x++)set(x,25,shade(f.cloth,.3));
 oval(set,15.5,16.4,10.4,8.4,(x,y)=>x>22||y>22?shade(c,-.14):c);mark(set,id);
 if(id==='owl'){oval(set,11,17,4.4,4.2,i);oval(set,20,17,4.4,4.2,i)}
 if(id==='penguin'){oval(set,11.5,18,5,5.4,i);oval(set,19.5,18,5,5.4,i)}
 if(id==='panda')for(let y=15;y<21;y++)for(const x of[10,11,12,13])if(!(x===10&&y<17)&&!(x===13&&y>19))both(set,x,y,'#1F2A27');
 if(id==='fox')for(let y=18;y<25;y++)for(let x=6;x<15;x++)if(x<y-9&&G.has(x,y))both(set,x,y,i);
 if(['bear','tiger','shiba','cat','rabbit'].includes(id))oval(set,15.5,21,id==='shiba'?7:4.6,3,i==='#F7B7C3'?'#FFFFFF':i);
 for(const x of[11,12])for(let y=16;y<19;y++)both(set,x,y,id==='panda'?'#fff':'#1F2A27');
 if(id==='panda')for(let y=17;y<19;y++)both(set,12,y,'#1F2A27');else{set(11,16,'#fff');set(19,16,'#fff')}
 if(['owl','penguin','chick'].includes(id)){for(const x of[14,15,16,17])set(x,19,'#F2A33D');set(15,20,'#D9822B');set(16,20,'#D9822B')}
 else if(id==='koala')oval(set,15.5,19,2.2,3,'#3B4447');
 else if(id==='frog'){for(const[x,y]of[[12,20],[13,21],[14,21],[15,21]])both(set,x,y,'#1F2A27')}
 else{for(const[x,y]of[[15,19],[16,19]])set(x,y,'#1F2A27');for(const[x,y]of[[14,21],[17,21],[15,22],[16,22]])set(x,y,'#7A3A35')}
 both(set,8,20,'#F49A9A');both(set,9,20,'#F49A9A');
 if(f.glass)spec(set);if(hat)cap(set,15,1,8);outline(G);return G}
/* 小怪獸 */
function monster(f, q, hat){const G=grid(32),{set}=G,r=rng(q^0x9e37),R=n=>Math.floor(r()*n);let h=hsl(rgb(f.cloth));h[1]=Math.max(h[1],.42);h[2]=clamp(h[2],.45,.68);
 const c=hex(unhsl(h)),d=f.hair,rx=9+r()*2.4,top=9+R(3),kind=R(3),horn=R(4),eyes=1+q%3,mouth=R(3),sp=R(3);
 if(horn===0)for(let y=0;y<6;y++)for(let x=0;x<=y/2;x++)both(set,8+x,4+y,'#FFF1D2');
 if(horn===1){for(let y=2;y<10;y++)both(set,10,y,d);oval(set,10,3,1.8,1.8,'#F2C47D');oval(set,21,3,1.8,1.8,'#F2C47D')}
 if(horn===2){oval(set,7,9,3.5,3.5,c);oval(set,24,9,3.5,3.5,c);oval(set,7,9,1.7,1.7,f.skin);oval(set,24,9,1.7,1.7,f.skin)}
 if(horn===3)for(const[x,k]of[[11,3],[15,5],[16,5],[13,4]])for(let y=0;y<k;y++)both(set,x,top-3-y+2,d);
 for(let y=top-3;y<29;y++)for(let x=0;x<32;x++){const u=Math.abs(x-15.5),w=kind===0?rx*Math.sqrt(Math.max(0,1-((y-18)/11.5)**2)):kind===1?Math.min(rx,2+(y-top+3)*2.1):Math.min(rx-1,3+(y-top+3)*1.4+(y>19?2:0));if(u<=w&&!(y>26&&(x>>2)%2===0))set(x,y,x>22?shade(c,-.2):x<9?shade(c,.18):c)}
 oval(set,15.5,24,5,4.2,shade(c,.45));
 if(sp===1)for(const[x,y]of[[8,14],[9,14],[8,15],[7,21],[8,21]])both(set,x,y,shade(c,-.28));
 if(sp===2)for(const y of[22,25])for(let x=6;x<9;x++)both(set,x,y,d);
 const eye=(cx,cy,s)=>{oval(set,cx,cy,s,s,'#fff');if(s<3){const u=Math.round(cx-.4),v=Math.round(cy-.4);for(const[i,j]of[[0,0],[1,0],[0,1],[1,1]])set(u+i,v+j,'#1F2A27')}else oval(set,cx+.3,cy+.4,s*.55,s*.55,'#1F2A27');set(Math.round(cx-.6),Math.round(cy-.8),'#fff')};
 if(eyes===1)eye(15.5,15,3.7);if(eyes===2){eye(11.5,15.5,2.6);eye(19.5,15.5,2.6)}if(eyes===3){eye(10,16,2);eye(21,16,2);eye(15.5,13.5,2.3)}
 for(let x=12;x<20;x++)set(x,20,'#4A1F2A');if(mouth===0){for(let x=13;x<19;x++)set(x,21,'#C9535A')}if(mouth===1){set(13,21,'#fff');set(18,21,'#fff')}if(mouth===2){set(11,19,'#4A1F2A');set(20,19,'#4A1F2A')}
 if(hat)cap(set,15,1,8);outline(G);return G}

/* ---------- 角色名冊（順序就是代碼，上線後只能往後加，不能重排） ---------- */
// [代號, 名稱, 主色, 內裡, 耳朵, 一句話, [兩種特別色]]
const ANI = [
  ['bear', '熊', '#9A6B45', '#E6B98F', 'round', '先吃飽，才有力氣回憶。', ['薄荷', '藍莓']],
  ['cat', '貓', '#F2A65A', '#FFE3BF', 'point', '嘴上說隨便，其實都記得。', ['芋泥', '櫻桃']],
  ['rabbit', '兔', '#F3EDEE', '#F7B7C3', 'long', '聽到八卦耳朵會豎起來。', ['蜜桃', '薄荷']],
  ['shiba', '柴犬', '#D98C4A', '#FFF6EA', 'point', '看到老朋友就搖尾巴。', ['抹茶', '藍莓']],
  ['panda', '熊貓', '#FFFFFF', '#1F2A27', 'round', '當年早八也是這個黑眼圈。', ['蜜桃', '芋泥']],
  ['fox', '狐狸', '#E06B2E', '#FFF3E6', 'point', '考前重點永遠抓得最準。', ['蜜桃', '薄荷']],
  ['owl', '貓頭鷹', '#8E6B47', '#FFF6E5', 'tuft', '交報告前一晚最有精神。', ['芋泥', '抹茶']],
  ['penguin', '企鵝', '#34474F', '#FFFFFF', 'none', '走得慢，但一定會到。', ['藍莓', '櫻桃']],
  ['frog', '青蛙', '#6DBB5A', '#E2F1DA', 'frog', '哪裡有活動就往哪裡跳。', ['檸檬', '蜜桃']],
  ['tiger', '老虎', '#F29B30', '#FFF6EA', 'round', '搶答的時候特別兇。', ['檸檬', '藍莓']],
  ['koala', '無尾熊', '#AEB9BB', '#F3E6E8', 'big', '抱著回憶不放手。', ['櫻桃', '抹茶']],
  ['chick', '小雞', '#FFD94A', '#FFF4CC', 'crest', '永遠是大家的學弟妹。', ['蜜桃', '薄荷']],
];
const FLAVOR = { 薄荷: ['#7CCBB0', '#E4F6EF'], 藍莓: ['#6F86D6', '#E3E8FA'], 芋泥: ['#B093D4', '#F0E8F8'], 櫻桃: ['#D2495A', '#FBE0E2'], 蜜桃: ['#F6A6A0', '#FFEDE8'], 抹茶: ['#8FAE4E', '#EEF3DA'], 檸檬: ['#F1DB4B', '#FFF9D6'] };
const BG = ['#F7E1E6', '#DDEBE3', '#FCEBCB', '#DCEAF4', '#E9E4F3', '#FBE7D3'];
const SKIN = ['#EDBE9C', '#F2C9A8', '#D9A47C', '#E4B08A', '#B97F56'], HAIR = ['#2A211F', '#4A2C20', '#7A4A2B', '#1F1B1E', '#A9A9A6', '#9A5A2E'];
const CLOTH = ['#2F5D8C', '#C8503C', '#D9A62E', '#4E7D5B', '#6A4C86', '#D77A94', '#3F8E97', '#8A5A3B'], CUT = ['short', 'long', 'bob', 'short', 'long', 'bob'];
const MONSTER = [['咕嚕', '肚子一餓就會發光。'], ['波波', '最會炒熱氣氛。'], ['毛毛', '抱起來很好睡。'], ['噗噗', '一笑就停不下來。'], ['小嗝', '喝汽水的冠軍。'], ['嘟嘟', '拍照一定站中間。'], ['阿滋', '頭髮永遠在放電。'], ['皮皮', '點名時總是剛好不在。'],
  ['米果', '包包裡都是零食。'], ['啵啵', '見面先給一個擁抱。'], ['嚕嚕', '說好五分鐘到，其實才出門。'], ['豆豆', '小組報告的救星。'], ['呱啦', '一開口就是三小時。'], ['奇奇', '什麼社團都參加過。'], ['麻吉', '一通電話就會出現。'], ['泡芙', '外表酷，內心很軟。'],
  ['轟隆', '走路聲音最大。'], ['咚咚', '敲門只敲兩下。'], ['芝麻', '記得每個人的綽號。'], ['阿布', '迷路也能逛得很開心。'], ['吱吱', '講悄悄話全班都聽到。'], ['喵嗚', '其實不是貓。'], ['滾滾', '用滾的比用走的快。'], ['小光', '專門收集舊時光。']];
const look = i => ({ skin: SKIN[i * 2 % 5], hair: HAIR[i * 5 % 6], cloth: CLOTH[i * 3 % 8], cut: CUT[i % 6], fringe: i % 3 === 1, glass: i % 7 === 3 });
const LIST = [];
for (let v = 0; v < 3; v++) ANI.forEach((a, i) => {
  const n = LIST.length, fl = v && a[6][v - 1], b = [...a]; if (fl) [b[2], b[3]] = FLAVOR[fl];
  LIST.push({ name: (fl || '經典') + a[1] + '裝', say: a[5], kind: '動物裝公仔', bg: BG[(i + v * 2) % 6], draw: () => hood(look(n), b) });
});
for (let v = 0; v < 2; v++) ANI.forEach((a, i) => LIST.push({ name: (v ? '學霸' : '畢業') + a[1], say: a[5], kind: '動物同學', bg: BG[(i + 3 + v) % 6], draw: () => buddy({ ...look(i * 5 + v * 3), glass: !!v }, a, !v) }));
MONSTER.forEach(([m, say], i) => LIST.push({ name: '小怪獸' + m, say, kind: '小怪獸', bg: BG[(i * 5 + 1) % 6], draw: () => monster({ ...look(i), cloth: ['#3F7FD0', '#D8483A', '#E0B23C', '#3FA865', '#8A55C4', '#E57FA3', '#35A3A8', '#D9803A'][i % 8] }, i * 977 + 5, false) }));
LIST.forEach((c, i) => { c.id = 'g' + (i + 1); });
export const CHARS = LIST;
export const charById = id => /^g\d+$/.test(id || '') ? LIST[+id.slice(1) - 1] : undefined;

/* ---------- 輸出 ---------- */
export function toPNG(g, w, h = w, s = 6) {
  const c = cv(w * s, h * s), x = c.getContext('2d');
  for (const k in g) { x.fillStyle = g[k]; x.fillRect(k % w * s, Math.floor(k / w) * s, s, s); }
  return c.toDataURL();
}
export const charPNG = c => c.png ??= toPNG(c.draw().g, 32);
export const charSVG = c => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${c.name}"><circle cx="50" cy="50" r="50" fill="${c.bg}"/><image href="${charPNG(c)}" width="100" height="100"/></svg>`;
export { shade };
