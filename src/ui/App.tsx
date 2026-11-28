import { AISettingsPanel } from './AISettings';
import { AIMoment } from './AIMoment';
import { aiReady, useAISettings } from '../ai/settings';
import { aiMessages } from '../ai/context';
import { requestAI } from '../ai/client';
import { companionChat } from '../ai/voice';
import { careerTracks } from '../content/careers';
import { CareerPanel } from './CareerPanel';
import { careerActivityLabel } from '../engine/CareerEngine';
import { usePwa } from '../pwa';
import { FocusCompanion } from './FocusCompanion';
import { Notes } from './Notes';
import { KitchenStory } from './KitchenStory';
import { kitchenStoryTitle, type KitchenStep } from '../content/kitchenStory';
import { ResidentRail } from './ResidentRail';
import { CharacterEditor } from './CharacterEditor';
import { Tasks } from './Tasks';
import { useRealClock } from './RealClock';
import { FocusRewards } from './FocusRewards';
import { clockText, focusRemaining } from '../engine/FocusRewardEngine';
import { walletMembers, walletLabel } from '../engine/WalletEngine';
import { commandResident, lifeRole, resident, selectResident } from '../engine/HouseholdEngine';
import { GameStage } from './GameStage';
import { LivingWorld, LivingSettings, CausalityView } from './LivingWorld';
import { InstallApp } from './InstallApp';
import { CloudSync } from './CloudSync';
import { lifePrompts } from '../engine/LifeInteractionEngine';
import { confirmShared } from '../engine/SharedActivityEngine';
import { useEffect, useState, useRef } from 'react';
import {
  Home,
  BookOpen,
  Users,
  Heart,
  Settings,
  MessageCircle,
  Clock,
  Maximize2,
  Minimize2,
  Leaf,
  Send,
  Play,
  Check,
  Download,
  Upload,
  Volume2,
  VolumeX,
  MapPin,
  Flower2,
  NotebookPen,
  History,
  X,
  Trash2,
} from 'lucide-react';
import {
  useGame,
  getSnapshot,
  mutate,
  persist,
  notify,
  dismissReport,
  compact,
  replaceWorld,
} from '../store';
import {
  type World,
  type Trait,
  type LifeEvent,
  sceneNames,
  activityNames,
  traitNames,
  labels,
  dayKey,
  gameTime,
  realDate,
  DAY,
  HOUR,
  MINUTE,
} from '../engine/model';
import { setSpeed, type CatchUpReport, catchUp } from '../engine/SimulationClock';
import { advance } from '../engine/SimulationEngine';
import { chatChoices, reply, startFocus, returnFocus } from '../engine/ConversationEngine';
import { rememberPlayer, forget } from '../engine/MemoryEngine';
import { playerDraft } from '../engine/DiaryEngine';
import { validateWorld } from '../engine/validation';
import { exportSave } from '../persistence';
import { events, chains } from '../content/events';
import { Modal, Meter, Tag, Empty, Avatar, CreateCharacter } from './components';
import { setAmbience } from './audio';
const nav = [
  ['life', '今天', Home],
  ['person', '人物', Flower2],
  ['relations', '关系', Users],
  ['diary', '双人日记', BookOpen],
  ['memory', '记忆', Heart],
  ['history', '人生档案', History],
  ['world', '世界', Leaf],
  ['settings', '设置', Settings],
] as const;
type Tab = (typeof nav)[number][0];
type ChatMessage = {
  role: 'player' | 'character';
  text: string;
  choices?: string[];
  remembered?: boolean;
  ai?: boolean;
  status?: string;
};
const money = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
function Timeline({
  world,
  items,
  limit = 20,
}: {
  world: World;
  items: LifeEvent[];
  limit?: number;
}) {
  return (
    <div className="timeline">
      {items
        .slice(-limit)
        .reverse()
        .map((e) => (
          <article key={e.id}>
            <time>
              {gameTime(e.time)}
              <small>{dayKey(e.time).slice(5)}</small>
            </time>
            <i className={e.important ? 'important' : ''} />
            <div>
              <strong>{e.title}</strong>
              <p>{e.text}</p>
              {e.important && <Tag>{e.category}</Tag>}
              {e.cause && (
                <small className="cause">
                  最初源于：
                  {world.events.find((x) => x.id === e.cause)?.title ||
                    world.memories.find((m) => m.source === e.cause)?.content ||
                    '更早的一次相遇'}
                </small>
              )}
            </div>
          </article>
        ))}
    </div>
  );
}
export function App() {
  const aiSettings = useAISettings();
  const chatRequest = useRef<AbortController | null>(null);
  const chatInput = useRef<HTMLTextAreaElement>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const pwa = usePwa();
  const realNow = useRealClock();
  const s = useGame(),
    w = s.world;
  const [tab, setTab] = useState<Tab>('life'),
    [cloudOpen, setCloudOpen] = useState(false),
    [modal, setModal] = useState<
      'chat' | 'notes' | 'kitchen-story' | 'tasks' | 'rewards' | 'focus' | 'items' | 'new' | null
    >(null),
    [kitchenPath, setKitchenPath] = useState<readonly KitchenStep[]>(['morning']),
    [selectedAnchor, setSelectedAnchor] = useState(''),
    [messages, setMessages] = useState<ChatMessage[]>([]),
    [chatText, setChatText] = useState(''),
    [consent, setConsent] = useState(false),
    [filter, setFilter] = useState(false),
    [confirm, setConfirm] = useState<{ text: string; action: () => void } | null>(null),
    [showReturn, setShowReturn] = useState(true);
  useEffect(() => {
    setMessages([]);
    setChatText('');
    setConsent(false);
  }, [w, w?.household.active, aiSettings]);
  useEffect(() => {
    return () => {
      chatRequest.current?.abort();
      chatRequest.current = null;
      setAiBusy(false);
    };
  }, [w, w?.household.active, modal, aiSettings, s.cloudPaused]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, s.compact, Boolean(w)]);
  useEffect(() => {
    setShowReturn(true);
  }, [w?.playerActivities.at(-1)?.id]);
  useEffect(() => {
    if (!w?.settings.sound) return;
    const resume = () => {
      void setAmbience(true, w.settings.volume);
    };
    window.addEventListener('pointerdown', resume, { once: true });
    return () => window.removeEventListener('pointerdown', resume);
  }, [w?.settings.sound]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirm) setConfirm(null);
        else if (modal) setModal(null);
        else if (s.report) dismissReport();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [modal, confirm, s.report]);
  const replyChoices = messages.at(-1)?.choices ?? [];
  async function send(text = chatText) {
    if (!w || !text.trim() || chatRequest.current || s.cloudPaused) return;
    text = text.trim().slice(0, 2000);
    const owner = w.household.active;
    let answer = '',
      saved = false;
    mutate((world) => {
      answer = reply(world, text);
      if (consent) saved = rememberPlayer(world, text, Date.now());
    });
    const offline: ChatMessage = {
      role: 'character',
      text: answer,
      choices: chatChoices(w, text, answer, replyChoices),
    };
    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: 'player', text, remembered: saved },
      ...(!aiReady(aiSettings) ? [offline] : []),
    ];
    setMessages(nextMessages.slice(-80));
    setChatText('');
    setConsent(false);
    if (!aiReady(aiSettings)) return;
    const controller = new AbortController();
    chatRequest.current = controller;
    setAiBusy(true);
    try {
      const response = await requestAI(
        aiMessages(w, 'chat', text, messages, aiSettings.shareMemories),
        controller.signal,
      );
      if (controller.signal.aborted || getSnapshot().world !== w || w.household.active !== owner)
        return;
      const result = companionChat(response);
      nextMessages.push({
        role: 'character',
        text: result.text,
        choices: chatChoices(w, text, result.text, replyChoices, result.choices),
        ai: true,
      });
      setMessages(nextMessages.slice(-80));
    } catch (e) {
      if (!controller.signal.aborted && getSnapshot().world === w && w.household.active === owner) {
        nextMessages.push({ ...offline, status: (e as Error).message });
        setMessages(nextMessages.slice(-80));
      }
    } finally {
      if (chatRequest.current === controller) {
        chatRequest.current = null;
        setAiBusy(false);
      }
    }
  }
  async function importGame() {
    if (!window.desktop) {
      notify('网页版请在设置中选择 JSON 文件；桌面版支持带校验的导入。');
      return;
    }
    try {
      const r = await window.desktop.importSave();
      if (r?.error) notify(r.error);
      else if (r?.world) {
        const incoming = r.world;
        setConfirm({
          text: '导入将替换当前世界。建议先导出现在的存档。确认载入所选存档？',
          action: () => {
            void replaceWorld(incoming);
            setMessages([]);
            notify('存档已导入。导入时不补算导出后的时间。');
          },
        });
      }
    } catch {
      notify('没有成功导入文件。');
    }
  }
  if (!s.loaded)
    return (
      <div className="loading">
        <Leaf />
        <h2>正在打开存档…</h2>
      </div>
    );
  if (!w)
    return (
      <>
        <CreateCharacter />
        <button className="cloud-entry" onClick={() => setCloudOpen(true)}>
          跨设备存档 / 登录
        </button>
        {cloudOpen && (
          <Modal title="跨设备存档" onClose={() => setCloudOpen(false)}>
            <CloudSync />
          </Modal>
        )}
        {s.error && (
          <div className="recovery">
            <strong>{s.error}</strong>
            <button onClick={importGame}>导入备份</button>
            <p>选择“开始另一个今天”会创建新世界。损坏的原文件请先自行备份。</p>
          </div>
        )}
        {confirm && (
          <Modal title="确认操作" onClose={() => setConfirm(null)}>
            <p>{confirm.text}</p>
            <button
              className="primary"
              onClick={() => {
                confirm.action();
                setConfirm(null);
              }}
            >
              确认
            </button>
          </Modal>
        )}
      </>
    );
  const focus = w.playerActivities.find((a) => !a.returned),
    focusDue = focus && realNow - focus.start >= focus.expectedMinutes * MINUTE;
  const openChat = () => {
    setModal('chat');
  };
  const openFocus = () => setModal('focus');
  const sceneClick = (anchor: string) => {
    setSelectedAnchor(anchor);
    setModal('items');
  };
  return (
    <div
      className={`app game-shell ${tab === 'life' ? 'at-home' : 'in-journal'} ${s.compact ? 'compact' : ''}`}
    >
      {cloudOpen && (
        <Modal title="跨设备存档" onClose={() => setCloudOpen(false)}>
          <CloudSync />
        </Modal>
      )}
      {!s.compact && (
        <aside className="sidebar">
          <button className="brand" onClick={() => setTab('life')}>
            <span className="brand-mark">
              <Home size={25} />
              <i />
            </span>
            <span>
              另一个今天<small>ANOTHER TODAY</small>
            </span>
          </button>
          <div className="sidebar-caption">一段属于 TA 的小小生活</div>
          <nav>
            {nav.map(([id, label, Icon]) => (
              <button
                aria-label={label}
                key={id}
                className={tab === id ? 'active' : ''}
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => setTab(id)}
              >
                <Icon size={19} />
                <span>{label}</span>
                {id === 'life' && w.decisions.length > 0 && <b>{w.decisions.length}</b>}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="tiny-plant">✳</div>
            <p>
              让日子慢一点，
              <br />
              让故事自然发生。
            </p>
            <small>
              <i className="status-dot" /> {window.desktop ? '本地离线世界' : '网页版'} · v0.3
            </small>
          </div>
        </aside>
      )}
      <ResidentRail
        world={w}
        onEdit={async () => {
          if (s.compact) await compact(false);
          setTab('person');
        }}
      />
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            梧桐街 <span>/</span> {nav.find((n) => n[0] === tab)?.[1]}
          </div>
          <button className="notes-entry" onClick={() => setModal('notes')}>
            小纸条
            {(w.notes || []).filter((n) => n.residentId === w.household.active && !n.read).length >
            0
              ? ` · ${(w.notes || []).filter((n) => n.residentId === w.household.active && !n.read).length}`
              : ''}
          </button>
          <div className="top-actions">
            <span
              className={`save-state ${s.error ? 'error' : ''}`}
              title={
                s.error ||
                `上次保存 ${s.savedAt ? new Date(s.savedAt).toLocaleTimeString() : '等待中'}`
              }
            >
              <i className="status-dot" />
              {s.error ? '保存异常' : s.saving ? '正在保存' : '已保存在本地'}
            </span>
            {window.desktop && (
              <button
                className="icon-button"
                title={s.compact ? '完整观察模式' : '桌面小窗 · 自动切换 1 倍'}
                aria-label={s.compact ? '完整观察模式' : '桌面小窗'}
                onClick={() => void compact(!s.compact)}
              >
                {s.compact ? <Maximize2 size={17} /> : <Minimize2 size={17} />}
              </button>
            )}
            <button
              className="icon-button"
              aria-label="环境音"
              title={w.settings.sound ? '关闭环境音' : '开启环境音'}
              onClick={() => {
                const next = !w.settings.sound;
                void setAmbience(next, w.settings.volume);
                mutate((x) => {
                  x.settings.sound = next;
                });
              }}
            >
              {w.settings.sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </button>
          </div>
        </header>
        {pwa.updateReady && (
          <div className="notice" role="status">
            新版已下载：请等待显示“已保存在本地”，然后关闭所有游戏标签页和主屏幕
            App，再重新打开。只刷新可能仍是旧版。
          </div>
        )}
        {(s.notice || s.error) && (
          <div className={`notice ${s.error ? 'warning' : ''}`}>
            <span>{s.error || s.notice}</span>
            <button
              className="icon-button"
              aria-label="关闭提示"
              onClick={() => (s.error ? void persist() : notify(''))}
            >
              <X size={15} />
            </button>
          </div>
        )}
        {focusDue && showReturn && (
          <div className="focus-notice">
            <Leaf size={16} />
            <span>预计的专注时间到了。实际做了什么，等你有空再告诉我。</span>
            <button onClick={openFocus}>我回来了</button>
            <button
              className="icon-button"
              aria-label="稍后提醒"
              onClick={() => setShowReturn(false)}
            >
              <X size={14} />
            </button>
          </div>
        )}
        <main>
          {s.cloudPaused && (
            <div className="notice" role="status">
              云存档正在交接，本机生活已暂时停下。
              <button onClick={() => setTab('settings')}>处理云存档</button>
            </div>
          )}
          {tab === 'world' && !s.compact && <LivingWorld world={w} />}
          {(tab === 'life' || s.compact) && (
            <GameStage
              world={w}
              compact={s.compact}
              onObject={sceneClick}
              onChat={(text) => {
                setModal('chat');
                if (text)
                  setMessages((m) => [
                    ...m,
                    { role: 'character', text, choices: chatChoices(w, '', text) },
                  ]);
              }}
              onFocus={() => setModal('tasks')}
              onRewards={() => setModal('rewards')}
              onDiary={() => setTab('diary')}
              onPerson={() => setTab('person')}
              onResidentPage={async (page) => {
                if (s.compact) await compact(false);
                setTab(page);
              }}
            />
          )}
          {tab === 'person' && !s.compact && (
            <>
              <PageTitle
                eyebrow="A PERSON, ALWAYS BECOMING"
                title={`${w.character.name}的人物小笺`}
                text="日常经历会影响性格，点开可以看最近的变化。"
              />
              <CharacterEditor key={w.household.active} world={w} />
              <CareerPanel key={`career-${w.household.active}`} world={w} />
              <div className="profile-grid">
                <section className="card">
                  <div className="profile-heading">
                    <Avatar world={w} size="large" />
                    <div>
                      <h2>{w.character.name}</h2>
                      <p>
                        {w.character.age} 岁 · {w.character.gender} · {lifeRole(w.character)}
                      </p>
                      <div className="tags">
                        {labels(w.character.traits).map((l) => (
                          <Tag key={l}>{l}</Tag>
                        ))}
                      </div>
                    </div>
                  </div>
                  <dl className="facts">
                    <dt>教育背景</dt>
                    <dd>{w.character.education}</dd>
                    <dt>家庭背景</dt>
                    <dd>{w.character.family}</dd>
                    <dt>居所</dt>
                    <dd>{w.character.housing}</dd>
                    <dt>兴趣</dt>
                    <dd>{w.character.interest}</dd>
                    <dt>职业阶段</dt>
                    <dd>
                      第 {w.character.careerLevel} 阶段 · 技能 {w.character.skill.toFixed(1)}
                    </dd>
                  </dl>
                  <h3>还想做的事</h3>
                  <p>{w.character.goal}</p>
                  <Meter
                    label={
                      w.character.goalProgress < 33
                        ? '阶段一 · 养成习惯'
                        : w.character.goalProgress < 66
                          ? '阶段二 · 积累作品'
                          : '阶段三 · 完成自己的计划'
                    }
                    value={w.character.goalProgress}
                  />
                  <div className="soft-note">藏在心里：{w.character.hiddenWish}</div>
                  <h3>完整状态</h3>
                  <div className="trait-grid">
                    {Object.entries({
                      energy: '精力',
                      hunger: '饥饿',
                      mood: '心情',
                      stress: '压力',
                      social: '社交需求',
                      fun: '娱乐满足',
                      health: '健康',
                    }).map(([k, l]) => (
                      <Meter key={k} label={l} value={w.needs[k as keyof World['needs']]} />
                    ))}
                  </div>
                </section>
                <section className="card">
                  <h2>性格的十个侧面</h2>
                  <div className="trait-grid personality">
                    {Object.entries(traitNames).map(([k, label]) => (
                      <Meter key={k} label={label} value={w.character.traits[k as Trait]} />
                    ))}
                  </div>
                  <h3>最近的改变</h3>
                  {w.evolution.length ? (
                    w.evolution
                      .slice(-6)
                      .reverse()
                      .map((e, i) => (
                        <div className="evolution" key={i}>
                          <span>{dayKey(e.time)}</span>
                          <p>
                            {e.reason}
                            <small>
                              {traitNames[e.trait]} +{e.delta.toFixed(2)}
                            </small>
                          </p>
                        </div>
                      ))
                  ) : (
                    <Empty>性格还没有变化。</Empty>
                  )}
                </section>
              </div>
            </>
          )}
          {tab === 'relations' && !s.compact && (
            <>
              <PageTitle
                eyebrow="PEOPLE ALONG THE WAY"
                title="梧桐街上的人们"
                text="每个人都有自己的计划，有些故事会与你的故事相遇。"
              />
              <div className="relation-grid">
                {w.household.members
                  .filter((m) => m.id !== w.household.active)
                  .map((m) => {
                    const p = resident(w, m.id)!;
                    const bond = w.household.bonds.find(
                      (b) => [b.a, b.b].includes(w.household.active) && [b.a, b.b].includes(m.id),
                    );
                    const shared = p.events
                      .filter((e) => e.definition.startsWith('family-'))
                      .at(-1);
                    const current = w.household.members.find((x) => x.id === w.household.active);
                    return (
                      <section key={m.id} className="card npc-card household-person-card">
                        <div className="npc-heading">
                          <Avatar world={{ ...w, character: p.character }} />
                          <div>
                            <h3>{p.character.name}</h3>
                            <p>
                              {p.character.age} 岁 · {lifeRole(p.character)} ·{' '}
                              {sceneNames[p.activity.scene]} · {activityNames[p.activity.kind]}
                            </p>
                          </div>
                          <Tag>{bond?.type || '同住成员'}</Tag>
                        </div>
                        <p className="npc-story">
                          {shared?.text ||
                            `${p.character.name}正在过自己的今天。切换过去，可以直接安排 TA 的行动。`}
                        </p>
                        <div className="button-row">
                          <button onClick={() => mutate((x) => selectResident(x, m.id))}>
                            切换为主控
                          </button>
                          <button
                            disabled={m.queue.length > 0 || (current?.queue.length ?? 0) > 0}
                            onClick={() =>
                              mutate((x) => {
                                commandResident(x, x.household.active, 'eat', 'apartment', 30);
                                commandResident(x, m.id, 'eat', 'apartment', 30);
                              })
                            }
                          >
                            邀请一起吃饭
                          </button>
                        </div>
                      </section>
                    );
                  })}
                {w.npcs.map((n, i) => (
                  <section key={n.id} className="card npc-card">
                    <div className="npc-heading">
                      <span className={`npc-avatar n${i % 4}`}>{n.name.slice(0, 1)}</span>
                      <div>
                        <h3>{n.name}</h3>
                        <p>
                          {n.age} 岁 · {n.job} · {n.interest}
                        </p>
                      </div>
                      <Tag>{n.relation.type}</Tag>
                    </div>
                    <p className="npc-location">
                      <MapPin size={13} />
                      {sceneNames[n.scene]} · {n.plan}
                    </p>
                    <div className="relation-meters">
                      {Object.entries({
                        familiarity: '熟悉',
                        affection: '好感',
                        trust: '信任',
                        intimacy: '亲密',
                        conflict: '分歧',
                      }).map(([k, label]) => (
                        <Meter
                          key={k}
                          label={label}
                          value={n.relation[k as 'familiarity']}
                          color={k === 'conflict' ? '#bc8e77' : '#93a184'}
                        />
                      ))}
                    </div>
                    <p className="npc-story">{n.memories.at(-1) || '还没有听到 TA 最近的故事。'}</p>
                  </section>
                ))}
              </div>
              <section className="card companion">
                <h2>你和{w.character.name}</h2>
                <p>相处不以签到衡量。每一次自愿的分享，都是新的认识。</p>
                <div className="trait-grid">
                  <Meter label="熟悉感" value={w.companion.familiarity} />
                  <Meter label="信任感" value={w.companion.trust} />
                </div>
                <p className="muted">
                  交流 {w.companion.conversations} 次 · 已授权的共同记忆{' '}
                  {w.memories.filter((m) => m.subject === 'player').length} 条
                </p>
              </section>
            </>
          )}
          {tab === 'diary' && !s.compact && <DiaryView world={w} />}
          {tab === 'memory' && !s.compact && (
            <>
              <PageTitle
                eyebrow="THINGS WORTH KEEPING"
                title={`${w.character.name}的记忆小抽屉`}
                text="这里有角色记下的事。你自己的事只有点了保存才会出现在这里。"
              />
              <div className="profile-grid">
                {(['player', 'character'] as const).map((subject) => (
                  <section className="card" key={subject}>
                    <h2>{subject === 'player' ? '你让 TA 记住的事' : 'TA 自己的回忆'}</h2>
                    {w.memories.filter((m) =>
                      subject === 'player' ? m.subject === 'player' : m.subject !== 'player',
                    ).length === 0 ? (
                      <Empty>
                        {subject === 'player'
                          ? '还没有保存你的私人信息。聊天时可以主动选择“允许记住这条分享”。'
                          : '今天还没有新的记忆。'}
                      </Empty>
                    ) : (
                      w.memories
                        .filter((m) =>
                          subject === 'player' ? m.subject === 'player' : m.subject !== 'player',
                        )
                        .slice()
                        .reverse()
                        .map((m) => (
                          <article className="memory" key={m.id}>
                            <div>
                              <small>
                                {subject === 'player'
                                  ? new Date(m.timestamp).toLocaleDateString()
                                  : dayKey(m.timestamp)}{' '}
                                · {m.emotion}
                              </small>
                              <p>{m.content}</p>
                              <div className="tags">
                                {m.tags.slice(0, 2).map((t) => (
                                  <Tag key={t}>{t}</Tag>
                                ))}
                              </div>
                            </div>
                            <button
                              className="icon-button"
                              aria-label={`删除记忆 ${m.content.slice(0, 15)}`}
                              onClick={() =>
                                setConfirm({
                                  text: '删除这条长期记忆？已手动保存的玩家日记独立保留，如有引用请在日记中修改。',
                                  action: () => mutate((x) => forget(x, m.id)),
                                })
                              }
                            >
                              <Trash2 size={15} />
                            </button>
                          </article>
                        ))
                    )}
                  </section>
                ))}
              </div>
            </>
          )}
          {tab === 'history' && !s.compact && (
            <>
              <PageTitle
                eyebrow="A LIFE IN LITTLE CHAPTERS"
                title="人生时间线"
                text="按时间查看角色经历过的事。"
              />
              <CausalityView world={w} />
              <div className="history-layout">
                <section className="card">
                  <header className="section-heading">
                    <h2>生活时间线</h2>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={filter}
                        onChange={(e) => setFilter(e.target.checked)}
                      />
                      只看重要事件
                    </label>
                  </header>
                  <p className="muted">
                    显示最近 {filter ? '重要事件' : '生活事件'}，最多 100 条。每日整理保存在日记中。
                  </p>
                  <Timeline
                    world={w}
                    items={w.events.filter((e) => !filter || e.important)}
                    limit={100}
                  />
                </section>
                <aside>
                  <section className="card">
                    <h2>正在展开的故事</h2>
                    {w.chains.length ? (
                      w.chains.map((c) => (
                        <div className="chain" key={c.id}>
                          <strong>{chains.find((d) => d.id === c.id)?.title}</strong>
                          <small>
                            {c.status === 'active'
                              ? `第 ${c.stage} / 4 个片刻 · ${w.decisions.some((d) => d.chainId === c.id) ? '等你聊聊' : `下一步不早于 ${dayKey(c.due)}`}`
                              : c.status === 'complete'
                                ? '新的开始'
                                : '先到这里'}
                          </small>
                        </div>
                      ))
                    ) : (
                      <Empty>一些故事，最初只是一次普通的出门。</Empty>
                    )}
                  </section>
                  <section className="card">
                    {w.ledger.some((l) => !l.payerId) && (
                      <details>
                        <summary>迁移前的旧共享账单（不计入当前个人账本）</summary>
                        {w.ledger
                          .filter((l) => !l.payerId)
                          .slice(-15)
                          .reverse()
                          .map((l) => (
                            <p key={l.id}>
                              {l.reason} · {money(l.amount)} · {dayKey(l.time)}
                            </p>
                          ))}
                      </details>
                    )}
                    <h2>
                      {w.character.name}的{walletLabel(w)} · 收支小本
                    </h2>
                    <p className="muted">当前余额（不是累计收入或支出）</p>
                    <div className="ledger-total">¥ {money(w.money)}</div>
                    <p className="muted">以下显示当前账户最近 15 笔收支。</p>
                    {!w.ledger.some((l) => l.payerId && walletMembers(w).includes(l.payerId)) && (
                      <p>当前账户暂无可显示的账单；这不表示历史支出为零。</p>
                    )}
                    {w.ledger
                      .filter((l) => !!l.payerId && walletMembers(w).includes(l.payerId))
                      .slice(-15)
                      .reverse()
                      .map((l) => (
                        <div className="ledger" key={l.id}>
                          <div>
                            {l.payerId ? l.reason : `迁移前共享账单 · ${l.reason}`}
                            <small>
                              {dayKey(l.time)} {gameTime(l.time)}
                            </small>
                          </div>
                          <b className={l.amount >= 0 ? 'income' : ''}>
                            {l.amount >= 0 ? '+' : ''}
                            {money(l.amount)}
                          </b>
                        </div>
                      ))}
                  </section>
                </aside>
              </div>
            </>
          )}
          {tab === 'settings' && !s.compact && (
            <SettingsView
              world={w}
              importGame={importGame}
              newGame={() =>
                setConfirm({
                  text: '重新开始会替换当前世界。请先导出存档留作备份。确认进入角色创建？',
                  action: () => setModal('new'),
                })
              }
            />
          )}
          {!s.compact && (
            <footer className="page-footer">
              <Leaf size={13} />
              <span>《另一个今天》</span>
              <span>
                游戏世界 {dayKey(w.time)} · 现实 {realDate(Date.now())}
              </span>
            </footer>
          )}
        </main>
      </div>
      {modal === 'chat' && (
        <Modal title={`和${w.character.name}聊聊天`} onClose={() => setModal(null)}>
          <div className="chat-meta">
            <Avatar world={w} />
            <div>
              <strong>{w.character.name}</strong>
              <p>
                {aiReady(aiSettings)
                  ? 'AI 对话 · 使用角色近况和游戏记录'
                  : '离线对话 · 使用游戏记录和你保存的记忆'}
              </p>
            </div>
          </div>
          <div
            className="messages"
            ref={(el) => {
              if (el) el.scrollTop = el.scrollHeight;
            }}
          >
            {!aiReady(aiSettings) && (
              <div className="message character">你来啦。我正忙着{careerActivityLabel(w)}呢。</div>
            )}
            {messages.map((m, i) => (
              <div className={`message ${m.role}`} key={i}>
                {m.text}
                {m.ai && <small>AI 回复 · 不会改游戏记录</small>}
                {m.status && <small role="status">{m.status} 已使用本地回复。</small>}
                {m.remembered && (
                  <small>
                    <Check size={12} />
                    已存到「记忆」
                  </small>
                )}
              </div>
            ))}
          </div>
          {aiBusy && (
            <div className="soft-note" role="status">
              {w.character.name}正在输入…
              <button onClick={() => chatRequest.current?.abort()}>取消等待</button>
            </div>
          )}
          {replyChoices.length > 0 && !aiBusy && (
            <div className="chat-replies" role="group" aria-label="可以这样接">
              <small>可以这样接</small>
              <div className="quick-prompts">
                {replyChoices.map((choice) => (
                  <button
                    key={choice}
                    disabled={s.cloudPaused}
                    onClick={() => {
                      setChatText((draft) =>
                        !draft.trim() || replyChoices.includes(draft)
                          ? choice
                          : `${draft.trimEnd()}\n${choice}`.slice(0, 2000),
                      );
                      chatInput.current?.focus();
                    }}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            </div>
          )}
          <details
            className="chat-topics"
            open={!messages.some((message) => message.role === 'player')}
          >
            <summary>其他话题</summary>
            <div className="quick-prompts">
              {['你今天做了什么？', '你记得我什么？', '今天有点累', ...lifePrompts].map((text) => (
                <button
                  key={text}
                  disabled={aiBusy || s.cloudPaused}
                  onClick={() => void send(text)}
                >
                  {text}
                </button>
              ))}
            </div>
          </details>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <div className="chat-input">
              <textarea
                ref={chatInput}
                aria-label="聊天内容"
                placeholder="把今天的一小段，告诉 TA…"
                maxLength={2000}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button
                className="primary"
                type="submit"
                aria-label="发送"
                disabled={!chatText.trim() || aiBusy || s.cloudPaused}
              >
                <Send size={18} />
              </button>
            </div>
            <label className="check consent">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              允许记住这条分享（可随时删除）
            </label>
          </form>
          <small className="muted">
            {aiReady(aiSettings)
              ? '本次聊天会发送到你设置的 API；未授权的聊天不写入游戏存档。AI 表达可能有误，请以原始记录为准。'
              : '未授权的聊天不写入存档。离线规则对话理解有限；它不会推断你未说明的经历。'}
          </small>
        </Modal>
      )}
      {modal === 'tasks' && (
        <Modal title="任务与计划" onClose={() => setModal(null)}>
          <Tasks world={w} onTimer={openFocus} onRewards={() => setModal('rewards')} />
        </Modal>
      )}
      {modal === 'notes' && (
        <Modal title="小纸条" onClose={() => setModal(null)}>
          <Notes world={w} onOpenStory={() => setModal('kitchen-story')} />
        </Modal>
      )}
      {modal === 'kitchen-story' && (
        <Modal
          title={kitchenStoryTitle}
          onClose={() => setModal(null)}
          showResidentSwitcher={false}
        >
          <KitchenStory
            path={kitchenPath}
            onChange={setKitchenPath}
            onBack={() => setModal('notes')}
          />
        </Modal>
      )}
      {modal === 'rewards' && (
        <Modal title="我的奖励" onClose={() => setModal(null)}>
          <FocusRewards world={w} />
        </Modal>
      )}
      {modal === 'focus' && <FocusModal world={w} onClose={() => setModal(null)} />}
      {modal === 'items' && (
        <Modal title="物件也有自己的记忆" onClose={() => setModal(null)}>
          {w.items.filter((i) => i.anchor === selectedAnchor).length ? (
            w.items
              .filter((i) => i.anchor === selectedAnchor)
              .map((i) => (
                <article className="item-memory" key={i.id}>
                  <Flower2 size={28} />
                  <h3>{i.name}</h3>
                  <p>{i.description}</p>
                  <small>
                    {dayKey(i.acquired)} 来到这里 · 使用 {i.uses} 次
                  </small>
                  <p className="muted">
                    来源：{w.events.find((e) => e.id === i.source)?.title || i.source}
                  </p>
                </article>
              ))
          ) : (
            <Empty>
              {selectedAnchor === 'bed'
                ? '一张可以好好休息的床。今晚也会在这里睡个好觉。'
                : selectedAnchor === 'kitchen'
                  ? '厨房里有锅和碗，随时可以做点吃的。'
                  : '一张适合放空、阅读的沙发。'}
            </Empty>
          )}
        </Modal>
      )}
      {modal === 'new' && (
        <div className="new-game-overlay">
          <CreateCharacter
            onCancel={() => {
              setModal(null);
              setMessages([]);
              setTab('life');
            }}
          />
        </div>
      )}
      {s.report && (
        <Welcome
          world={w}
          report={s.report}
          onClose={dismissReport}
          onChat={() => {
            mutate((world) => selectResident(world, s.report!.residentId));
            dismissReport();
            openChat();
          }}
        />
      )}
      {confirm && (
        <Modal title="确认一下" onClose={() => setConfirm(null)}>
          <p>{confirm.text}</p>
          <div className="button-row end">
            <button onClick={() => setConfirm(null)}>取消</button>
            <button
              className="primary"
              onClick={() => {
                confirm.action();
                setConfirm(null);
              }}
            >
              确认
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function PageTitle({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
    </div>
  );
}
function Welcome({
  world,
  report: r,
  onClose,
  onChat,
}: {
  world: World;
  report: CatchUpReport;
  onClose: () => void;
  onChat: () => void;
}) {
  const person = resident(world, r.residentId);
  const w = { ...world, ...person, living: { ...world.living, ...person?.living } };
  const [detail, setDetail] = useState(false),
    [important, setImportant] = useState(false);
  const list = w.events.filter((e) => r.events.includes(e.id) && (!important || e.important));
  return (
    <Modal title={r.crossedNight ? '昨夜与今晨' : '你不在的这段时间'} onClose={onClose} wide>
      <div className="welcome-intro">
        <Avatar world={w} size="large" />
        <div>
          <span className="eyebrow">WELCOME BACK</span>
          <h2>{w.character.name}：你回来啦，今天也有自己的故事。</h2>
          <p>
            现实经过 {Math.round(r.realElapsed / MINUTE)} 分钟 · 游戏推进{' '}
            {(r.gameElapsed / HOUR).toFixed(1)} 小时
          </p>
        </div>
      </div>
      <p className="soft-note">
        {r.events.length
          ? list
              .filter((e) => e.definition !== 'activity')
              .slice(-3)
              .map((e) => e.text)
              .join(' ') || '和平常一样，吃饭、休息。'
          : '这段时间没发生什么特别的事。'}
        {r.skipped > 0 &&
          ` 离线补算上限之外的 ${(r.skipped / DAY).toFixed(1)} 个游戏日视作休整，没有推进游戏日期，也未产生收入或事件。`}
      </p>
      <p className="muted">
        余额净变化是账户收入减去支出，不是消费总额；净变化为 0
        也可能有消费。核心家庭显示共享账户的变化。
      </p>
      {r.recentTransactions.length > 0 && (
        <section aria-label="离线期间本人最近收支">
          <strong>{w.character.name}在这段时间最近的收支</strong>
          {r.recentTransactions.map((l) => (
            <p key={l.id}>
              {l.reason} · {l.amount >= 0 ? '+' : ''}¥{l.amount.toFixed(2)}
            </p>
          ))}
          <small>最多列出最近 5 笔本人账单，不是全部历史收支。</small>
        </section>
      )}
      <div className="return-stats">
        {[
          ['心情', `${r.moodDelta >= 0 ? '+' : ''}${r.moodDelta.toFixed(0)}`],
          ['余额净变化', `${r.moneyDelta >= 0 ? '+' : ''}¥${money(r.moneyDelta)}`],
          ['新记忆', r.newMemories],
          ['关系熟悉度', `+${r.relationshipDelta}`],
          ['新物品', r.newItems],
        ].map(([label, v]) => (
          <div key={label}>
            <strong>{v}</strong>
            <small>{label}</small>
          </div>
        ))}
      </div>
      <div className="button-row">
        <button onClick={() => setDetail(!detail)}>
          {detail ? '收起时间线' : '查看详细时间线'}
        </button>
        <button
          onClick={() => {
            setImportant(!important);
            setDetail(true);
          }}
        >
          {important ? '显示所有小事' : '只看重要事件'}
        </button>
      </div>
      {detail && (
        <div className="return-timeline">
          <Timeline world={w} items={list} limit={100} />
          <small className="muted">最多展示最近 100 条。更早的每天，已经整理进小人的日记。</small>
        </div>
      )}
      <div className="button-row end">
        <button onClick={onClose}>继续观察</button>
        <button className="primary" onClick={onChat}>
          聊聊这段时间 <MessageCircle size={15} />
        </button>
      </div>
    </Modal>
  );
}
function FocusModal({ world: w, onClose }: { world: World; onClose: () => void }) {
  const now = useRealClock();
  const [completed, setCompleted] = useState(false);
  const [label, setLabel] = useState('学习'),
    [custom, setCustom] = useState(''),
    [minutes, setMinutes] = useState(25),
    [actual, setActual] = useState(''),
    [note, setNote] = useState('');
  const active = w.playerActivities.find((a) => !a.returned),
    last = w.playerActivities.at(-1);
  return (
    <Modal title="一起专注，各自生活" onClose={onClose}>
      {active ? (
        <>
          <div className="focus-clock">
            {clockText(focusRemaining(active, now))}
            <small>
              {focusRemaining(active, now) === 0
                ? '时间到了，请确认实际完成情况'
                : '现实时间倒计时 · 游戏暂停也会继续'}
            </small>
          </div>
          <p className="center">
            原计划{active.label} {active.expectedMinutes} 分钟。实际完成情况由你回来后确认。
          </p>
          <button className="full-button" onClick={onClose}>
            收起窗口，边看边专注
          </button>
          <FocusCompanion world={w} />
          <button
            className="primary full-button"
            onClick={() => mutate((x) => returnFocus(x, Date.now()))}
          >
            我回来了
          </button>
        </>
      ) : last?.returned && last.confirmedMinutes === undefined ? (
        <>
          <p>
            原计划{last.label} {last.expectedMinutes}分钟，
            {Math.round((last.returned - last.start) / MINUTE)}分钟后返回游戏。
            <b>这不等于实际活动时长。</b>
          </p>
          <label>
            实际进行了多少分钟？（由你确认）
            <input
              aria-label="实际活动分钟"
              type="number"
              min="0"
              max="1440"
              placeholder="例如 20"
              value={actual}
              onChange={(e) => setActual(e.target.value)}
            />
          </label>
          <label>
            实际做了什么？
            <textarea
              maxLength={2000}
              placeholder="只记录你愿意告诉 TA 的部分"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={completed}
              onChange={(e) => setCompleted(e.target.checked)}
            />
            我确认完成了这次现实任务
          </label>
          <div className="button-row end">
            <button onClick={onClose}>暂不确认</button>
            <button
              className="primary"
              disabled={
                actual === '' ||
                !Number.isFinite(Number(actual)) ||
                Number(actual) < 0 ||
                Number(actual) > 1440
              }
              onClick={() => {
                mutate((x) => {
                  confirmShared(x, last.id, Number(actual), note, completed);
                  if (x.playerActivities.find((a) => a.id === last.id)?.rewardGranted)
                    notify('完成记录 +1，随机奖励已放入首页的「我的奖励」。');
                });
                onClose();
              }}
            >
              确认保存
            </button>
            <button
              onClick={() => {
                mutate((x) => {
                  x.playerActivities = x.playerActivities.filter((a) => a.id !== last.id);
                });
              }}
            >
              删除这次计划
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">不用打卡，不扣分。你回来时，再交换今天的小小进度。</p>
          <div className="form-grid">
            <label>
              准备做什么
              <select value={label} onChange={(e) => setLabel(e.target.value)}>
                {['学习', '收拾房间', '工作', '阅读', '运动', '休息', '睡前回顾', '自定义事项'].map(
                  (x) => (
                    <option key={x}>{x}</option>
                  ),
                )}
              </select>
            </label>
            <label>
              预计时间（分钟）
              <input
                aria-label="预计分钟"
                type="number"
                min="1"
                max="1440"
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
              />
            </label>
          </div>
          <div>
            {label === '自定义事项' && (
              <label>
                事项名称
                <input
                  maxLength={100}
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  placeholder="例如：练习钢琴"
                />
              </label>
            )}
          </div>
          <div className="quick-prompts">
            {[15, 25, 30, 45, 60].map((m) => (
              <button key={m} onClick={() => setMinutes(m)}>
                {m} 分钟
              </button>
            ))}
          </div>
          <button
            className="primary full-button"
            disabled={!Number.isFinite(minutes) || minutes < 1 || minutes > 1440}
            onClick={() => {
              mutate((x) =>
                startFocus(
                  x,
                  label === '自定义事项' ? custom.trim() || '自定义事项' : label,
                  minutes,
                  Date.now(),
                ),
              );
            }}
          >
            开始一起专注 <Leaf size={15} />
          </button>
        </>
      )}
    </Modal>
  );
}
function DiaryView({ world: w }: { world: World }) {
  const [playerDate, setPlayerDate] = useState(realDate(Date.now())),
    [gameDate, setGameDate] = useState(dayKey(w.time)),
    [draft, setDraft] = useState(
      w.playerDiaries.find((d) => d.date === realDate(Date.now()))?.text || '',
    ),
    [editing, setEditing] = useState(false);
  const saved = w.playerDiaries.find((d) => d.date === playerDate),
    diary = w.diaries.find((d) => d.date === gameDate);
  const dayEvents = w.events.filter((e) => dayKey(e.time) === gameDate);
  const setDate = (v: string) => {
    setPlayerDate(v);
    setDraft(w.playerDiaries.find((d) => d.date === v)?.text || '');
    setEditing(false);
  };
  return (
    <>
      <PageTitle
        eyebrow="TWO LIVES, ONE DAY"
        title="我们的今天"
        text="虽然过着不同的生活，今天也有属于我们的共同片刻。"
      />
      <div className="diary-grid">
        <section className="diary-page">
          <header>
            <span className="diary-person">
              你<span>现实中的一天</span>
            </span>
            <input
              aria-label="玩家日记日期"
              type="date"
              value={playerDate}
              onChange={(e) => setDate(e.target.value)}
            />
          </header>
          <div className="diary-line" />
          <h2>{playerDate.slice(5).replace('-', '月')}日 · 我的小小记录</h2>
          <p className="diary-intro">这是你的日记，想写什么都可以。</p>
          {editing ? (
            <textarea
              className="diary-editor"
              aria-label="玩家日记正文"
              maxLength={12000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="今天想记点什么？"
            />
          ) : saved?.text ? (
            <p className="diary-prose">{saved.text}</p>
          ) : (
            <Empty>这页还没写。可以自己写，也可以用已确认的记录起一份草稿。</Empty>
          )}
          <div className="button-row">
            {editing ? (
              <>
                <button
                  className="primary"
                  onClick={() => {
                    mutate((x) => {
                      x.playerDiaries = x.playerDiaries.filter((d) => d.date !== playerDate);
                      x.playerDiaries.push({ date: playerDate, text: draft });
                      x.playerDiaries = x.playerDiaries.slice(-400);
                    });
                    setEditing(false);
                    notify('玩家日记已保存。');
                  }}
                >
                  保存这一页
                </button>
                <button
                  onClick={() => {
                    setDraft(saved?.text || '');
                    setEditing(false);
                  }}
                >
                  取消编辑
                </button>
              </>
            ) : (
              <button
                onClick={() => {
                  setDraft(saved?.text || '');
                  setEditing(true);
                }}
              >
                <NotebookPen size={15} />
                自己写几句
              </button>
            )}
            <button
              onClick={() => {
                const text = playerDraft(w, playerDate);
                if (!text) {
                  notify('这一天没有已授权的分享或活动记录，不会自动补写经历。');
                  return;
                }
                setDraft(draft ? `${draft}\n\n${text}` : text);
                setEditing(true);
              }}
            >
              整理已确认记录
            </button>
          </div>
          <div className="player-activity-list">
            {w.playerActivities
              .filter((a) => realDate(a.start) === playerDate)
              .map((a) => (
                <article key={a.id}>
                  <Clock size={14} />
                  <div>
                    <strong>{a.label}</strong>
                    <p>
                      计划 {a.expectedMinutes} 分钟 ·{' '}
                      {a.confirmedMinutes !== undefined
                        ? `确认实际 ${a.confirmedMinutes} 分钟`
                        : a.returned
                          ? '已返回，实际时长未确认'
                          : '完成情况待确认'}
                    </p>
                    {a.note && <p>{a.note}</p>}
                  </div>
                </article>
              ))}
          </div>
        </section>
        <section className="diary-page character-diary">
          <header>
            <span className="diary-person">
              {w.character.name}
              <span>游戏世界的一天</span>
            </span>
            <select
              aria-label="小人日记日期"
              value={gameDate}
              onChange={(e) => setGameDate(e.target.value)}
            >
              {[...new Set([dayKey(w.time), ...w.diaries.map((d) => d.date)])]
                .sort()
                .reverse()
                .map((d) => (
                  <option key={d}>{d}</option>
                ))}
            </select>
          </header>
          <div className="diary-line" />
          <h2>{diary?.title || `${gameDate.slice(5).replace('-', '月')}日 · 今天`}</h2>
          <p className="diary-intro">
            {diary
              ? `心情：${diary.mood} · 记了 ${diary.eventIds.length} 件事`
              : '这一天还没过完。结束后会整理成一篇日记。'}
          </p>
          {diary ? (
            <p className="diary-prose">{diary.body}</p>
          ) : (
            <Timeline world={w} items={dayEvents} limit={8} />
          )}
          <AIMoment
            world={w}
            kind="diary"
            source={gameDate}
            basis={`${gameDate}：${
              diary?.body ||
              dayEvents
                .slice(-6)
                .map((e) => e.text)
                .join('；') ||
              '今天尚无事件记录。'
            }`}
            label="听 TA 回顾这一天 · AI"
          />
          <div className="diary-signature">
            想记点什么，随时回来写。
            <br />
            <span>— {w.character.name}</span>
          </div>
        </section>
      </div>
      <p className="diary-footnote">
        游戏和现实用各自的日期。开加速时，现实里的一天可能已经过了好几个游戏日。
      </p>
    </>
  );
}
function SettingsView({
  world: w,
  importGame,
  newGame,
}: {
  world: World;
  importGame: () => void;
  newGame: () => void;
}) {
  const [paths, setPaths] = useState('浏览器 localStorage（与桌面存档分开）');
  useEffect(() => {
    void window.desktop?.paths().then((p) => setPaths(p.data));
  }, []);
  return (
    <>
      <PageTitle
        eyebrow="MAKE YOURSELF AT HOME"
        title="游戏设置"
        text="时间、存档和声音都在这里设置。"
      />
      <div className="settings-grid">
        <AISettingsPanel />
        <CloudSync />
        <InstallApp />
        <LivingSettings world={w} />
        <section className="card">
          <h2>时间与自主生活</h2>
          <label>
            游戏时间倍率
            <select
              value={w.settings.speed}
              onChange={(e) =>
                mutate((x) => {
                  setSpeed(x, Number(e.target.value) as World['settings']['speed']);
                })
              }
            >
              <option value={0}>暂停（关闭后也不推进）</option>
              <option value={1}>1× 现实同步陪伴</option>
              <option value={4}>4× 人生观察加速</option>
              <option value={12}>12× 人生观察加速</option>
            </select>
          </label>
          <label>
            最多补算的游戏时间
            <select
              value={w.settings.offlineDays}
              onChange={(e) =>
                mutate((x) => {
                  x.settings.offlineDays = Number(e.target.value) as 1 | 7 | 30;
                })
              }
            >
              <option value={1}>1 个游戏日</option>
              <option value={7}>7 个游戏日（推荐）</option>
              <option value={30}>30 个游戏日</option>
            </select>
          </label>
          <p className="muted">
            离开久了，回来时可以按天翻日记。超过上限的那段时间算作休息，不会多算收入，也不会发生大事。
          </p>
          <label>
            建议参与方式
            <select
              value={w.settings.advice}
              onChange={(e) =>
                mutate((x) => {
                  x.settings.advice = e.target.value as World['settings']['advice'];
                })
              }
            >
              <option value="autonomous">自主生活 · 小故事由 TA 选择</option>
              <option value="sometimes">偶尔征求建议</option>
              <option value="important">重要事情询问</option>
            </select>
          </label>
          <p className="muted">换工作、搬家和确认亲密关系要等你同意。等的时候，游戏照常运行。</p>
          <div className="setting-row">
            <div>
              <strong>跳到 6 个游戏小时后</strong>
              <p>每点一次，游戏就往后走 6 小时。</p>
            </div>
            <button
              onClick={() =>
                mutate((x) => {
                  catchUp(x);
                  advance(x, 6 * HOUR);
                })
              }
            >
              <Play size={14} /> 快进 6 小时
            </button>
          </div>
        </section>
        <section className="card">
          <h2>存档与声音</h2>
          <p className="muted">
            每 15
            秒保存一次，重要操作会立刻保存。没开云同步时，网页进度只存在这个浏览器里。要备份或换设备，可以导出存档。桌面版还会留一份上一版的存档。
          </p>
          <div className="button-row">
            <button onClick={() => void persist()}>
              <Check size={15} />
              现在保存
            </button>
            <button
              onClick={() =>
                void exportSave(w)
                  .then((done) => {
                    if (done) notify('存档已导出。文件包含你授权保存的私人记录，请妥善保管。');
                  })
                  .catch(() => notify('导出失败，请检查保存位置。'))
              }
            >
              <Download size={15} />
              导出存档
            </button>
            {window.desktop && (
              <button onClick={importGame}>
                <Upload size={15} />
                导入存档
              </button>
            )}
          </div>
          {!window.desktop && (
            <label>
              导入浏览器 JSON 存档
              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    if (file.size > 16 * 1024 * 1024) throw new Error();
                    const incoming = validateWorld(JSON.parse(await file.text()));
                    if (window.confirm('导入将替换当前世界，建议先导出备份。继续？'))
                      await replaceWorld(incoming);
                  } catch {
                    notify('文件无效，当前世界没有被替换。');
                  }
                }}
              />
            </label>
          )}
          <p className="storage-path">{paths}</p>
          <div className="setting-row">
            <div>
              <strong>轻柔的环境和弦</strong>
              <p>程序化音效，不使用外部音频素材。</p>
            </div>
            <button
              onClick={() => {
                const next = !w.settings.sound;
                void setAmbience(next, w.settings.volume);
                mutate((x) => {
                  x.settings.sound = next;
                });
              }}
            >
              {w.settings.sound ? '关闭' : '开启'}
            </button>
          </div>
          <label>
            音量
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={w.settings.volume}
              onChange={(e) => {
                const volume = Number(e.target.value);
                mutate((x) => {
                  x.settings.volume = volume;
                });
                void setAmbience(w.settings.sound, volume);
              }}
            />
          </label>
          <div className="setting-row">
            <div>
              <strong>开始另一个故事</strong>
              <p>会替换当前世界，请先导出留念。</p>
            </div>
            <button className="danger-button" onClick={newGame}>
              重新开始
            </button>
          </div>
        </section>
        <section className="card full">
          <h2>关于这个版本</h2>
          <p>Another Today 0.2 · 持续变化的像素生活模拟。</p>
          <div className="tags">
            <Tag>{events.length} 个结构化日常事件</Tag>
            <Tag>{careerTracks.length} 条职业与学业路线</Tag>
            <Tag>{careerTracks.reduce((n, t) => n + t.duties.length, 0)} 项职业与课程任务</Tag>
            <Tag>{chains.length} 条分支故事链</Tag>
            <Tag>{w.npcs.length} 位独立居民</Tag>
            <Tag>14 个微缩场景</Tag>
          </div>
          <p className="muted">
            当前使用离线规则对话，不提供在线语言模型连接。公寓内包含卧室、客厅与厨房；外貌支持发色、衣服和肤色。支持
            6 岁起的年龄阶段、最多 6
            人家庭、行动队列与共享回忆；婴幼儿照护和房屋建造尚未实现。完整功能与限制详见项目
            README。
          </p>
        </section>
      </div>
    </>
  );
}
