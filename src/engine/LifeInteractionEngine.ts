import { careerTrack, careerActivityLabel } from './CareerEngine';
import { type World, type Activity, activityNames, sceneNames, clamp, HOUR, record } from './model';
import { discoveries } from '../content/places';
import { gifts } from '../content/living';
import { revealSecret } from './SecretEngine';
export const lifePrompts = [
  '你在忙什么？',
  '你的工作或学业怎么样？',
  '你现在感觉怎么样？',
  '你接下来想练什么？',
  '最近花了什么钱？',
  '你的新朋友呢？',
  '给我看看收藏',
  '最近有什么作品？',
  '最近有什么烦恼？',
  '愿意说说心事吗？',
  '讲讲过去的记忆',
  '介绍一下这座城市',
  '最近去了哪里？',
  '讲讲散步见闻',
  '聊聊我们的回忆',
  '建议你多阅读',
  '你不用着急',
];
export function lifeReply(w: World, s: string): string | undefined {
  const turn = w.companion.conversations;
  if (/最近花了什么钱|你的消费|你.*花钱/.test(s)) {
    const recent = w.ledger
      .filter((l) => l.payerId === w.household.active && l.amount < 0)
      .slice(-3);
    return recent.length
      ? `最近花了这几笔：${recent.map((l) => `${l.reason.replace('日常消费 · ', '')}，¥${(-l.amount).toFixed(2)}`).join('；')}。`
      : '账本上暂时没有最近的支出记录。这不代表以前没有花过钱。';
  }
  if (/你在忙什么|你.*(正在做|现在做)/.test(s)) {
    const lead = ['我在', '我这会儿在', '这会儿正忙着'][turn % 3];
    return `${lead}${careerActivityLabel(w)}。我现在在${sceneNames[w.activity.scene]}。${
      w.needs.energy < 30
        ? '有点累了，做完想歇会儿。'
        : w.needs.stress > 65
          ? '有点急，还是慢慢做吧。'
          : '先把手上这点做完。'
    }`;
  }
  if (/你的?(工作|学业|专业|课程)|你接下来想练什么/.test(s)) {
    const track = careerTrack(w.character);
    const progress = w.career?.tracks.find((p) => p.id === track.id);
    if (/想练/.test(s)) {
      const direction = track.directions[progress?.focus ?? 0];
      return `${track.name}这边，我接下来想试试${direction}。还没开始呢。`;
    }
    const ids = new Set(track.duties.map((d) => d.id));
    const recent = w.events.filter((e) => ids.has(e.definition)).slice(-3);
    const fact = recent.length ? recent[turn % recent.length] : undefined;
    return `${track.name}平时会碰到${track.duties
      .slice(0, 2)
      .map((d) => d.title)
      .join('、')}。${fact ? `最近记下了这件事：${fact.text}` : '目前还没有记下实际完成的事。'}`;
  }
  if (/你.*(感觉怎么样|累不累|心情如何|心情怎么样)/.test(s)) {
    if (w.needs.energy < 30) return '这会儿没什么精神，我想先休息一下。';
    if (w.needs.stress > 65) return '手头事情有点多，我想一件件做。等会儿也得歇一下。';
    if (w.needs.mood < 35) return '心情不大好，我先找点简单的事做。你想坐会儿也行。';
    return w.needs.mood >= 65 ? '今天心情挺好。你在忙什么？' : '还好，跟平常差不多。';
  }

  if (/新朋友|你的朋友/.test(s)) {
    const n = w.npcs
      .filter((n) => n.relation.familiarity > 0)
      .sort((a, b) => b.relation.familiarity - a.relation.familiarity)
      .slice(0, 3);
    return n.length
      ? `我认识了${n.map((n) => `${n.name}，是一位${n.job}，喜欢${n.interest}`).join('；')}。`
      : '街坊我还认不全，暂时没认识新朋友。';
  }
  if (/最近去了哪里|去过哪里|散步见闻/.test(s)) {
    const entries = Object.entries(w.living.exploration.visits)
      .sort((a, b) => b[1].last - a[1].last)
      .slice(0, 3);
    const latest = w.living.exploration.discoveries.at(-1);
    const d = discoveries.find((d) => d.id === latest?.id);
    return entries.length
      ? `最近去过${entries.map(([scene]) => sceneNames[scene as keyof typeof sceneNames]).join('、')}。${d ? `我在见闻手册里留下了「${d.name}」：${d.text}` : '有些地方我还不太熟。'}`
      : '我还没去过街区外头。哪天有空想去看看。';
  }
  if (/收藏|礼物/.test(s)) {
    const recent = w.living.exploration.discoveries
      .slice(-2)
      .map((d) => discoveries.find((x) => x.id === d.id)?.name);
    if (recent.length)
      return `这几回出门，我在见闻手册记了${recent.join('、')}。在「散步与见闻」里能翻到，日期也记了。`;
    return w.living.gifts.length
      ? `我还留着这些礼物：${w.living.gifts
          .slice(-3)
          .map((g) => `${gifts.find((d) => d.id === g.definition)?.name}（${g.reaction}）`)
          .join('、')}。`
      : `手边常用的是${w.items
          .slice(0, 3)
          .map((i) => i.name)
          .join('、')}。`;
  }
  if (/作品|画了什么/.test(s)) {
    const c = w.living.creations.filter((c) => c.completed).at(-1);
    return c
      ? `最近完成了${c.kind}「${c.title}」。想看可以翻翻「作品集」。`
      : '还没有做完的。我想再练练。';
  }
  if (/你的烦恼|你.*烦恼|最近有什么烦恼/.test(s))
    return w.needs.stress > 45
      ? `最近压力是 ${Math.round(w.needs.stress)}，${activityNames[w.activity.kind]}完了想歇一会儿。`
      : w.decisions.length
        ? `正在考虑：${w.decisions[0].text}。有空可以在今天页面给我一点建议。`
        : '眼下没什么烦心的。';
  if (/心事|秘密/.test(s)) return revealSecret(w);
  if (/过去的记忆|以前的事/.test(s)) {
    const memories = w.memories.filter((m) => m.subject !== 'player').slice(-5);
    const m = memories[turn % Math.max(1, memories.length)];
    return m ? `我还记得：${m.content}` : '我刚搬来，还没什么旧事可讲。';
  }
  if (/城市|街区介绍/.test(s))
    return `这里是梧桐街，有${Object.values(sceneNames).join('、')}。现在是${w.living.calendar.season}天。${w.living.news.at(-1)?.text || '街区有新消息的话，会贴出来。'}`;
  if (/共同经历|我们的回忆/.test(s)) {
    const a = w.playerActivities.filter((a) => a.confirmedMinutes !== undefined).at(-1);
    const m = w.memories.filter((m) => m.subject === 'player').at(-1);
    return [
      a
        ? `那回${a.label}，你回来填了 ${a.confirmedMinutes} 分钟。`
        : '一起做过的事还没有确认记录。',
      m ? `你还让我记过这句：“${m.content}”。` : '你的其他事，我没存下来。',
    ].join('');
  }
  const suggestion: [RegExp, Activity][] = [
    [/建议你.*(读|阅读)/, 'read'],
    [/建议你.*(休息|慢)/, 'rest'],
    [/建议你.*(创作|画)/, 'create'],
    [/建议你.*(散步|运动)/, 'walk'],
  ];
  const match = suggestion.find(([re]) => re.test(s));
  if (match) {
    w.flags.suggestion = match[1];
    w.flags.suggestionUntil = w.time + 3 * HOUR;
    record(
      w,
      '收到一条生活建议',
      `你建议可以多${activityNames[match[1]]}。等手头的事忙完，再看看能不能安排。`,
      '玩家互动',
      false,
      'player-advice',
    );
    return `好，我记下了。得先看看有没有空${activityNames[match[1]]}。`;
  }
  if (/你可以按自己的节奏|我支持你|你不用着急/.test(s)) {
    const key = 'support-day',
      date = Math.floor(w.time / (24 * HOUR));
    if (w.flags[key] !== date) {
      w.flags[key] = date;
      w.needs.stress = clamp(w.needs.stress - 3);
    }
    return '好，谢谢你。那我先慢慢做。';
  }
}
