import { aiReady, useAISettings } from '../ai/settings';
import { kitchenStoryTitle } from '../content/kitchenStory';
import { AIMoment } from './AIMoment';
import type { World } from '../engine/model';
import { mutate } from '../store';
export function Notes({ world: w, onOpenStory }: { world: World; onOpenStory: () => void }) {
  const ai = aiReady(useAISettings());
  const notes = (w.notes || [])
    .filter((n) => n.residentId === w.household.active)
    .slice()
    .reverse();
  return (
    <section aria-label="人物纸条">
      <div className="button-row">
        <button onClick={onOpenStory}>{kitchenStoryTitle}</button>
      </div>
      <p>{w.character.name}给你写的纸条，想起来再看就行。</p>
      {!notes.length && <p>信箱还是空的。白天偶尔会收到纸条，专注或开着免打扰时不会弹出来。</p>}
      {notes.map((n) => (
        <article className="little-note" key={n.id}>
          <strong>{n.author}写给你</strong>
          <small>{new Date(n.time).toLocaleString()}</small>
          {!ai && <p>{n.text}</p>}
          <AIMoment
            world={w}
            kind="note"
            source={n.id}
            basis={n.text}
            label="拆开 AI 纸条"
            directNote
            automatic={n.id === notes[0]?.id}
          />
          <button
            disabled={n.read}
            onClick={() =>
              mutate((x) => {
                const note = x.notes?.find((v) => v.id === n.id);
                if (note) note.read = true;
              })
            }
          >
            {n.read ? '已读' : '读过了'}
          </button>
        </article>
      ))}
    </section>
  );
}
