import { resident } from './HouseholdEngine';
import { type World, uid, random, HOUR, realDate, sceneNames, activityNames } from './model';
const gentle = [
  '发会儿呆也挺好。',
  '看到这张纸的时候，记得伸个懒腰。',
  '忙的话晚点看也行。',
  '想坐一会儿就坐会儿。',
  '纸就这么大，先打个招呼。',
  '没什么大事，就是想说声嗨。',
  '我把句号画成太阳了。你认得出来吗？',
  '不用回。有空再聊。',
];
export function scheduleNote(w: World, now: number) {
  const s = w.living.notifications;
  if (!s.enabled || s.dnd || w.playerActivities.some((a) => !a.returned)) return;
  const last = w.notes?.at(-1);
  if (last && (now - last.time < 4 * HOUR || now < last.time)) return;
  if (
    (w.notes || []).filter((n) => realDate(n.time) === realDate(now)).length >=
    Math.min(2, s.dailyLimit)
  )
    return;
  if (w.living.notificationCount >= s.dailyLimit && w.living.interactionDay === realDate(now))
    return;
  const h = new Date(now).getHours();
  if (h < 8 || h >= 22) return;
  w.notes ??= [];
  // Oldest sender first: inactive members also get turns within the shared notification budget.
  const candidates = [
    w.household.active,
    ...w.household.members.map((m) => m.id).filter((id) => id !== w.household.active),
  ];
  const lastSent = (id: string) =>
    w.notes!.filter((n) => n.residentId === id).at(-1)?.time ?? -Infinity;
  candidates.sort((a, b) => lastSent(a) - lastSent(b));
  const senderId = candidates[0];
  const sender = resident(w, senderId);
  if (!sender) return;
  const traits = sender.character.traits;
  const styles = [
    {
      weight: traits.discipline,
      text: '没做完的先记下来，明天接着弄。',
    },
    { weight: traits.extraversion, text: '嗨！有空来聊两句呀。' },
    {
      weight: 100 - traits.extraversion,
      text: '写下来容易点。嗯……就是想跟你打个招呼。',
    },
    {
      weight: traits.curiosity,
      text: '我遇到不懂的事就想查。你也会吗？',
    },
    {
      weight: traits.romance,
      text: '要给今天挑个颜色，你挑什么？我还没想好。',
    },
    {
      weight: traits.independence,
      text: '你忙你的。咱们有空再碰头。',
    },
    {
      weight: traits.creativity,
      text: '本来想在边上画两笔，算了，这张纸太小。',
    },
  ];
  let pick = random(w) * styles.reduce((sum, style) => sum + style.weight, 0);
  const voice = styles.find((style) => (pick -= style.weight) < 0)?.text || gentle[0];
  const recent = sender.events
    .filter((e) => !w.notes!.some((n) => n.source === e.id) && w.time - e.time < 2 * 86400000)
    .at(-1);
  const roll = random(w);
  const text =
    recent && roll < 0.5
      ? `${recent.text}\n\n${voice}`
      : roll < 0.75
        ? `我在${sceneNames[sender.activity.scene]}${activityNames[sender.activity.kind]}。${sender.needs.energy < 30 ? '有点累，等会儿想歇一下。' : voice}`
        : voice;
  w.notes.push({
    id: uid(w, 'note'),
    residentId: senderId,
    author: sender.character.name,
    time: now,
    text,
    source: recent && roll < 0.5 ? recent.id : undefined,
    read: false,
  });
  w.notes = w.notes.slice(-100);
  if (w.living.interactionDay !== realDate(now)) {
    w.living.interactionDay = realDate(now);
    w.living.notificationCount = 0;
    w.living.ordinaryCount = 0;
  }
  w.living.notificationCount++;
}
