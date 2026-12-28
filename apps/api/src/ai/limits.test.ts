import { describe, expect, it } from 'vitest';
import { CHAT_LIMITS, HARD_MODELS, LANE_LIMITS, STRONG_MODELS, laneDefault } from './limits';

describe('AI limits', () => {
  it('says where every limit comes from', () => {
    for (const [name, limit] of Object.entries(LANE_LIMITS)) {
      expect(limit.provenance.length, name).toBeGreaterThan(20);
      expect(limit.value.perMinute, name).toBeGreaterThan(0);
      expect(limit.value.perDay, name).toBeGreaterThanOrEqual(limit.value.perMinute);
    }
  });

  it('says where every chat bound comes from', () => {
    for (const [name, limit] of Object.entries(CHAT_LIMITS)) {
      expect(limit.provenance.length, name).toBeGreaterThan(20);
      expect(limit.value, name).toBeGreaterThan(0);
    }
    expect(STRONG_MODELS.provenance.length).toBeGreaterThan(20);
    expect(HARD_MODELS.provenance.length).toBeGreaterThan(20);
  });

  it('gives each model its own limit, and a family its shared one', () => {
    expect(laneDefault('gemini', 'gemini-helium')).toEqual({ perMinute: 5, perDay: 20 });
    expect(laneDefault('gemini', 'gemini-4-hydrogen')).toEqual({ perMinute: 5, perDay: 20 });
    expect(laneDefault('gemini', 'gemini-3.8-flash')).toEqual({ perMinute: 5, perDay: 20 });
    expect(laneDefault('gemini', 'gemini-3.5-flash-lite')).toEqual({ perMinute: 15, perDay: 500 });
    expect(laneDefault('groq', 'qwen/qwen3.8-27b')).toEqual({ perMinute: 10, perDay: 100 });
    expect(laneDefault('groq', 'openai/gpt-oss-120b')).toEqual({ perMinute: 10, perDay: 100 });
    expect(laneDefault('groq', 'llama-unknown')).toBeNull();
  });
});
