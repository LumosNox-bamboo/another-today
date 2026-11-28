import { dialogue } from '../content/dialogue';
import { lifeReply } from './LifeInteractionEngine';
import { type World, gameTime, activityNames, clamp } from './model';

const goodbye =
  /^(?:晚安(?:呀|啦)?|明天见|回头聊|我先去忙了|我先回去了|我(?:先)?睡(?:觉去)?了)[。！!…~～\s]*$/;
const quiet =
  /^(?:[好嗯][，, ]*)?(?:我(?:就|想先?|先)?(?:在这儿|在旁边|安静)?坐一?会儿(?:就好|吧)?|你接着忙吧)[。！!…\s]*$/;

export function reply(w: World, input: string): string {
  const s = input.trim(),
    c = w.character,
    t = c.traits;
  w.companion.conversations++;
  w.companion.familiarity = clamp(w.companion.familiarity + 0.5);
  w.companion.trust = clamp(w.companion.trust + 0.2);
  // Use the existing conversation counter, not the world's simulation RNG.
  const say = (lines: readonly string[], offset = 0) =>
    lines[(w.companion.conversations + offset) % lines.length];
  const intro = t.extraversion < 35 ? '嗯，我在。' : say(dialogue.greeting);
  if (/不要记|别记住|别保存/.test(s))
    return '好，这句我不记。关掉聊天窗口就看不到了。以前保存过的内容，可以到「记忆」里一条条删。';
  if (goodbye.test(s)) return /晚安|明天见|睡/.test(s) ? say(dialogue.goodnight) : '好，回头见。';
  if (quiet.test(s)) return '行，我接着忙手上的事。';
  if (/^你最近写了什么纸条[？?]?$/.test(s)) {
    const note = w.notes?.filter((n) => n.residentId === w.household.active).at(-1);
    return note ? `我最近写了这张。\n${note.text}` : '这几天还没写过纸条。';
  }
  const contextual = lifeReply(w, s);
  if (contextual) return contextual;
  if (/你.*(今天|做了|干了|最近)|发生|经历/.test(s)) {
    const es = w.events.filter((e) => e.definition !== 'activity').slice(-3);
    return es.length
      ? `${intro} ${es.map((e) => `${gameTime(e.time)}，${e.text}`).join(' ')} 我现在在${activityNames[w.activity.kind]}。`
      : `${intro} 我现在在${activityNames[w.activity.kind]}，今天还没什么特别的事。`;
  }
  if (/记得|记住|了解我/.test(s)) {
    const memories = w.memories.filter((m) => m.subject === 'player').slice(-3);
    return memories.length
      ? `你让我记过这些：${memories.map((m) => `“${m.content}”`).join('；')}。想删的话，到「记忆」里就能删。`
      : '这儿还没存过你的事。哪句想留着，可以自己选。';
  }
  if (/没通过|没有通过|未通过|失败|没完成|没有完成|没学会/.test(s)) return say(dialogue.failure);
  if (/难过|累|焦虑|烦|失落|压力|不开心/.test(s))
    return say(dialogue.tired, t.sensitivity > 65 ? 2 : 0);
  if (/开心|成功|完成|通过|学会|终于/.test(s))
    return say(dialogue.happy, t.extraversion > 60 ? 1 : 0);
  if (/建议|应该|工作|辞职/.test(s)) return say(dialogue.advice);
  if (/晚安|睡觉去了/.test(s)) return say(dialogue.goodnight);
  if (/谢谢|多谢/.test(s)) return say(dialogue.thanks);
  if (/你好|早安|回来/.test(s))
    return `${intro} 我正在${activityNames[w.activity.kind]}。${say([
      '想聊聊你今天做了什么吗？也可以先听我说。',
      '一时想不到聊什么，就坐会儿。',
      '要看看我这几天记了什么吗？',
    ])}`;
  if (/学|读书|阅读/.test(s))
    return '要读书？可以在「任务与计划」里写下来，也可以开个番茄钟。回来再填自己做了什么。';
  return say(dialogue.listening);
}

export function chatChoices(
  w: World,
  input: string,
  answer: string,
  previous: readonly string[] = [],
  suggested?: readonly string[],
) {
  if (goodbye.test(input) || suggested?.length === 0) return [];
  const fresh = (choice: string) => choice !== input && !previous.includes(choice);
  if (quiet.test(input)) return ['你接着忙吧。', '我先回去了。'].filter(fresh);
  const fromModel = suggested?.filter(fresh);
  if (fromModel?.length) return fromModel;

  const topic = `${input}\n${answer}`;
  const relevant = /纸条|便签/.test(topic)
    ? ['你最近写了什么纸条？', '跟我说说你今天做了什么。']
    : /工作|学业|试色|练习|想练|答疑|拉花/.test(topic)
      ? ['你接下来想练什么？', '最近有什么作品？', '你在忙什么？']
      : /累|烦|难过|歇会儿|坐会儿/.test(topic)
        ? ['我在这儿坐会儿就好。', '换个话题吧，最近去了哪里？', '我先去忙了。']
        : /散步|去了哪里|见闻/.test(topic)
          ? ['讲讲散步见闻。', '给我看看收藏。']
          : [];
  const other = ['你今天做了什么？', '最近去了哪里？', '你最近写了什么纸条？', '我先去忙了。'];
  const offset = (w.companion.conversations + other.length - 1) % other.length;
  return [...new Set([...relevant, ...other.slice(offset), ...other.slice(0, offset)])]
    .filter(fresh)
    .slice(0, 3);
}

export { startShared as startFocus, returnShared as returnFocus } from './SharedActivityEngine';
