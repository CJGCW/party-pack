// The monsters: drawings of our own, each a 100 x 100 SVG, standing on the bottom edge (or hanging in the air).

export type MonsterId = 'ghost' | 'bat' | 'spider' | 'slime' | 'mummy' | 'skull' | 'pumpkin' | 'eyeball' | 'plant' | 'yeti' | 'witch' | 'mimic';

const INK = '#1a1230';
const ink = (w = 3) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const eye = (x: number, y: number, r: number, color = '#ffffff', pupil = INK) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" ${ink(2)}/><circle cx="${x}" cy="${y + r * 0.15}" r="${r * 0.42}" fill="${pupil}"/>`;
/** A row of teeth across, points down (or up). */
const teeth = (x0: number, x1: number, y: number, h: number, n: number) => {
  const w = (x1 - x0) / n;
  return `<path d="M${x0} ${y}${Array.from({ length: n }, (_, i) => `L${x0 + (i + 0.5) * w} ${y + h}L${x0 + (i + 1) * w} ${y}`).join('')}Z" fill="#fff8e6" ${ink(1.5)}/>`;
};

export const MONSTERS: { id: MonsterId; name: string; art: string }[] = [
  {
    id: 'ghost',
    name: 'A ghost',
    art: `<path d="M18 92V44a32 34 0 0 1 64 0V92L71 82 60 93 50 82 40 93 29 82Z" fill="#eef3ff" ${ink()}/><path d="M18 52C6 50 4 62 12 68M82 52C94 50 96 62 88 68" fill="none" ${ink(7)}/><path d="M18 52C6 50 4 62 12 68M82 52C94 50 96 62 88 68" fill="none" stroke="#eef3ff" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="39" cy="42" rx="7" ry="10" fill="${INK}"/><ellipse cx="61" cy="42" rx="7" ry="10" fill="${INK}"/><circle cx="41" cy="39" r="2.4" fill="#ff5470"/><circle cx="63" cy="39" r="2.4" fill="#ff5470"/><ellipse cx="50" cy="65" rx="11" ry="13" fill="${INK}"/><ellipse cx="50" cy="71" rx="6" ry="5" fill="#ff7a9c"/>`,
  },
  {
    id: 'bat',
    name: 'A bat',
    art: `<path d="M36 44C24 20 8 22 2 14 2 40 4 54 12 66 18 58 24 60 28 68 32 60 36 60 40 64ZM64 44C76 20 92 22 98 14 98 40 96 54 88 66 82 58 76 60 72 68 68 60 64 60 60 64Z" fill="#6a3fa0" ${ink()}/><path d="M34 30 30 10 46 22H54L70 10 66 30Z" fill="#8a5cc4" ${ink()}/><circle cx="50" cy="46" r="24" fill="#8a5cc4" ${ink()}/>${eye(41, 41, 8, '#ffe14d')}${eye(59, 41, 8, '#ffe14d')}<path d="M36 55Q50 70 64 55Q50 60 36 55Z" fill="${INK}"/>${teeth(41, 59, 57, 9, 2)}`,
  },
  {
    id: 'spider',
    name: 'A spider',
    art: `<path d="M34 56 14 38 6 60M32 64 10 58 4 82M34 72 16 76 12 96M66 56 86 38 94 60M68 64 90 58 96 82M66 72 84 76 88 96" fill="none" ${ink(6)}/><ellipse cx="50" cy="44" rx="29" ry="27" fill="#3f8f5a" ${ink()}/><path d="M38 24 50 38 62 24M34 36 50 48 66 36" fill="none" stroke="#b8f06a" stroke-width="4" stroke-linejoin="round"/><circle cx="50" cy="68" r="19" fill="#2f6f48" ${ink()}/>${eye(42, 62, 7, '#ff5470')}${eye(58, 62, 7, '#ff5470')}${eye(34, 70, 4, '#ff5470')}${eye(66, 70, 4, '#ff5470')}<path d="M43 78 41 90 48 81ZM57 78 59 90 52 81Z" fill="#fff8e6" ${ink(2)}/>`,
  },
  {
    id: 'slime',
    name: 'A slime',
    art: `<path d="M6 94C2 78 14 72 18 56 22 34 34 22 50 22S78 34 82 56C86 72 98 78 94 94Z" fill="#86e04a" ${ink()}/><path d="M26 54C28 40 36 32 44 30" fill="none" stroke="#dcffb0" stroke-width="6" stroke-linecap="round"/>${eye(38, 50, 9)}${eye(62, 44, 12)}<path d="M26 68Q50 60 76 66 74 88 50 88 28 86 26 68Z" fill="#23501a" ${ink()}/>${teeth(31, 70, 67, 9, 5)}<circle cx="20" cy="84" r="4" fill="#dcffb0"/><circle cx="82" cy="80" r="3" fill="#dcffb0"/>`,
  },
  {
    id: 'mummy',
    name: 'A mummy',
    art: `<path d="M30 58 4 48 6 60 30 74ZM70 58 96 48 94 60 70 74Z" fill="#e8dcb8" ${ink()}/><path d="M32 96 30 50H70L68 96H54L50 82 46 96Z" fill="#e8dcb8" ${ink()}/><rect x="27" y="8" width="46" height="46" rx="20" fill="#f2e8c8" ${ink()}/><path d="M28 20 72 14M27 40 73 46M30 48 70 52M30 62 70 56M31 70 69 76M31 84 45 80M55 86 69 82" fill="none" stroke="#a8946a" stroke-width="2.6" stroke-linecap="round"/><path d="M29 24 71 20 72 38 28 36Z" fill="${INK}"/><circle cx="41" cy="29" r="5" fill="#ffd23d"/><circle cx="60" cy="28" r="5" fill="#ffd23d"/><path d="M70 50Q84 56 78 72" fill="none" stroke="#f2e8c8" stroke-width="5" stroke-linecap="round"/>`,
  },
  {
    id: 'skull',
    name: 'A skeleton',
    art: `<path d="M50 58V84M34 64H66M36 73H64M40 82H60" ${ink(10)}/><path d="M50 58V84M34 64H66M36 73H64M40 82H60" stroke="#f4efe0" stroke-width="5.5" stroke-linecap="round"/><path d="M34 64 14 52 10 34M66 64 86 52 90 34M44 86 38 98M56 86 62 98" fill="none" ${ink(9)}/><path d="M34 64 14 52 10 34M66 64 86 52 90 34M44 86 38 98M56 86 62 98" fill="none" stroke="#f4efe0" stroke-width="5" stroke-linecap="round"/><path d="M26 28C26 10 38 4 50 4S74 10 74 28C74 38 68 40 66 44V56H34V44C32 40 26 38 26 28Z" fill="#f4efe0" ${ink()}/><circle cx="40" cy="28" r="8.5" fill="${INK}"/><circle cx="60" cy="28" r="8.5" fill="${INK}"/><circle cx="40" cy="29" r="3.4" fill="#4de1ff"/><circle cx="60" cy="29" r="3.4" fill="#4de1ff"/><path d="M50 36 46 43H54ZM42 48V56M50 48V56M58 48V56M34 48H66" fill="${INK}" ${ink(2)}/>`,
  },
  {
    id: 'pumpkin',
    name: 'A pumpkin head',
    art: `<path d="M34 96C22 82 28 68 50 66S78 82 66 96Z" fill="#4b2a7a" ${ink()}/><path d="M30 76 8 88M70 76 92 88" ${ink(6)}/><path d="M50 14C52 6 60 4 62 8" fill="none" ${ink(7)}/><path d="M50 14C52 6 60 4 62 8" fill="none" stroke="#5f9c3a" stroke-width="4" stroke-linecap="round"/><ellipse cx="50" cy="42" rx="38" ry="29" fill="#ff8a2a" ${ink()}/><path d="M50 14C40 26 40 58 50 70M32 18C22 32 22 52 32 66M68 18C78 32 78 52 68 66" fill="none" stroke="#c95e10" stroke-width="3"/><path d="M26 40 42 30 42 42ZM74 40 58 30 58 42Z" fill="#fff06a" ${ink(2.5)}/><path d="M22 50 32 54 36 50 43 57 50 51 57 57 64 50 68 54 78 50Q70 68 50 68T22 50Z" fill="#fff06a" ${ink(2.5)}/>`,
  },
  {
    id: 'eyeball',
    name: 'A giant eye',
    art: `<path d="M26 58C10 66 20 80 8 94M40 68C34 80 42 86 34 98M60 68C66 80 58 86 66 98M74 58C90 66 80 80 92 94" fill="none" ${ink(9)}/><path d="M26 58C10 66 20 80 8 94M40 68C34 80 42 86 34 98M60 68C66 80 58 86 66 98M74 58C90 66 80 80 92 94" fill="none" stroke="#d0489a" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="40" r="35" fill="#fff6f0" ${ink()}/><path d="M18 34C26 36 28 32 34 36M20 52C28 48 30 54 36 50M82 34C74 34 72 40 66 36M80 54C74 50 70 54 65 50" fill="none" stroke="#ff5470" stroke-width="2.4" stroke-linecap="round"/><circle cx="50" cy="42" r="18" fill="#35c48d" ${ink(2.5)}/><ellipse cx="50" cy="42" rx="5" ry="14" fill="${INK}"/><circle cx="43" cy="34" r="4.5" fill="#fff"/><path d="M15 32A35 35 0 0 1 85 32Q50 14 15 32Z" fill="#d0489a" ${ink()}/>`,
  },
  {
    id: 'plant',
    name: 'A hungry plant',
    art: `<path d="M50 60C54 74 44 82 50 98" fill="none" ${ink(12)}/><path d="M50 60C54 74 44 82 50 98" fill="none" stroke="#4aa83f" stroke-width="7"/><path d="M50 88C30 74 14 78 8 92 26 98 40 98 50 92ZM50 84C68 70 86 74 92 88 74 96 60 96 50 90Z" fill="#4aa83f" ${ink()}/><path d="M50 4 60 14 76 10 78 26 92 34 82 46 86 60 70 62 50 74 30 62 14 60 18 46 8 34 22 26 24 10 40 14Z" fill="#ffc23d" ${ink()}/><circle cx="50" cy="36" r="27" fill="#6a48c8" ${ink()}/><path d="M24 38 76 33Q76 60 50 60T24 38Z" fill="#2a0f3a" ${ink()}/>${eye(39, 23, 6)}${eye(59, 21, 6)}${teeth(27, 74, 36, 9, 6)}<path d="M32 53 38 45 43 57 49 47 54 57 60 46 66 54Q60 61 50 61T32 53Z" fill="#fff8e6" ${ink(1.5)}/>`,
  },
  {
    id: 'yeti',
    name: 'A yeti',
    art: `<path d="M20 60 2 74 8 88 26 78ZM80 60 98 74 92 88 74 78Z" fill="#9fd4ee" ${ink()}/><path d="M14 96 18 40 26 28 24 14 36 20 50 6 64 20 76 14 74 28 82 40 86 96 72 90 62 97 50 90 38 97 28 90Z" fill="#d4f1ff" ${ink()}/><path d="M24 16 14 4 32 14ZM76 16 86 4 68 14Z" fill="#f6d48a" ${ink()}/><path d="M28 34Q50 20 72 34 76 62 50 66 24 62 28 34Z" fill="#5b8fb8" ${ink(2.5)}/>${eye(41, 38, 6.5, '#fff', '#c22')}${eye(59, 38, 6.5, '#fff', '#c22')}<path d="M31 28 46 34M69 28 54 34" ${ink(4)}/><path d="M34 50H66Q64 62 50 62T34 50Z" fill="${INK}"/>${teeth(36, 64, 50, 7, 4)}`,
  },
  {
    id: 'witch',
    name: 'A witch',
    art: `<path d="M22 96C26 72 34 62 50 62S74 72 78 96Z" fill="#3a2a66" ${ink()}/><path d="M28 74 6 64 4 56M72 74 94 64 96 56" fill="none" ${ink(7)}/><path d="M28 74 6 64 4 56M72 74 94 64 96 56" fill="none" stroke="#9ad14a" stroke-width="4" stroke-linecap="round"/><path d="M28 34 20 66 32 60 34 70 40 58M72 34 80 66 68 60 66 70 60 58" fill="#ff8a2a" ${ink()}/><path d="M30 34H70Q72 62 50 68 28 62 30 34Z" fill="#9ad14a" ${ink()}/><path d="M10 34Q50 24 90 34 88 42 50 40 12 42 10 34Z" fill="#2a1d4e" ${ink()}/><path d="M30 31 44 2 58 6 56 10 70 31Q50 26 30 31Z" fill="#3a2a66" ${ink()}/><path d="M33 26 67 26" stroke="#ffd23d" stroke-width="5"/>${eye(41, 45, 5, '#fff06a')}${eye(59, 45, 5, '#fff06a')}<path d="M50 44 46 56 54 55Z" fill="#7db034" ${ink(2)}/><path d="M37 57Q50 68 63 57L58 62 50 61 42 62Z" fill="${INK}" ${ink(2)}/>`,
  },
  {
    id: 'mimic',
    name: 'A biting chest',
    art: `<path d="M8 50H92V94H8Z" fill="#a4672c" ${ink()}/><path d="M6 44C4 16 20 10 50 10S96 16 94 44L84 34H16Z" fill="#b9763a" ${ink()}/><path d="M10 48 16 32H84L90 48V56H10Z" fill="#3a0f24" ${ink(2.5)}/>${teeth(15, 85, 33, 12, 6)}<path d="M12 57 18 44 25 57 32 45 39 57 46 45 53 57 60 45 67 57 74 45 81 57 86 46 90 57Z" fill="#fff8e6" ${ink(1.5)}/><path d="M40 52C38 66 30 74 40 84 52 90 58 76 56 52Z" fill="#ff5a86" ${ink(2.5)}/><path d="M22 58V94M78 58V94M22 12V32M78 12V32" stroke="#ffd23d" stroke-width="6"/>${eye(38, 21, 7, '#fff06a')}${eye(62, 21, 7, '#fff06a')}`,
  },
];

export const MONSTER_BY_ID = Object.fromEntries(MONSTERS.map((m) => [m.id, m])) as Record<MonsterId, (typeof MONSTERS)[number]>;

export const monsterSvg = (id: MonsterId, px: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 104 104" width="${px}" height="${px}">${MONSTER_BY_ID[id].art}</svg>`;
