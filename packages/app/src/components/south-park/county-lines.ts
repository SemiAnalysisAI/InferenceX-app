import type { Clip } from './radio';

export const COUNTY_LINES = {
  kenny: ['Oh my God, they killed Kenny!', '天哪，他们杀了肯尼！', 'kenny'],
  home: ['Screw you guys, I’m going home!', '去你们的，我回家了！', 'home'],
  badge: ['Respect my authoritah!', '尊重我的权威！', 'authority'],
  scale: ['I’m not fat, I’m big-boned!', '我不是胖，我是骨架大！', 'fat'],
  okay: ['M’Kay', '好咩？', 'mackey'],
  jobs: ['They took our jobs!', '他们抢走了我们的工作！', 'jobs'],
  towel: ["Don't forget to bring a towel", '别忘了带毛巾', 'towel'],
  toll: ['I need about treefiddy.', '我大概需要三块五。', null],
  foul: ["Oh, I'm sorry, I thought this was America", '噢，对不起，我还以为这里是美国呢。', null],
  birthday: ['That’s right, ’cause it’s my birthday!', '没错，因为今天是我的生日！', 'birthday'],
  grown: [
    'I’m not fat, I just haven’t grown into my body yet, you skinny —!',
    '我不是胖，我只是身体还没长到位，你这个瘦——！',
    'grown',
  ],
  hat: ['Oh, I think you should ask Mr. Hat.', '哦，我觉得你该去问问帽子先生。', 'hat'],
  timmy: ['Timmy!', '提米！', 'timmy'],
  chef: ['Hello there, children!', '孩子们，你们好呀！', 'chef'],
  damn: ['God damn it!', '该死！', 'damn'],
  whatever: ['Whatever, I do what I want!', '随便，我想怎样就怎样！', 'whatever'],
  hate: ['I hate you guys.', '我讨厌你们。', 'hate'],
  crap: ['What the hell is this crap?', '这到底是什么破玩意儿？', 'crap'],
  pfft: ['Pfft. Oh, Terrance.', '噗。哦，特伦斯。', null],
  lesson: ['You know, I’ve learned something today...', '你知道吗，我今天学到了点东西……', null],
} as const satisfies Record<string, readonly [string, string, Clip | null]>;
export type CountyLine = keyof typeof COUNTY_LINES;
export const LINE_FILE = 'south-park-field-lines';
const heardAt = new Map<CountyLine, number>();
export function recordLine(id: CountyLine) {
  const now = Date.now();
  if (now - (heardAt.get(id) ?? 0) < 350) return false;
  heardAt.set(id, now);
  const found = new Set(readLines());
  if (!found.has(id)) {
    found.add(id);
    try {
      localStorage.setItem(LINE_FILE, JSON.stringify([...found]));
    } catch {}
  }
  return true;
}
export function readLines(): CountyLine[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(LINE_FILE) ?? '[]');
    return Array.isArray(list)
      ? list.filter((s): s is CountyLine => Object.hasOwn(COUNTY_LINES, s))
      : [];
  } catch {
    return [];
  }
}
