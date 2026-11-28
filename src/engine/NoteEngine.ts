import { resident } from './HouseholdEngine';
import { careerTrack } from './CareerEngine';
import type { CareerDuty } from '../content/careers';
import {
  type World,
  type LifeEvent,
  uid,
  random,
  DAY,
  HOUR,
  dayKey,
  realDate,
  sceneNames,
  activityNames,
} from './model';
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

function dutyOutcome(event: LifeEvent, duty: CareerDuty) {
  return (['success', 'setback'] as const).find((result) =>
    event.text.startsWith(`${duty.process}。${duty[result]}。`),
  );
}

function careerNote(event: LifeEvent, duty: CareerDuty, followUp: boolean) {
  const outcome = dutyOutcome(event, duty);
  const written = outcome && duty.note?.[outcome];
  if (written) return followUp ? `又试了一回。${written}` : written;
  const result = outcome ? `${duty[outcome]}。` : event.text;
  return followUp
    ? `又做了一回「${duty.title}」。${result}`
    : `这回做了「${duty.title}」。${result}`;
}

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
  const roll = random(w);
  const sent = new Set(w.notes.filter((n) => n.residentId === senderId).map((n) => n.source));
  const duties = new Map(careerTrack(sender.character).duties.map((d) => [d.id, d]));
  const mentioned = new Map<string, LifeEvent>();
  for (const event of sender.events) {
    if (!duties.has(event.definition) || !sent.has(event.id) || event.time > w.time) continue;
    const previous = mentioned.get(event.definition);
    if (!previous || event.time >= previous.time) mentioned.set(event.definition, event);
  }
  const recent = sender.events.filter(
    (e) => !sent.has(e.id) && e.time <= w.time && w.time - e.time < 2 * DAY,
  );
  const careerEvents =
    roll < 0.65
      ? recent.flatMap((event) => {
          const duty = duties.get(event.definition);
          return duty ? [{ event, duty }] : [];
        })
      : [];
  const latestDuties = [
    ...new Map(careerEvents.map((entry) => [entry.duty.id, entry])).values(),
  ].sort((a, b) => a.event.time - b.event.time);
  const followUp = latestDuties
    .filter(({ event, duty }) => {
      const prior = mentioned.get(duty.id);
      if (!prior || event.time <= prior.time || dayKey(event.time) === dayKey(prior.time))
        return false;
      const old = dutyOutcome(prior, duty);
      const current = dutyOutcome(event, duty);
      return old && current && old !== current;
    })
    .at(-1);
  const freshDuties = latestDuties.filter(({ duty }) => !mentioned.has(duty.id));
  const career =
    followUp ?? freshDuties.filter(({ duty }) => duty.note).at(-1) ?? freshDuties.at(-1);
  const everyday = roll < 0.5 ? recent.filter((e) => !duties.has(e.definition)).at(-1) : undefined;
  const text = career
    ? careerNote(career.event, career.duty, Boolean(followUp))
    : everyday
      ? `${everyday.text}\n\n${voice}`
      : roll < 0.75
        ? `我在${sceneNames[sender.activity.scene]}${activityNames[sender.activity.kind]}。${sender.needs.energy < 30 ? '有点累，等会儿想歇一下。' : voice}`
        : voice;
  w.notes.push({
    id: uid(w, 'note'),
    residentId: senderId,
    author: sender.character.name,
    time: now,
    text,
    source: career?.event.id ?? everyday?.id,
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
