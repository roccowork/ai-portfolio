import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildMessage,
  groupIndex,
  localDate,
  PER_DAY,
} from '../deploy/monitoring/scripts/daily-english.mjs';
import { MAX_BYTES } from '../deploy/monitoring/scripts/telegram.mjs';

const words = JSON.parse(readFileSync('deploy/monitoring/scripts/words.json', 'utf8')) as Array<
  Record<'word' | 'ipa' | 'zh' | 'example' | 'exampleZh', string>
>;

const scenarios = JSON.parse(
  readFileSync('deploy/monitoring/scripts/scenarios.json', 'utf8'),
) as Array<Record<'topic' | 'question' | 'answer' | 'zh', string>>;

describe('words.json & scenarios.json', () => {
  it('每条都有五个字段、音标用 / / 包起来，单词不重复，数量是 5 的倍数', () => {
    for (const w of words)
      for (const k of ['word', 'ipa', 'zh', 'example', 'exampleZh'] as const)
        expect(w[k], w.word).toBeTruthy();
    for (const w of words) expect(w.ipa, w.word).toMatch(/^\/[^/]+\/$/);
    expect(new Set(words.map((w) => w.word.toLowerCase())).size).toBe(words.length);
    expect(words.length % PER_DAY).toBe(0);
  });

  it('20 道面试排障情景题字段完整且不重复', () => {
    expect(scenarios.length).toBe(20);
    for (const s of scenarios)
      for (const k of ['topic', 'question', 'answer', 'zh'] as const)
        expect(s[k], s.topic).toBeTruthy();
    expect(new Set(scenarios.map((s) => s.question)).size).toBe(scenarios.length);
  });
});

describe('daily english', () => {
  it('按洛杉矶日期计算：UTC 已是第二天、洛杉矶还是当天时，组号不变', () => {
    const a = new Date('2026-10-24T15:00:00Z'); // 洛杉矶 10-24 08:00
    const b = new Date('2026-10-25T05:00:00Z'); // 洛杉矶 10-24 22:00
    expect(localDate(b)).toBe('2026-10-24');
    expect(groupIndex(a, 100)).toBe(groupIndex(b, 100));
  });
  it('连续的日子轮流取每一组，一轮覆盖全部单词和情景题', () => {
    const seen = new Set<number>();
    for (let d = 0; d < 20; d++) seen.add(groupIndex(new Date(Date.UTC(2026, 9, 1 + d, 20)), 100));
    expect(seen.size).toBe(20);
  });
  it('每条消息含 3 个词 + 1 道面试情景题，不超过消息上限', () => {
    for (let d = 0; d < 20; d++) {
      const msg = buildMessage(words, new Date(Date.UTC(2026, 9, 1 + d, 20)), scenarios);
      expect(msg.match(/^\*\*/gm)).toHaveLength(3);
      expect(msg).toContain('面试排障情景题');
      expect(Buffer.byteLength(msg)).toBeLessThan(MAX_BYTES);
    }
  });
});
