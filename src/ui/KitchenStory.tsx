import { useEffect, useRef } from 'react';
import { kitchenDiary, kitchenStory, type KitchenStep } from '../content/kitchenStory';
import { KitchenStoryArt } from './PixelWorld';

export function KitchenStory({
  path,
  onChange,
  onBack,
}: {
  path: readonly KitchenStep[];
  onChange: (path: readonly KitchenStep[]) => void;
  onBack: () => void;
}) {
  const step = path.at(-1) ?? 'morning';
  const { time, title, text, line, scene, choices } = kitchenStory[step];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  return (
    <div className="kitchen-story">
      <section aria-label="当前一幕">
        <time className="muted">{time}</time>
        <h3 ref={heading} tabIndex={-1}>
          {title}
        </h3>
        {scene && <KitchenStoryArt scene={scene} />}
        {text && <p>{text}</p>}
        {line && (
          <div className="little-note kitchen-dialogue">
            <strong>{line[0]}</strong>
            <p>{line[1]}</p>
          </div>
        )}
        {step === 'diary' && (
          <div className="little-note">
            {kitchenDiary(path).map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        )}
      </section>
      <div className="button-row">
        {choices?.map(([label, next]) => (
          <button key={next} onClick={() => onChange([...path, next])}>
            {label}
          </button>
        ))}
        {step === 'diary' && <button onClick={() => onChange(['morning'])}>从头再看</button>}
      </div>
      <div className="button-row kitchen-navigation">
        {path.length > 1 && <button onClick={() => onChange(path.slice(0, -1))}>回到上一幕</button>}
        <button onClick={onBack}>回到小纸条</button>
      </div>
    </div>
  );
}
