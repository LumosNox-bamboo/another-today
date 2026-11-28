import { useState } from 'react';
import { type World, type Character, jobs } from '../engine/model';
import { careerTracks, majors } from '../content/careers';
import {
  careerTrack,
  careerMilestones,
  setOccupation,
  setCareerDirection,
} from '../engine/CareerEngine';
import { mutate, notify } from '../store';
import { Meter } from './components';
export function CareerPanel({ world: w }: { world: World }) {
  const t = careerTrack(w.character),
    p = w.career?.tracks.find((p) => p.id === t.id);
  const [job, setJob] = useState(w.character.job),
    [major, setMajor] = useState(w.character.major || '通识探索');
  const run = (fn: (w: World) => void) => {
    try {
      mutate(fn);
    } catch (e) {
      notify((e as Error).message);
    }
  };
  return (
    <section className="card career-panel" aria-label="职业与学业路线">
      <h2>
        {t.name} · {w.character.name}
      </h2>
      <p>
        {t.activity === 'work' ? '职业实践' : '学习与生活'}安排：{t.hours[0]}:00–{t.hours[1]}:00，
        {t.daysOff
          .map((d) => ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d])
          .join('、')}
        休息。角色太饿或太困时会先去吃饭或睡觉。
      </p>
      <p>
        已做 {Math.round(p?.minutes || 0)} 游戏分钟 · 当前成果：
        {p?.stage ? t.stages[p.stage - 1] : '刚刚起步'}
      </p>
      <ol className="career-stages">
        {t.stages.map((name, i) => (
          <li key={name} className={(p?.stage || 0) > i ? 'achieved' : ''}>
            {name} · {careerMilestones[i] / 60} 游戏小时{(p?.stage || 0) > i ? ' ✓' : ''}
          </li>
        ))}
      </ol>
      <p className="muted">
        每个阶段至少要做完三种不同的任务。做到一半停下来的工作不计入进度。学习阶段只记录练习。毕业、录用和执业资格各有另外的要求。
      </p>
      <div className="trait-grid">
        {t.skills.map((name, i) => (
          <Meter key={name} label={name} value={p?.skills[i] || 0} />
        ))}
      </div>
      <label>
        发展方向
        <select
          aria-label="发展方向"
          value={
            p?.focus ?? (w.character.traits.discipline >= w.character.traits.extraversion ? 0 : 1)
          }
          onChange={(e) => run((x) => setCareerDirection(x, Number(e.target.value) as 0 | 1))}
        >
          {t.directions.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">选定方向后，相关任务会更常出现，其他任务也还会做。</p>
      <details>
        <summary>这条路线的日常内容</summary>
        {t.duties.map((d) => (
          <article key={d.id}>
            <strong>{d.title}</strong>
            <p>{d.process}。</p>
            <small>
              已实践 {p?.counts[d.id] || 0} 次 · {t.skills[d.skill]}
            </small>
          </article>
        ))}
      </details>
      <details>
        <summary>调整职业或专业</summary>
        <p>
          只调整{w.character.name}
          。当前活动会结束，排好的工作和学习安排会撤下。其他安排和过去的进度都能照常查看。
        </p>
        <label>
          人物职业
          <select
            aria-label="人物职业"
            value={job}
            onChange={(e) => setJob(e.target.value as Character['job'])}
          >
            {jobs
              .filter((j) =>
                w.character.age < 18 ? j === '学生' : w.character.age >= 65 ? j === '无业者' : true,
              )
              .map((j) => (
                <option key={j}>{j}</option>
              ))}
          </select>
        </label>
        {job === '学生' && w.character.age >= 18 && (
          <label>
            人物专业
            <select
              aria-label="人物专业"
              value={major}
              onChange={(e) => setMajor(e.target.value as typeof major)}
            >
              {majors.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
        )}
        <button
          onClick={() =>
            run((x) => {
              setOccupation(x, job, major);
              notify('职业与专业已保存');
            })
          }
        >
          保存职业与专业
        </button>
      </details>
      {!!w.career?.tracks.filter((s) => s.id !== t.id).length && (
        <details>
          <summary>过去的路线</summary>
          {w.career.tracks
            .filter((s) => s.id !== t.id)
            .map((s) => (
              <p key={s.id}>
                {careerTracks.find((t) => t.id === s.id)?.name} · {Math.round(s.minutes)} 分钟 ·{' '}
                {s.stage} 项阶段成果
              </p>
            ))}
        </details>
      )}
    </section>
  );
}
