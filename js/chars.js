// 扭蛋角色：84 隻動物（g1–g84）＝ 14 種動物 × 6 種口味。圖樣用開源套件 animal-avatar-generator（MIT），搭配與命名自訂
import { faces, ears, muzzles, eyes, brows, patterns, hairs } from './animalparts.js?v=202612290710';

// [名稱, 耳朵, 口鼻, 固定的頭毛（-1 表示不固定）, 兩句話]
const KIND = [
  ['貓', 0, 10, -1, '嘴上說隨便，其實都記得。', '找到最舒服的位子就不走了。'],
  ['狐狸', 9, 1, -1, '考前重點永遠抓得最準。', '點子最多的就是你。'],
  ['小狗', 1, 0, -1, '看到老朋友就搖尾巴。', '一通電話就會出現。'],
  ['垂耳狗', 7, 3, -1, '最會聽大家說心事。', '說好五分鐘到，其實才出門。'],
  ['熊', 8, 13, -1, '先吃飽，才有力氣回憶。', '見面先給一個擁抱。'],
  ['小鹿', 10, 4, -1, '迷路也能逛得很開心。', '一臉無辜，其實都知道。'],
  ['麋鹿', 6, 2, -1, '每次聚會都準時出現。', '包包裡總有給大家的禮物。'],
  ['山羊', 12, 9, -1, '再難的報告也爬得上去。', '走自己的路，順便帶大家走。'],
  ['綿羊', 3, 6, 0, '早八的夢都還沒醒。', '軟綿綿，但很有主見。'],
  ['長頸鹿', 11, 11, -1, '拍大合照永遠站後排。', '看得最遠，也記得最久。'],
  ['山豬', 5, 7, -1, '衝第一個搶答的人。', '說走就走，行動力滿分。'],
  ['河馬', 8, 8, -1, '一開口就是三小時。', '泡在回憶裡最舒服。'],
  ['水獺', 5, 12, -1, '好東西都會分你一半。', '玩水和玩遊戲都很認真。'],
  ['小鼠', 13, 5, -1, '什麼八卦都聽得到。', '零食藏在哪裡只有你知道。'],
];
const FLAVOR = [['焦糖', '#C98B5A'], ['薄荷', '#7FC4AE'], ['蜜桃', '#F09A93'], ['可可', '#8F6A56'], ['藍莓', '#7F93CC'], ['檸檬', '#E6C455'], ['芋泥', '#AD93CC'], ['奶茶', '#D9B99B'], ['抹茶', '#9BB266'], ['芝麻', '#8E979B']];
const BG = ['#FCF3D4', '#F7E1E6', '#DDEBE3', '#DCEAF4', '#E9E4F3', '#FBE7D3'];

// 順序就是代碼：上線後只能往後加，不能重排；總數要和資料庫的 _gacha_total() 一致
export const CHARS = [];
for (let v = 0; v < 6; v++) KIND.forEach(([kind, ear, muz, hair, ...say], k) => {
  const [fl, col] = FLAVOR[(k * 3 + [0, 3, 6, 2, 5, 8][v]) % 10], n = CHARS.length;
  const hr = hair >= 0 ? hair : [-1, 3, -1, 1, 2, -1][(v + k) % 6], pt = [-1, 1, -1, -1, 2, 0][(v + k * 5) % 6];
  CHARS.push({
    id: 'g' + (n + 1), name: fl + kind, say: say[v % 2], bg: BG[(k + v * 2 + 1) % 6],
    art: () => [faces[0], pt < 0 ? null : patterns[pt], ears[ear], hr < 0 ? null : hairs[hr], muzzles[muz], eyes[(k + v * 3) % 8], brows[(k + v) % 3]].map(f => f ? f(col) : '').join('')
  });
});
export const charById = id => /^g\d+$/.test(id || '') ? CHARS[+id.slice(1) - 1] : undefined;
export const charSVG = c => c.svg ??= `<svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${c.name}"><circle cx="250" cy="250" r="250" fill="${c.bg}"/><g transform="translate(25 42) scale(.9)">${c.art()}</g><path d="M250 0a250 250 0 0 1 0 500" fill="#15212a" fill-opacity=".06"/></svg>`;
