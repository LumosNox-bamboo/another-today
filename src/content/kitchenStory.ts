export const kitchenStoryTitle = '晚晚和小满的一天';

export type KitchenStep =
  | 'morning'
  | 'note'
  | 'lunchCall'
  | 'home'
  | 'table'
  | 'quiet'
  | 'rain'
  | 'meal'
  | 'radio'
  | 'evening'
  | 'eveningCall'
  | 'song'
  | 'diary';

export type KitchenScene = 'tea' | 'meal' | 'radio' | 'evening' | 'song';

type StoryChoice = readonly [label: string, next: KitchenStep];
type StoryPage = {
  time: string;
  title: string;
  text?: string;
  line?: readonly [speaker: string, text: string];
  scene?: KitchenScene;
  choices?: readonly StoryChoice[];
};

const hall = '08:10 · 玄关';
const kitchen = '12:30 · 厨房';
const evening = '19:40 · 厨房';
const lunchChoices = [
  ['一起吃', 'meal'],
  ['坐一会儿', 'quiet'],
  ['我先去忙', 'evening'],
] as const;
const askAboutRadio = ['收音机修得怎么样了？', 'radio'] as const;

export const kitchenStory: Record<KitchenStep, StoryPage> = {
  morning: {
    time: hall,
    title: '门口的纸条',
    text: '晚晚正要出门还书。拿钥匙的时候，她看见杯子底下压了张纸条。',
    choices: [
      ['拿起来看看', 'note'],
      ['先出门', 'home'],
    ],
  },
  note: {
    time: hall,
    title: '小满的纸条',
    text: '小满拿半张旧购物单写的。',
    line: ['小满', '中午吃番茄面。收音机还没修好，我拿到厨房再试试。'],
    choices: [
      ['面好了叫我', 'lunchCall'],
      ['把纸条放回去', 'home'],
    ],
  },
  lunchCall: {
    time: kitchen,
    title: '面好了',
    text: '晚晚刚进门，小满就从厨房探出头。',
    line: ['小满', '面好了，要不要来一碗？'],
    choices: lunchChoices,
  },
  home: {
    time: '12:30 · 玄关',
    title: '从图书馆回来',
    text: '晚晚把钥匙挂回去，听见小满在厨房拿碗。',
    choices: [
      ['去厨房看看', 'table'],
      ['回房间整理书', 'evening'],
    ],
  },
  table: {
    time: kitchen,
    title: '窗边的椅子',
    text: '窗边有把空椅子。小满在捞面，拆下来的收音机后盖还搁在桌上。',
    choices: lunchChoices,
  },
  quiet: {
    time: kitchen,
    title: '坐一会儿',
    text: '小满给晚晚腾了个地方，又低头去看说明书。晚晚捧着杯子，听雨打在窗台上。',
    scene: 'tea',
    choices: [['再坐会儿', 'rain'], askAboutRadio, ['我先回房间', 'evening']],
  },
  rain: {
    time: kitchen,
    title: '雨还在下',
    text: '小满又翻了一页。水开了，她起来关火。',
    scene: 'tea',
    choices: [askAboutRadio, ['喝完茶就回去', 'evening']],
  },
  meal: {
    time: kitchen,
    title: '番茄面',
    text: '小满把醋瓶递过来。晚晚往碗里滴了一点，尝过以后就把碗往小满那边推。',
    scene: 'meal',
    line: ['晚晚', '你尝尝。就加了点醋。'],
    choices: [askAboutRadio, ['吃完收碗', 'evening']],
  },
  radio: {
    time: kitchen,
    title: '收音机的后盖',
    text: '小满把收音机转过来，指了指背后那张旧贴纸。',
    scene: 'radio',
    line: ['小满', '你看，电台频率还贴着呢。下午我把它挪到窗边，说不定能收到。'],
    choices: [
      ['回去看书', 'evening'],
      ['晚上能听了就叫我', 'eveningCall'],
    ],
  },
  evening: {
    time: evening,
    title: '收音机响了',
    text: '天黑以后，厨房里的收音机忽然唱了起来。小满扶着天线，慢慢把声音调大。',
    scene: 'evening',
    choices: [
      ['搬把椅子过去', 'song'],
      ['接着看书', 'diary'],
    ],
  },
  eveningCall: {
    time: evening,
    title: '小满喊了一声',
    text: '小满扶着天线，朝厨房外头喊。',
    scene: 'evening',
    line: ['小满', '晚晚，能听见了！要不要过来？'],
    choices: [
      ['搬把椅子过去', 'song'],
      ['今晚先不听', 'diary'],
    ],
  },
  song: {
    time: evening,
    title: '听完这首歌',
    text: '晚晚搬了把椅子过来。小满把声音调小了点，两个人就这么坐着，听完了一首歌。',
    scene: 'song',
    choices: [['去写日记', 'diary']],
  },
  diary: {
    time: '22:05 · 晚晚的日记',
    title: '今天',
  },
};

export function kitchenDiary(path: readonly KitchenStep[]) {
  const notes = ['上午去图书馆还了书。'];
  if (path.includes('meal')) notes.push('中午吃了小满煮的番茄面。加一点醋刚好。');
  if (path.includes('quiet')) notes.push('中午在厨房坐了会儿，外面一直在下雨。');
  if (path.includes('song')) notes.push('和小满听完了一首歌。下一首还没听清，杂音又回来了。');
  else if (path.at(-2) === 'evening') notes.push('晚上又看了半章。');
  return notes;
}
