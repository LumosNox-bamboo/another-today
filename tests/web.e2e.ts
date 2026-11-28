import { dialogue } from '../src/content/dialogue';
import { createServer } from 'node:https';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorld, defaultCharacter } from '../src/content/people';
import { advance } from '../src/engine/SimulationEngine';
import { startShared, returnShared, confirmShared } from '../src/engine/SharedActivityEngine';
import { scheduleInteraction } from '../src/engine/InteractionScheduler';
import { scheduleNote } from '../src/engine/NoteEngine';
import { validateWorld } from '../src/engine/validation';
import { DAY, MINUTE, sceneNames, type Scene, type World } from '../src/engine/model';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('friends can create, play, export and resume their own browser world', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: '角色资料', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await expect(page.getByText('又是一个小小的今天')).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: '桌面小窗', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  await expect.poll(async () => (await saved())?.character.name).toBe('小满');
  await page.getByRole('button', { name: '和小满聊聊天' }).click();
  await expect(page.getByRole('textbox', { name: '聊天内容' })).toBeVisible();
  await page.getByRole('button', { name: '你的工作或学业怎么样？', exact: true }).click();
  await expect(page.locator('.message').last()).toContainText('还没有记下实际完成');
  const next = page.getByRole('group', { name: '可以这样接' });
  await expect(next.getByRole('button', { name: '你接下来想练什么？' })).toBeVisible();
  await page.getByText('其他话题', { exact: true }).click();
  await page
    .locator('.chat-topics')
    .getByRole('button', { name: '你在忙什么？', exact: true })
    .click();
  const scene = (await saved()).activity.scene as Scene;
  await expect(page.locator('.message').last()).toContainText(sceneNames[scene]);
  await expect(next.getByRole('button', { name: '你接下来想练什么？' })).toBeHidden();
  await page.getByRole('textbox', { name: '聊天内容' }).fill('晚安');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect
    .poll(async () =>
      (dialogue.goodnight as readonly string[]).includes(
        (await page.locator('.message').last().textContent()) || '',
      ),
    )
    .toBe(true);
  await page.screenshot({ path: test.info().outputPath('everyday-dialogue.png'), fullPage: true });
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  const before = await saved();
  await page.locator('nav').getByRole('button', { name: '设置', exact: true }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '快进 6 小时' }).click();
  await expect.poll(async () => (await saved()).diaries.length).toBeGreaterThan(0);
  const advanced = await saved();
  expect(
    advanced.ledger.some((l: { reason: string }) => l.reason.startsWith('日常消费 · 吃饭')),
  ).toBe(true);
  expect(advanced.time).toBe(before.time + 24 * 60 * 60 * 1000);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出存档', exact: true }).click();
  const exported = await download;
  expect(JSON.parse(await readFile((await exported.path())!, 'utf8')).time).toBe(advanced.time);
  await page.reload();
  await expect(page.getByText('又是一个小小的今天')).toBeVisible();
  expect((await saved()).diaries).toEqual(advanced.diaries);
  expect((await saved()).time).toBe(advanced.time);
  const size = await page.evaluate(() => ({
    width: innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(size.content).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(size.width).toBe(page.viewportSize()!.width);
  await page.screenshot({ path: test.info().outputPath('web-game.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('living expansion migrates an old save and exposes real gifts, habits, town and artwork', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  // An actual old-format world has no extension block. Reload must preserve identity.
  await page.evaluate(() => {
    const w = JSON.parse(localStorage.getItem('another-today')!);
    delete w.living;
    localStorage.setItem('another-today', JSON.stringify(w));
  });
  // Avoid beforeunload writing the still-open in-memory world over the migration fixture.
  const old = await page.evaluate(() => localStorage.getItem('another-today')!);
  await page.goto('about:blank');
  await page.addInitScript((raw) => {
    if (location.protocol.startsWith('http') && !sessionStorage.getItem('migration-once')) {
      localStorage.setItem('another-today', raw);
      sessionStorage.setItem('migration-once', '1');
    }
  }, old);
  await page.goto('./');
  await expect(page.getByText('又是一个小小的今天')).toBeVisible();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  await expect.poll(async () => (await saved()).living?.revision).toBe(1);
  await page.locator('nav').getByRole('button', { name: '世界', exact: true }).click();
  await page.getByRole('tab', { name: '礼物与作品' }).click();
  await page.getByLabel('挑选礼物').selectOption('gift-6-0');
  await page.getByRole('button', { name: '送给 TA', exact: true }).click();
  await expect.poll(async () => (await saved()).living.gifts.length).toBe(1);
  await expect(page.getByRole('button', { name: '送给 TA', exact: true })).toBeDisabled();
  await page.locator('nav').getByRole('button', { name: '设置', exact: true }).click();
  await page.getByLabel('免打扰模式').check();
  await page.getByLabel('季节日历').selectOption('real');
  for (let i = 0; i < 28; i++) await page.getByRole('button', { name: '快进 6 小时' }).click();
  await expect.poll(async () => (await saved()).living.npcLives.length).toBe(18);
  await expect.poll(async () => (await saved()).living.news.length).toBeGreaterThan(0);
  await expect
    .poll(async () => (await saved()).living.habits.filter((h: any) => h.formed).length)
    .toBeGreaterThan(0);
  await expect
    .poll(async () => (await saved()).living.creations.filter((c: any) => c.completed).length)
    .toBeGreaterThan(0);
  await page.locator('nav').getByRole('button', { name: '世界', exact: true }).click();
  await page.getByRole('tab', { name: '街区近况' }).click();
  await expect(page.getByRole('heading', { name: '小镇公告' })).toBeVisible();
  await page.getByRole('tab', { name: '礼物与作品' }).click();
  await page.getByRole('button', { name: '查看作品' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('img', { name: /作品/ })).toBeVisible();
  await page.getByRole('button', { name: '把作品送给朋友' }).click();
  await expect(page.getByRole('button', { name: '已经送给朋友' })).toBeDisabled();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('tab', { name: '长线故事' }).click();
  await page.getByLabel('回溯事件').selectOption({ index: 1 });
  await page.getByRole('tab', { name: '习惯与愿望' }).click();
  await expect(page.getByRole('heading', { name: '渐渐形成的习惯' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('living-world.png'), fullPage: true });
  const before = await saved();
  await page.reload();
  await expect(page.getByText(/又是一个小小的今天|夜色正温柔/)).toBeVisible();
  const after = await saved();
  expect(after.living.gifts).toEqual(before.living.gifts);
  expect(after.living.npcBonds).toEqual(before.living.npcBonds);
  expect(after.living.creations).toEqual(before.living.creations);
  expect(errors).toEqual([]);
});

test('outskirts visits, suggestions, keepsakes and six distinct scenes work without replacing an old world', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  const name = (await saved()).character.name;
  await page.locator('nav').getByRole('button', { name: '世界', exact: true }).click();
  await page.getByRole('tab', { name: '散步与见闻' }).click();
  await expect(page.getByRole('heading', { name: '去哪儿走走？', exact: true })).toBeVisible();
  await expect(page.locator('.destination-card')).toHaveCount(6);
  const originalActivity = (await saved()).activity;
  const river = page
    .locator('.destination-card')
    .filter({ has: page.getByRole('heading', { name: '芦苇河岸', exact: true }) });
  await river.getByRole('button', { name: '建议有空去看看' }).click();
  await expect
    .poll(async () => (await saved()).living.exploration.suggestion?.scene)
    .toBe('riverside');
  expect((await saved()).activity).toEqual(originalActivity);
  for (const [id, name] of [
    ['riverside', '芦苇河岸'],
    ['greenhouse', '玻璃温室'],
    ['workshop', '旧物工坊'],
    ['market', '周末集市'],
    ['theater', '纸灯小剧场'],
    ['observatory', '山坡观测站'],
  ]) {
    await page.getByRole('button', { name: `看看${name}`, exact: true }).click();
    const modal = page.getByRole('dialog');
    await expect(modal.locator('canvas')).toBeVisible();
    const canvasBounds = await modal.locator('canvas').boundingBox();
    expect(canvasBounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width - 32);
    expect((await saved()).living.exploration.visits).toEqual({});
    await modal.screenshot({ path: test.info().outputPath(`scene-${id}.png`) });
    await page.getByRole('button', { name: '关闭', exact: true }).click();
  }
  await page.locator('nav').getByRole('button', { name: '设置', exact: true }).click();
  for (let i = 0; i < 56; i++) await page.getByRole('button', { name: '快进 6 小时' }).click();
  await expect
    .poll(async () => (await saved()).living.exploration.discoveries.length)
    .toBeGreaterThan(0);
  await page.locator('nav').getByRole('button', { name: '世界', exact: true }).click();
  await page.getByRole('tab', { name: '散步与见闻' }).click();
  await page.getByRole('button', { name: '展示在公寓里', exact: true }).first().click();
  const after = await saved();
  expect(after.character.name).toBe(name);
  expect(after.living.exploration.display).toBeTruthy();
  expect(Object.keys(after.living.exploration.visits).length).toBeGreaterThanOrEqual(4);
  await page.screenshot({ path: test.info().outputPath('outskirts-journal.png'), fullPage: true });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.reload();
  expect((await saved()).living.exploration).toEqual(after.living.exploration);
  await page.locator('nav').getByRole('button', { name: '世界', exact: true }).click();
  await page.getByRole('tab', { name: '散步与见闻' }).click();
  await expect(page.getByRole('button', { name: '收起公寓里的展示', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('scene controls explore actual places and give gifts without moving the character', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByLabel('名字', { exact: true }).fill('小满和一个很长的名字');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  const original = await saved();
  await page.getByRole('button', { name: '看看屋里的东西' }).click();
  await page.getByRole('button', { name: '查看书架' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '小镇地图', exact: true }).click();
  const map = page.getByRole('dialog');
  await expect(map.locator('.map-place')).toHaveCount(14);
  const mapWidth = await map.locator('.town-map').boundingBox();
  expect(mapWidth!.width).toBeLessThan(page.viewportSize()!.width);
  await page.getByRole('button', { name: '看看芦苇河岸', exact: true }).click();
  await expect(page.locator('.stage-surface')).toHaveAttribute('data-scene', 'riverside');
  await expect(page.getByText('正在浏览 · TA 不在这里')).toBeVisible();
  expect((await saved()).activity).toEqual(original.activity);
  expect((await saved()).living.exploration.visits).toEqual(original.living.exploration.visits);
  await page.getByRole('button', { name: '建议有空去看看', exact: true }).click();
  await expect
    .poll(async () => (await saved()).living.exploration.suggestion?.scene)
    .toBe('riverside');
  await page.getByRole('button', { name: '跟随 TA', exact: true }).click();
  await expect(page.locator('.stage-surface')).toHaveAttribute(
    'data-scene',
    original.activity.scene,
  );
  await page.getByRole('button', { name: '送份礼物', exact: true }).click();
  await page.getByRole('button', { name: '选择礼物 便携画具', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '选择礼物 便携画具', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '送给 TA', exact: true }).click();
  await expect.poll(async () => (await saved()).living.gifts.length).toBe(1);
  await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: /^小镇来信/ }).click();
  await expect(page.getByRole('dialog')).toContainText(original.events[0].title);
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.reload();
  expect((await saved()).living.gifts).toHaveLength(1);
  expect((await saved()).character.name).toBe(original.character.name);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  if (test.info().project.name === 'desktop') {
    await page.setViewportSize({ width: 1280, height: 720 });
    const dock = await page.locator('.sidebar').boundingBox();
    const tools = await page.locator('.stage-tools').boundingBox();
    const context = await page.locator('.stage-context').boundingBox();
    expect(tools!.y + tools!.height).toBeLessThanOrEqual(dock!.y);
    expect(context!.y + context!.height).toBeLessThanOrEqual(dock!.y);
  } else {
    await page.setViewportSize({ width: 320, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  }
  await page.screenshot({ path: test.info().outputPath('scene-game.png'), fullPage: true });
});

test('household controls persist members, commands and the selected resident', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  const dialog = page.getByRole('dialog', { name: '我们的家' });
  await dialog.getByLabel('成员名字').fill('小禾');
  await dialog.getByLabel('成员年龄').fill('6');
  await dialog.getByLabel('与当前人物的关系').selectOption('亲子');
  await dialog.getByRole('button', { name: '加入这个家' }).click();
  await expect(dialog.getByRole('button', { name: '切换到小禾' })).toBeVisible();
  await dialog.getByRole('button', { name: '一起吃饭', exact: true }).click();
  await dialog.getByRole('button', { name: '切换到小禾' }).click();
  await expect(dialog.getByRole('heading', { name: '小禾的安排' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '去工作', exact: true })).toHaveCount(0);
  await expect(dialog.getByLabel('行动队列')).toContainText('做饭与吃饭');
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByRole('button', { name: '和小禾聊聊天' })).toBeVisible();
  await page.locator('nav').getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '快进 6 小时' }).click();
  await page.reload();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  await expect(dialog.getByRole('button', { name: '切换到小禾' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem('another-today')!) as World,
  );
  expect(saved.household.members.length).toBe(2);
  const encounter = saved.events.find(
    (event) => event.definition === 'family-moment' || event.definition === 'family-friction',
  );
  expect(encounter).toBeDefined();
  expect(saved.household.bonds[0]).toMatchObject(
    encounter?.definition === 'family-friction'
      ? { warmth: 55, conflict: 1 }
      : { warmth: 57, conflict: 0 },
  );
  expect(
    saved.memories.some(
      (memory) => memory.source === encounter?.id && memory.content.includes('小满和小禾'),
    ),
  ).toBe(true);
  await dialog.getByRole('button', { name: '切换到小满' }).click();
  await expect(dialog.getByRole('heading', { name: '小满的安排' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.screenshot({ path: test.info().outputPath('household.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('large family saves migrate atomically to IndexedDB and recover their backup', async ({
  page,
}) => {
  const { createWorld } = await import('../src/content/people');
  const { addResident } = await import('../src/engine/HouseholdEngine');
  const { advance } = await import('../src/engine/SimulationEngine');
  const { DAY } = await import('../src/engine/model');
  const w = createWorld();
  for (const age of [8, 16, 35, 67, 80]) addResident(w, `成员${age}`, age, '室友');
  advance(w, 30 * DAY);
  w.settings.speed = 0;
  expect(JSON.stringify(w).length).toBeGreaterThan(1_000_000);
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.locator('nav').getByRole('button', { name: '设置', exact: true }).click();
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByLabel('导入浏览器 JSON 存档').setInputFiles({
    name: 'family.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(w)),
  });
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('another-today-storage')))
    .toBe('indexeddb');
  await page.reload();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  await expect(page.getByRole('button', { name: '切换到成员80' })).toBeVisible();
  await page.getByRole('button', { name: '切换到成员16' }).click();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.locator('nav').getByRole('button', { name: '设置', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出存档', exact: true }).click();
  const file = await download;
  const exported = JSON.parse(await readFile((await file.path())!, 'utf8'));
  expect(exported.character.name).toBe('成员16');
  expect(exported.household.members.length).toBe(6);
  // Leave first so beforeunload cannot repair the deliberately corrupted fixture.
  await page.goto('about:blank');
  await page.addInitScript(() => {
    if (!location.protocol.startsWith('http') || sessionStorage.getItem('corrupt-once')) return;
    sessionStorage.setItem('corrupt-once', 'yes');
    const r = indexedDB.open('another-today-worlds', 1);
    r.onsuccess = () => {
      const tx = r.result.transaction('saves', 'readwrite');
      tx.objectStore('saves').put('{broken', 'world');
      tx.oncomplete = () => r.result.close();
    };
  });
  await page.goto('./');
  await expect(page.getByText('已从备份恢复游戏。最近一次保存之后的进度可能丢失。')).toBeVisible();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  await expect(page.getByRole('button', { name: '切换到成员80' })).toBeVisible();
});

test('roommate wallets, marriage and edited personality persist', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  const dialog = page.getByRole('dialog', { name: '我们的家' });
  await dialog.getByLabel('成员名字').fill('青禾');
  await dialog.getByLabel('成员年龄').fill('26');
  await dialog.getByLabel('成员初始存款').fill('500');
  await dialog.getByRole('button', { name: '加入这个家' }).click();
  await dialog.getByRole('button', { name: '切换到青禾' }).click();
  await expect(dialog.locator('.household-current').getByText(/个人存款 ¥500.00/)).toBeVisible();
  await dialog.getByText('调整青禾的性格', { exact: true }).click();
  await dialog.getByRole('slider', { name: '外向程度' }).press('End');
  await expect(dialog.getByRole('slider', { name: '外向程度' })).toHaveValue('100');
  await dialog.getByRole('button', { name: '保存性格' }).click();
  await dialog.getByLabel('与小满的关系').selectOption('夫妻');
  await expect(
    dialog.locator('.household-current').getByText(/核心家庭存款 ¥3500.00/),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  await expect(
    dialog.locator('.household-current').getByText(/核心家庭存款 ¥3500.00/),
  ).toBeVisible();
  await dialog.getByText('调整青禾的性格', { exact: true }).click();
  await expect(dialog.getByRole('slider', { name: '外向程度' })).toHaveValue('100');
  await dialog.getByLabel('与小满的关系').selectOption('室友');
  await expect(dialog.locator('.household-current').getByText(/个人存款 ¥1750.00/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});

test('real-time pomodoro earns wearable clothes and visible furniture only after confirmation', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-10-19T12:00:00Z') });
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  const initialGameTime = (await saved()).time;
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: '任务与计划', exact: true }).click();
    await page.getByRole('button', { name: '番茄钟（可选）', exact: true }).click();
    const modal = page.getByRole('dialog', { name: '一起专注，各自生活' });
    await modal.getByLabel('准备做什么').selectOption(i === 0 ? '收拾房间' : '自定义事项');
    if (i === 1) await modal.getByLabel('事项名称').fill('练习手写字');
    await modal.getByRole('button', { name: '开始一起专注' }).click();
    await expect(modal.locator('.focus-clock')).toContainText('25:00');
    await page.clock.fastForward(61_000);
    await expect(modal.locator('.focus-clock')).toContainText('23:59');
    expect((await saved()).time).toBe(initialGameTime);
    await modal.getByRole('button', { name: '我回来了', exact: true }).click();
    await modal.getByLabel('实际活动分钟').fill('1');
    await modal.getByRole('checkbox', { name: '我确认完成了这次现实任务' }).check();
    await modal.getByRole('button', { name: '确认保存', exact: true }).click();
  }
  await page.getByRole('button', { name: '我的奖励', exact: true }).click();
  await page.getByRole('button', { name: '使用鼠尾草绿衬衫', exact: true }).click();
  await page.getByRole('button', { name: '使用向日葵地毯', exact: true }).click();
  await expect(page.getByRole('button', { name: '已使用向日葵地毯', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.reload();
  await expect(page.locator('.game-calendar').getByLabel('现实时间')).toBeVisible();
  const w = await saved();
  expect(w.focusRewards).toEqual({ completed: 2, placed: ['sunny-rug'] });
  expect(w.character.outfit).toBe('#7f9d85');
  expect(w.playerActivities.map((a: { label: string }) => a.label)).toEqual([
    '收拾房间',
    '练习手写字',
  ]);
  await page.screenshot({
    path: test.info().outputPath('focus-rewards-scene.png'),
    fullPage: true,
  });
});

test('untimed plans persist and award only once through a separate rewards entrance', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.getByRole('button', { name: '任务与计划', exact: true }).click();
  await page.getByLabel('我的计划', { exact: true }).fill('周末整理衣柜');
  await page.getByRole('button', { name: '添加计划' }).click();
  await page.reload();
  await page.getByRole('button', { name: '任务与计划', exact: true }).click();
  await page.screenshot({ path: test.info().outputPath('task-plan.png'), fullPage: true });
  await page.getByRole('button', { name: '完成：周末整理衣柜', exact: true }).click();
  await page.getByRole('button', { name: '还没完成', exact: true }).click();
  let w = await page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  expect(w.focusRewards).toBeUndefined();
  await page.getByRole('button', { name: '完成：周末整理衣柜', exact: true }).click();
  await page.getByRole('button', { name: '确认完成并领奖', exact: true }).click();
  await expect(page.getByRole('button', { name: '完成：周末整理衣柜', exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: '打开我的奖励', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '我的奖励', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '礼物与道具' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '我的奖励', exact: true }).click();
  w = await page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  expect(w.tasks[0].reward).toBeTruthy();
  expect(w.focusRewards.completed).toBe(1);
  expect(w.playerActivities).toHaveLength(0);
  expect(
    w.taskRewards.owned.length +
      w.taskRewards.bag.reduce((n: number, r: { count: number }) => n + r.count, 0),
  ).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.screenshot({ path: test.info().outputPath('task-rewards.png'), fullPage: true });
});

test('new roommate has direct personal panels, private memories and visibly separate savings', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  await page.getByLabel('成员名字').fill('青禾');
  await page.getByLabel('成员年龄').fill('25');
  await page.getByLabel('成员初始存款').fill('500');
  await page.getByRole('button', { name: '加入这个家' }).click();
  await expect(page.getByRole('button', { name: '切换到小满', exact: true })).toContainText(
    '个人存款 ¥3000.00',
  );
  await expect(page.getByRole('button', { name: '切换到青禾', exact: true })).toContainText(
    '个人存款 ¥500.00',
  );
  await page.getByRole('button', { name: '切换到青禾', exact: true }).click();
  await page.getByRole('button', { name: '查看青禾的个人面板', exact: true }).click();
  await expect(page.getByRole('heading', { name: '青禾的人物小笺' })).toBeVisible();
  await expect(page.getByRole('button', { name: '主控：青禾', exact: true })).toHaveAttribute(
    'title',
    '青禾 · 个人存款 ¥500.00',
  );
  await page.getByRole('button', { name: '记忆', exact: true }).click();
  await expect(page.getByRole('heading', { name: '青禾的记忆小抽屉' })).toBeVisible();
  await expect(page.getByText(/青禾搬进.*开始和小满一起生活/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('roommate-memory.png'), fullPage: true });
  await page.getByRole('button', { name: '主控：小满', exact: true }).click();
  await expect(page.getByRole('button', { name: '主控：小满', exact: true })).toHaveAttribute(
    'title',
    '小满 · 个人存款 ¥3000.00',
  );
  await expect(page.getByText(/青禾搬进.*开始和小满一起生活/)).toHaveCount(0);
  await page.getByRole('button', { name: '主控：青禾', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: '记忆', exact: true }).click();
  await expect(page.getByRole('heading', { name: '青禾的记忆小抽屉' })).toBeVisible();
  await expect(page.getByRole('button', { name: '主控：青禾', exact: true })).toHaveAttribute(
    'title',
    '青禾 · 个人存款 ¥500.00',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});

test('global control switches across pages and dialogs; task points redeem real rewards', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  await page.getByLabel('成员名字').fill('青禾');
  await page.getByLabel('成员年龄').fill('25');
  await page.getByRole('button', { name: '加入这个家' }).click();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  for (const name of ['今天', '人物', '关系', '双人日记', '记忆', '人生档案', '世界', '设置']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: '主控：青禾', exact: true }).click();
    await expect(page.getByRole('button', { name: '主控：青禾', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: '主控：小满', exact: true }).click();
  }
  await page.getByRole('button', { name: '今天', exact: true }).click();
  await page.getByRole('button', { name: '任务与计划', exact: true }).click();
  await page.getByLabel('切换主控人物', { exact: true }).selectOption({ label: '青禾' });
  await page.getByLabel('我的计划', { exact: true }).fill('读一页书');
  await page.getByRole('button', { name: '添加计划' }).click();
  await page.getByRole('button', { name: '完成：读一页书', exact: true }).click();
  await page.getByRole('button', { name: '确认完成并领奖' }).click();
  await page.getByRole('button', { name: '打开我的奖励' }).click();
  await expect(page.getByRole('heading', { name: '积分兑换 · 10 分' })).toBeVisible();
  await page.getByRole('button', { name: '兑换野餐点心', exact: true }).click();
  await expect(page.getByRole('heading', { name: '积分兑换 · 0 分' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: '主控：青禾', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const w = await page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  expect(w.exchange.balance).toBe(0);
  expect(
    w.taskRewards.bag.find((i: { id: string }) => i.id === 'picnic-snack').count,
  ).toBeGreaterThanOrEqual(1);
  await page.getByRole('button', { name: /^小纸条/ }).click();
  await expect(page.getByRole('dialog', { name: '小纸条' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.screenshot({
    path: test.info().outputPath('global-control-notes.png'),
    fullPage: true,
  });
});

test('the kitchen story calls only when asked and lets players sit quietly or leave', async ({
  page,
}) => {
  const world = createWorld();
  world.settings.speed = 0;
  await page.addInitScript(
    (save) => localStorage.setItem('another-today', save),
    JSON.stringify(world),
  );
  await page.goto('./');

  const notesButton = page.getByRole('button', { name: /^小纸条/ });
  const mailbox = page.getByRole('dialog', { name: '小纸条', exact: true });
  const story = page.getByRole('dialog', { name: '晚晚和小满的一天' });
  const openStory = () =>
    mailbox.getByRole('button', { name: '晚晚和小满的一天', exact: true }).click();
  const choose = (name: string) => story.getByRole('button', { name, exact: true }).click();
  const readSave = () =>
    page.evaluate(() => {
      const { household, diaries } = JSON.parse(localStorage.getItem('another-today')!) as World;
      return { people: household.members.map((person) => person.id), diaries };
    });
  const lunchCall = story.getByText('面好了，要不要来一碗？', { exact: true });
  const eveningCall = story.getByText('晚晚，能听见了！要不要过来？', { exact: true });

  await expect(notesButton).toBeVisible();
  const originalSave = await readSave();
  await expect(story).toBeHidden();
  await notesButton.click();
  await openStory();
  await choose('拿起来看看');
  await choose('把纸条放回去');
  await expect(story.getByRole('heading', { name: '从图书馆回来' })).toBeVisible();
  await expect(lunchCall).toBeHidden();
  await choose('去厨房看看');
  await choose('坐一会儿');
  await expect(story.getByText(/小满给晚晚腾了个地方/)).toBeVisible();
  await choose('再坐会儿');
  await expect(story.getByText('小满又翻了一页。水开了，她起来关火。')).toBeVisible();
  await choose('喝完茶就回去');
  await expect(story.getByRole('heading', { name: '收音机响了' })).toBeVisible();
  await expect(eveningCall).toBeHidden();
  await choose('接着看书');
  await expect(story.getByText('中午在厨房坐了会儿，外面一直在下雨。')).toBeVisible();
  await expect(story.getByText(/和小满听完了一首歌/)).toBeHidden();

  await choose('从头再看');
  await choose('拿起来看看');
  await choose('面好了叫我');
  await expect(lunchCall).toBeVisible();
  await choose('一起吃');
  await choose('收音机修得怎么样了？');
  await choose('回到小纸条');
  await openStory();
  await choose('回去看书');
  await expect(eveningCall).toBeHidden();
  await choose('回到上一幕');
  await choose('晚上能听了就叫我');
  await expect(eveningCall).toBeVisible();
  await choose('搬把椅子过去');
  await choose('去写日记');
  await expect(story.getByText('中午吃了小满煮的番茄面。加一点醋刚好。')).toBeVisible();
  await expect(story.getByText(/和小满听完了一首歌/)).toBeVisible();
  expect(await readSave()).toEqual(originalSave);
});

test('focus keeps a live scene and invites independent residents without ending the real timer', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  await page.getByLabel('成员名字').fill('青禾');
  await page.getByLabel('成员年龄').fill('25');
  await page.getByRole('button', { name: '加入这个家' }).click();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '任务与计划', exact: true }).click();
  await page.getByRole('button', { name: '番茄钟（可选）' }).click();
  await page.getByRole('button', { name: '开始一起专注' }).click();
  await expect(page.getByRole('region', { name: '专注陪伴现场' }).locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: '邀请小满一起', exact: true }).click();
  await page.getByLabel('切换主控人物').selectOption({ label: '青禾' });
  await page.getByLabel('共同活动').selectOption('read');
  await page.getByRole('button', { name: '邀请青禾一起', exact: true }).click();
  await expect(page.getByRole('button', { name: '已邀请青禾' })).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath('focus-invitation.png'), fullPage: true });
  await page.getByRole('button', { name: '收起窗口，边看边专注' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '任务与计划', exact: true })).toContainText('专注');
  await page.reload();
  const w = await page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  expect(w.playerActivities[0].returned).toBeUndefined();
  expect(w.playerActivities[0].invitations).toHaveLength(2);
  expect(w.household.members.every((m: { queue: unknown[] }) => m.queue.length === 1)).toBe(true);
});

test('portrait rail edits each resident independently and offers usable expanded rewards', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  await page.getByLabel('成员名字').fill('青禾');
  await page.getByRole('button', { name: '加入这个家' }).click();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '主控：青禾', exact: true }).click();
  await page.getByRole('button', { name: '编辑青禾的形象与性格' }).click();
  await page.getByLabel('发色', { exact: true }).fill('#123456');
  await page.getByRole('button', { name: '保存形象' }).click();
  await page.getByText('调整青禾的性格', { exact: true }).click();
  await page.getByRole('slider', { name: '外向程度' }).press('End');
  await page.getByRole('button', { name: '保存性格' }).click();
  await page.getByRole('button', { name: '主控：小满', exact: true }).click();
  await expect(page.getByLabel('发色', { exact: true })).not.toHaveValue('#123456');
  await page.getByRole('button', { name: '主控：青禾', exact: true }).click();
  await expect(page.getByLabel('发色', { exact: true })).toHaveValue('#123456');
  await page.reload();
  await page.getByRole('button', { name: '编辑青禾的形象与性格' }).click();
  await expect(page.getByLabel('发色', { exact: true })).toHaveValue('#123456');
  await page.getByText('调整青禾的性格', { exact: true }).click();
  await expect(page.getByRole('slider', { name: '外向程度' })).toHaveValue('100');
  await page.screenshot({ path: test.info().outputPath('portrait-editor.png'), fullPage: true });
  await page.getByRole('button', { name: '今天', exact: true }).click();
  await page.screenshot({ path: test.info().outputPath('portrait-world.png'), fullPage: true });
  await page.getByRole('button', { name: '我的奖励', exact: true }).click();
  await page.getByLabel('兑换分类').selectOption('gift');
  await expect(page.getByRole('button', { name: '兑换薄荷盆栽', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '兑换花草茶', exact: true })).toHaveCount(0);
  await page.getByLabel('兑换分类').selectOption('item');
  await expect(page.getByRole('button', { name: '兑换花草茶', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});

test('student major and professional practice persist with separate household career panels', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByLabel('最初的职业').selectOption('学生');
  await page.getByLabel('所学专业').selectOption('建筑学');
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '继续认识 TA' }).click();
  await page.getByRole('button', { name: '开始另一个今天' }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  for (let i = 0; i < 12; i++) await page.getByRole('button', { name: '快进 6 小时' }).click();
  await page.getByRole('button', { name: '人物', exact: true }).click();
  const panel = page.getByRole('region', { name: '职业与学业路线' });
  await expect(panel.getByRole('heading', { name: '建筑学学生 · 小满' })).toBeVisible();
  await panel.getByText('这条路线的日常内容', { exact: true }).click();
  await expect(panel.getByText('分析场地条件', { exact: true })).toBeVisible();
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  expect(
    before.career.tracks.find((t: { id: string }) => t.id === 'student-architecture').minutes,
  ).toBeGreaterThan(60);
  await panel.getByLabel('发展方向').selectOption('1');
  await panel.screenshot({ path: test.info().outputPath('career-panel.png') });
  await page.getByRole('button', { name: '今天', exact: true }).click();
  await page.getByRole('button', { name: '家庭与行动' }).click();
  await page.getByLabel('成员名字').fill('青禾');
  await page.getByLabel('成员年龄').fill('26');
  await page.getByRole('button', { name: '加入这个家' }).click();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '主控：青禾', exact: true }).click();
  await page.getByRole('button', { name: '人物', exact: true }).click();
  await panel.getByText('调整职业或专业', { exact: true }).click();
  await panel.getByLabel('人物职业').selectOption('程序员');
  await panel.getByRole('button', { name: '保存职业与专业' }).click();
  await expect(panel.getByRole('heading', { name: '程序员 · 青禾' })).toBeVisible();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: '快进 6 小时' }).click();
  await page.reload();
  await page.getByRole('button', { name: '人物', exact: true }).click();
  await expect(panel.getByRole('heading', { name: '程序员 · 青禾' })).toBeVisible();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
  expect(
    after.career.tracks.find((t: { id: string }) => t.id === 'software').minutes,
  ).toBeGreaterThan(0);
  await page.getByRole('button', { name: '主控：小满', exact: true }).click();
  await expect(panel.getByRole('heading', { name: '建筑学学生 · 小满' })).toBeVisible();
  await expect(panel.getByLabel('发展方向')).toHaveValue('1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});

test.describe('optional AI browser integration', () => {
  // Exercise real CORS requests in Chromium and WebKit.
  // Use a local TLS fixture, never a paid provider or a public third-party endpoint.
  test.use({ ignoreHTTPSErrors: true });
  let server: ReturnType<typeof createServer>;
  let certDir = '';
  let aiOrigin = '';
  type Payload = { model: string; messages: { role: string; content: string }[] };
  let respond: (body: Payload) => Promise<{ status: number; body: unknown }>;
  test.beforeEach(() => {
    respond = async () => ({ status: 503, body: {} });
  });
  test.beforeAll(async () => {
    certDir = mkdtempSync(join(tmpdir(), 'another-today-ai-test-'));
    const key = join(certDir, 'key.pem'),
      cert = join(certDir, 'cert.pem');
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        key,
        '-out',
        cert,
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
      ],
      { stdio: 'ignore' },
    );
    server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
      const headers = {
        'access-control-allow-origin': req.headers.origin || '*',
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'authorization, content-type, cache-control, pragma',
        'content-type': 'application/json',
      };
      if (req.method === 'OPTIONS') {
        res.writeHead(204, headers);
        res.end();
        return;
      }
      let raw = '';
      req.on('data', (chunk) => {
        raw += chunk;
      });
      req.on('end', async () => {
        try {
          const result = await respond(JSON.parse(raw));
          res.writeHead(result.status, headers);
          res.end(JSON.stringify(result.body));
        } catch {
          res.writeHead(500, headers);
          res.end('{}');
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test server address');
    aiOrigin = `https://127.0.0.1:${address.port}`;
  });
  test.afterAll(async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (certDir) rmSync(certDir, { recursive: true, force: true });
  });
  test('optional AI settings, live chat, fallback and private-key separation work in browser', async ({
    page,
  }) => {
    const calls: { model: string; messages: { role: string; content: string }[] }[] = [];
    let failure = false;
    respond = async (body) => {
      calls.push(body);
      const aboutRadio = body.messages.at(-1)?.content.includes('收音机');
      const content =
        body.messages.length === 1
          ? '连接成功。'
          : JSON.stringify(
              aboutRadio
                ? {
                    reply: '已经能收到台了。',
                    choices: ['那我也听一会儿。', '你后来换过天线吗？'],
                  }
                : {
                    reply: '这是测试服务的陪伴回复。我在修收音机。<script>不执行</script>',
                    choices: ['收音机还能收到台吗？', '我就在旁边坐会儿。'],
                  },
            );
      return {
        status: failure ? 429 : 200,
        body: failure
          ? { error: 'do-not-display-provider-secret' }
          : { choices: [{ message: { content } }] },
      };
    };
    await page.goto('./');
    await page.getByRole('button', { name: '继续认识 TA' }).click();
    await page.getByRole('button', { name: '继续认识 TA' }).click();
    await page.getByRole('button', { name: '开始另一个今天' }).click();
    await page.getByRole('button', { name: '暂停', exact: true }).click();
    await page.locator('nav').getByRole('button', { name: '设置', exact: true }).click();
    const settings = page.getByRole('region', { name: '可选 AI 陪伴设置' });
    await settings.getByLabel('API 基础地址').fill(`${aiOrigin}/v1`);
    await settings.getByLabel('模型名称').fill('test-companion');
    await settings.getByLabel('API Key', { exact: true }).fill('fake-private-key-for-test');
    expect(calls).toHaveLength(0);
    await expect(settings.getByRole('button', { name: '保存并开启 AI' })).toBeDisabled();
    await settings.getByLabel('我允许将当前聊天', { exact: false }).check();
    await settings.getByRole('button', { name: '测试连接' }).click();
    await expect(settings.getByRole('status')).toContainText('连接成功');
    expect(calls[0].messages).toHaveLength(1);
    expect(JSON.stringify(calls[0])).not.toContain('小满');
    await settings.getByRole('button', { name: '保存并开启 AI' }).click();
    expect(
      await page.evaluate(() => localStorage.getItem('another-today-ai-settings-v1')),
    ).not.toContain('fake-private-key-for-test');
    await page.locator('nav').getByRole('button', { name: '今天', exact: true }).click();
    await page.getByRole('button', { name: '和小满聊聊天' }).click();
    await page.getByRole('textbox', { name: '聊天内容' }).fill('我们聊一会儿吧');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(page.locator('.message').last()).toContainText('测试服务的陪伴回复');
    expect(calls.at(-1)!.model).toBe('test-companion');
    expect(JSON.stringify(calls.at(-1))).toContain('模拟事实');
    await expect(page.locator('.message script')).toHaveCount(0);
    const raw = await page.evaluate(() => localStorage.getItem('another-today')!);
    expect(raw).not.toContain('fake-private-key-for-test');
    expect(raw).not.toContain('测试服务的陪伴回复');
    await page.screenshot({ path: test.info().outputPath('ai-chat.png'), fullPage: true });
    const followups = page.getByRole('group', { name: '可以这样接' });
    const input = page.getByRole('textbox', { name: '聊天内容' });
    const sent = calls.length;
    await followups.getByRole('button', { name: '收音机还能收到台吗？', exact: true }).click();
    await expect(input).toHaveValue('收音机还能收到台吗？');
    expect(calls).toHaveLength(sent);
    await input.fill('收音机已经能收到台了吗？');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(page.locator('.message').last()).toContainText('已经能收到台了。');
    await expect(followups.getByRole('button', { name: '那我也听一会儿。' })).toBeVisible();
    await expect(followups.getByRole('button', { name: '收音机还能收到台吗？' })).toBeHidden();
    expect(calls).toHaveLength(sent + 1);
    failure = true;
    await page.getByRole('textbox', { name: '聊天内容' }).fill('晚安');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(page.locator('.message').last()).toContainText('已使用本地回复');
    await expect(page.locator('.message').last()).toContainText(/晚安|今晚|明天再见/);
    await expect(followups).toBeHidden();
    await expect(page.locator('body')).not.toContainText('do-not-display-provider-secret');
    await page.reload();
    await page.locator('nav').getByRole('button', { name: '设置', exact: true }).click();
    await expect(settings.getByLabel('API Key', { exact: true })).toHaveValue('');
    await expect(settings.getByRole('status')).toContainText('当前使用本地陪伴');
  });

  test('AI companion discards late replies after changing the controlled resident', async ({
    page,
  }) => {
    let release: (() => void) | undefined;
    let started = false;
    respond = async () => {
      started = true;
      await new Promise<void>((r) => {
        release = r;
      });
      return { status: 200, body: { choices: [{ message: { content: '只属于小满的迟到回复' } }] } };
    };
    await page.goto('./');
    await page.getByRole('button', { name: '继续认识 TA' }).click();
    await page.getByRole('button', { name: '继续认识 TA' }).click();
    await page.getByRole('button', { name: '开始另一个今天' }).click();
    await page.getByRole('button', { name: '暂停', exact: true }).click();
    await page.getByRole('button', { name: '家庭与行动' }).click();
    const household = page.getByRole('dialog', { name: '我们的家' });
    await household.getByLabel('成员名字').fill('小禾');
    await household.getByLabel('成员年龄').fill('24');
    await household.getByRole('button', { name: '加入这个家' }).click();
    await household.getByRole('button', { name: '关闭', exact: true }).click();
    await page.locator('nav').getByRole('button', { name: '设置', exact: true }).click();
    const settings = page.getByRole('region', { name: '可选 AI 陪伴设置' });
    await settings.getByLabel('API 基础地址').fill(`${aiOrigin}/v1`);
    await settings.getByLabel('模型名称').fill('test-companion');
    await settings.getByLabel('API Key', { exact: true }).fill('fake-private-key-for-test');
    await settings.getByLabel('我允许将当前聊天', { exact: false }).check();
    await settings.getByRole('button', { name: '保存并开启 AI' }).click();
    await page.locator('nav').getByRole('button', { name: '今天', exact: true }).click();
    await page.getByRole('button', { name: '和小满聊聊天' }).click();
    await page.getByRole('textbox', { name: '聊天内容' }).fill('慢慢说');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect.poll(() => started).toBe(true);
    await expect(page.getByRole('status').filter({ hasText: '正在输入' })).toBeVisible();
    await expect(page.locator('.message.character')).toHaveCount(0);
    await page.getByRole('button', { name: '关闭', exact: true }).click();
    await page.getByRole('button', { name: '主控：小禾', exact: true }).click();
    release!();
    await page.getByRole('button', { name: '和小禾聊聊天' }).click();
    await expect(page.locator('.messages')).not.toContainText('只属于小满的迟到回复');
    await expect(page.getByRole('textbox', { name: '聊天内容' })).toHaveValue('');
  });

  test('AI reflections cover real shares, notes, diary, confirmed activities and creative ideas', async ({
    page,
  }) => {
    const now = Date.now();
    const world = createWorld(structuredClone(defaultCharacter), now, 72);
    startShared(world, '阅读', 25, now - 30 * MINUTE);
    advance(world, DAY);
    returnShared(world, now);
    confirmShared(world, world.playerActivities[0].id, 20, '我读了二十分钟');
    world.settings.speed = 0;
    const noon = new Date();
    noon.setHours(12, 0, 0, 0);
    scheduleInteraction(world, noon.getTime());
    scheduleNote(world, noon.getTime());
    validateWorld(world);
    const calls: { messages: { content: string }[] }[] = [];
    const noteReplies = [
      '作为一个 AI，我可以帮你写纸条。',
      '纸条：等会儿想泡杯茶。',
      '我先去泡壶茶。',
    ];
    respond = async (body) => {
      calls.push(body);
      return {
        status: 200,
        body: {
          choices: [
            {
              message: {
                content: body.messages[0].content.includes('只改写原纸条')
                  ? noteReplies.shift()
                  : '测试服务：根据本次真实记录说说感受。',
              },
            },
          ],
        },
      };
    };
    await page.addInitScript(
      ({ world, aiOrigin }) => {
        localStorage.setItem('another-today', JSON.stringify(world));
        localStorage.setItem(
          'another-today-ai-settings-v1',
          JSON.stringify({
            enabled: true,
            baseUrl: `${aiOrigin}/v1`,
            model: 'test-companion',
            key: 'fake-fixture-key',
            rememberKey: true,
            shareMemories: false,
            automatic: false,
            dailyLimit: 30,
          }),
        );
      },
      { world, aiOrigin },
    );
    await page.goto('./');
    await page.getByRole('button', { name: /^小镇来信/ }).click();
    const share = page.getByRole('region', { name: '小人的主动分享' });
    await share.getByRole('button', { name: '听 TA 多说一点 · AI' }).click();
    await expect(share.locator('.ai-prose')).toContainText('根据本次真实记录');
    await page
      .getByRole('dialog', { name: '小镇来信与最近经历' })
      .getByRole('button', { name: '关闭', exact: true })
      .click();
    await page.getByRole('button', { name: /^小纸条/ }).click();
    const note = page.getByRole('dialog', { name: '小纸条' });
    await expect(note).not.toContainText(world.notes![0].text);
    await note.getByRole('button', { name: '拆开 AI 纸条' }).first().click();
    await expect(note.getByRole('status')).toContainText('先看原来的纸条吧。');
    await expect(note).toContainText(world.notes![0].text);
    await note.getByRole('button', { name: '拆开 AI 纸条' }).first().click();
    await expect(note.locator('.ai-prose')).toContainText('等会儿想泡杯茶。');
    await expect(note.locator('.ai-prose')).not.toContainText('纸条：');
    await expect(note).not.toContainText(world.notes![0].text);
    await note.getByRole('button', { name: '换一种说法 · AI' }).click();
    await expect(note.locator('.ai-prose')).toContainText('我先去泡壶茶。');
    expect(calls.at(-1)!.messages.at(-1)!.content).toContain('等会儿想泡杯茶。');
    expect(JSON.stringify(calls.at(-1))).not.toContain('recentPersonalTransactions');
    await note.getByRole('button', { name: '关闭', exact: true }).click();
    await page.locator('nav').getByRole('button', { name: '双人日记', exact: true }).click();
    await page.getByLabel('小人日记日期').selectOption(world.diaries[0].date);
    await page.getByRole('button', { name: '听 TA 回顾这一天 · AI' }).click();
    await expect(page.locator('.ai-prose')).toContainText('根据本次真实记录');
    await page.locator('nav').getByRole('button', { name: '世界', exact: true }).click();
    await page.getByRole('button', { name: '聊聊这次一起做的事 · AI' }).click();
    await expect(page.locator('.ai-prose')).toContainText('根据本次真实记录');
    expect(calls.at(-1)!.messages.at(-1)!.content).toContain('我读了二十分钟');
    await page.getByRole('tab', { name: '礼物与作品' }).click();
    await page.getByRole('button', { name: '一起找一点创作灵感 · AI' }).click();
    await expect(page.locator('.ai-prose')).toContainText('根据本次真实记录');
    expect(calls).toHaveLength(7);
    expect(calls.every((c) => !JSON.stringify(c).includes('fake-fixture-key'))).toBe(true);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('another-today')!));
    expect(saved.money).toBe(world.money);
    expect(JSON.stringify(saved)).not.toContain('测试服务：');
    await page.screenshot({ path: test.info().outputPath('ai-inspiration.png'), fullPage: true });
  });

  for (const quietMode of ['dnd', 'focus'] as const) {
    test(`automatic AI stays quiet during ${quietMode}`, async ({ page }) => {
      const now = Date.now();
      const world = createWorld(structuredClone(defaultCharacter), now, 72);
      const noon = new Date();
      noon.setHours(12, 0, 0, 0);
      scheduleNote(world, noon.getTime());
      expect(world.notes?.length).toBeGreaterThan(0);
      world.settings.speed = 0;
      if (quietMode === 'dnd') world.living.notifications.dnd = true;
      else startShared(world, '学习', 25, now);
      let calls = 0;
      respond = async () => {
        calls++;
        return {
          status: 200,
          body: { choices: [{ message: { content: '只在手动请求后出现的回复' } }] },
        };
      };
      await page.addInitScript(
        ({ world, aiOrigin }) => {
          localStorage.setItem('another-today', JSON.stringify(world));
          localStorage.setItem(
            'another-today-ai-settings-v1',
            JSON.stringify({
              enabled: true,
              baseUrl: `${aiOrigin}/v1`,
              model: 'test-companion',
              key: 'fake-fixture-key',
              rememberKey: true,
              automatic: true,
              dailyLimit: 30,
            }),
          );
        },
        { world, aiOrigin },
      );
      await page.goto('./');
      await page.getByRole('button', { name: /^小纸条/ }).click();
      const dialog = page.getByRole('dialog', { name: '小纸条' });
      await expect(dialog.getByRole('button', { name: '拆开 AI 纸条' }).first()).toBeVisible();
      await expect(dialog.locator('.ai-prose')).toHaveCount(0);
      expect(calls).toBe(0);
      await dialog.getByRole('button', { name: '拆开 AI 纸条' }).first().click();
      await expect(dialog.locator('.ai-prose')).toContainText('只在手动请求后');
      expect(calls).toBe(1);
    });
  }
});

test('second resident welcome shows actual offline purchases and net balance distinctly', async ({
  page,
}) => {
  const { addResident, selectResident } = await import('../src/engine/HouseholdEngine');
  const world = createWorld(structuredClone(defaultCharacter), Date.now() - 10 * MINUTE, 72);
  const id = addResident(world, '晚晚', 25, '室友', 1800);
  selectResident(world, id);
  world.settings.speed = 1;
  world.activity = {
    kind: 'eat',
    scene: 'apartment',
    start: world.time,
    end: world.time + 5 * MINUTE,
  };
  await page.addInitScript((w) => localStorage.setItem('another-today', JSON.stringify(w)), world);
  await page.goto('./');
  const welcome = page.getByRole('dialog', { name: '你不在的这段时间' });
  await expect(welcome).toContainText('晚晚：你回来啦');
  await expect(welcome).toContainText('余额净变化');
  await expect(welcome.getByRole('region', { name: '离线期间本人最近收支' })).toContainText(
    '日常消费 · 吃饭',
  );
  await welcome.getByRole('button', { name: '聊聊这段时间' }).click();
  await page.getByRole('button', { name: '最近花了什么钱？', exact: true }).click();
  await expect(page.locator('.message').last()).toContainText('吃饭');
  await expect(page.locator('.message').last()).not.toContainText('暂时没有');
});
