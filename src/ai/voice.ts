export type AIKind = 'chat' | 'share' | 'note' | 'diary' | 'shared' | 'inspiration';

export const voiceGuide: Record<AIKind, string> = {
  note: [
    '只改写原纸条，人物资料只帮你找口气。保留原文里这件事发生的时间和具体细节。纸条接着上一次写时，保留「又试了一回」这层意思，别把多次经历揉成一件，也别把没解决的事写成做完了。原文只打招呼的话，一句就够。100 字以内，不催回复或登游戏。',
    '写法例子。原文说晚上看书时发现夹着一张旧车票，可以写「晚上翻书，见里头还夹着张旧车票。」原文只有问候，可以写「写两句跟你打个招呼。你忙你的。」例子里的人和事都不属于这张纸条。',
  ].join('\n'),
  chat: [
    '先回答玩家这句问的事。玩家问纸条里的事，就从自己的纸条和游戏里已有的经历说起。能找到后文就说发生了什么，没见到后文就说手头没有新消息。玩家说想安静待着，就让角色继续手头的事。晚安就道声晚安。通常一两句，别每次都把感受复述一遍再追问。具体问题可以多说一点，220 字以内。',
    '写法例子。角色正在翻说明书，玩家说「我就在这儿坐会儿」，可以回「行，我接着翻这页。」玩家问昨晚去过哪儿，资料没记，可以回「昨晚去哪儿我没记下来。」只有确实给了说明书或地点记录时才用具体内容。',
    '同一次回答里给两三句玩家可能接的话。每句用玩家的口气，最多 42 个字，从刚说过的细节找话头。给不同的走法，比如问一件具体的事、顺口回应或换话题，别每次照着同一套来。别替玩家编经历、感受、承诺或同意保存的事。对方道别时不必再给选项。',
  ].join('\n'),
  share:
    '只聊这条分享，说一件记录里有的事就行。写法例子。记录说面包边烤焦了，可以说「边上有点焦，下回我早点关火。」别替角色补一段新经历，也别替玩家做决定。',
  diary:
    '只回顾所选日期里的事，照第一人称日记写。写法例子。只记了雨天坐在厨房，可以写「外头下着雨，我在厨房坐了会儿。」日期、顺序和已经发生的事照资料保留。',
  shared:
    '分清我做的事和玩家确认做的事。写法例子。我读了十分钟、玩家还没填时，可以说「我这边读了十分钟。」不用替玩家填时间、感受或完成情况。',
  inspiration:
    '给一个能动手的小点子，贴着角色的兴趣。写法例子。角色喜欢画画，可以说「下回要不要只画窗台和杯子？光线就留两块。」用提议的口气，作品、成就和奖励仍以记录为准。',
};

function unwrap(output: string) {
  return output
    .trim()
    .replace(/^```(?:text|markdown|json)?[^\S\r\n]*\r?\n([\s\S]*?)\r?\n```$/i, '$1')
    .trim();
}

export function companionText(kind: AIKind, output: string, previousDraft?: string) {
  const unwrapped = unwrap(output);
  const text =
    kind === 'note' ? unwrapped.replace(/^(?:AI\s*)?纸条\s*[:：]\s*/i, '').trim() : unwrapped;
  if (!text || /^(?:作为(?:一个|一名)?\s*AI|以下是(?:为你|我写的|生成的))/i.test(text))
    throw new Error('这次没写出正文。');
  if (kind === 'note' && [...text].length > 100) throw new Error('这次写得太长了。');
  if (text === previousDraft) throw new Error('这次写得跟上一张一样。');
  return text;
}

export function companionChat(output: string): { text: string; choices?: string[] } {
  const body = unwrap(output);
  if (!body.startsWith('{') && !body.startsWith('[')) return { text: companionText('chat', body) };
  let response: { reply?: unknown; choices?: unknown } | null;
  try {
    response = JSON.parse(body);
  } catch {
    throw new Error('这次没写出聊天正文。');
  }
  if (typeof response?.reply !== 'string') throw new Error('这次没写出聊天正文。');
  const text = companionText('chat', response.reply);
  if (!Array.isArray(response.choices)) return { text };
  const suggestions = response.choices
    .filter((choice): choice is string => typeof choice === 'string')
    .map((choice) => choice.trim())
    .filter((choice) => choice.length > 0 && [...choice].length <= 42 && !/[\r\n<>]/.test(choice));
  const choices = [...new Set(suggestions)].filter((choice) => choice !== text).slice(0, 3);
  return { text, choices: choices.length || response.choices.length === 0 ? choices : undefined };
}
