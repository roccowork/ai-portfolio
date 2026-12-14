// 每日 Cloud Infra 面试英语 & 排障演练：每天 09:15 推 3 个运维/云基建高频词 + 1 道海外远程面试排障情景真题与 3 句英文回答骨架。
// 20 天一轮，按日期计算当天是哪一组，不需要保存任何状态；复用 telegram.mjs 的发送函数与总控台推送开关。
import { readFileSync } from 'node:fs';
import { channel, isMain, pushEnabled } from './telegram.mjs';

export const PER_DAY = 5;
const SHOW_WORDS = 3;
const TZ = 'America/Los_Angeles';

/** 某个时区里的日期（YYYY-MM-DD） */
export function localDate(now, timeZone = TZ) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** 当天是第几组（从 0 开始），按当地日期计算，同一天多次运行结果相同 */
export function groupIndex(now, total, timeZone = TZ) {
  const groups = Math.ceil(total / PER_DAY);
  const days = Math.floor(Date.parse(`${localDate(now, timeZone)}T00:00:00Z`) / 86_400_000);
  return days % groups;
}

/**
 * @param {{ word: string, ipa: string, zh: string, example: string, exampleZh: string }[]} words
 * @param {Date} now
 * @param {{ topic: string, question: string, answer: string, zh: string }[]} [scenarios]
 */
export function buildMessage(words, now, scenarios = []) {
  const groups = Math.ceil(words.length / PER_DAY);
  const g = groupIndex(now, words.length);
  const today = words.slice(g * PER_DAY, g * PER_DAY + SHOW_WORDS);
  const lines = [
    `## 📘 每日 Cloud Infra 面试英语 ${localDate(now).slice(5)}（第 ${g + 1}/${groups} 天）`,
  ];
  for (const w of today) {
    lines.push(
      '',
      `**${w.word}**  ${w.ipa}  ${w.zh}`,
      `> ${w.example}`,
      `> <font color="comment">${w.exampleZh}</font>`,
    );
  }
  if (scenarios.length > 0) {
    const sc = scenarios[g % scenarios.length];
    lines.push(
      '',
      `### 🎯 面试排障情景题 · ${sc.topic}`,
      `Q: **${sc.question}**`,
      `> ${sc.answer}`,
      `> <font color="comment">💡 ${sc.zh}</font>`,
    );
  }
  lines.push(
    '',
    '<font color="comment">大声朗读 3 遍英文回答骨架，试着用自己的项目经历替换细节。</font>',
  );
  return lines.join('\n');
}

if (isMain(process.argv[1], import.meta.url) && !(await pushEnabled('daily-english'))) {
  console.log('总控台里关掉了，这次不发');
} else if (isMain(process.argv[1], import.meta.url)) {
  const ch = channel();
  const words = JSON.parse(readFileSync(new URL('./words.json', import.meta.url), 'utf8'));
  const scenarios = JSON.parse(readFileSync(new URL('./scenarios.json', import.meta.url), 'utf8'));
  const msg = buildMessage(words, new Date(), scenarios);
  if (process.env.DRY_RUN || !ch) {
    console.log(msg);
    if (!ch && !process.env.DRY_RUN) process.exit(1);
  } else {
    ch.send(msg)
      .then(() => console.log(`已发送（${ch.name}）`))
      .catch((err) => {
        console.error('发送失败：', err.message);
        process.exit(1);
      });
  }
}
