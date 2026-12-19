import { getAlarmDueAt, getElapsedMs, isAlarmDue, type ActiveTimer } from "./timer";

const base: ActiveTimer = {
  id: 1,
  subject_id: 1,
  kind: "study",
  mode: "stopwatch",
  status: "running",
  started_at: 1_000,
  segment_started_at: 1_000,
  accumulated_ms: 0,
  target_ms: null,
  alarm_fired: 0,
  notes: null,
  last_heartbeat: 1_000,
};

describe("getElapsedMs", () => {
  it("counts live time while running", () => {
    expect(getElapsedMs(base, 61_000)).toBe(60_000);
  });

  it("banks time across pause and resume", () => {
    const paused = { ...base, status: "paused" as const, segment_started_at: null, accumulated_ms: 30_000 };
    expect(getElapsedMs(paused, 999_999)).toBe(30_000);
    const resumed = { ...paused, status: "running" as const, segment_started_at: 100_000 };
    expect(getElapsedMs(resumed, 110_000)).toBe(40_000);
  });

  it("caps a countdown at its target but not a stopwatch", () => {
    const countdown = { ...base, mode: "countdown" as const, target_ms: 60_000 };
    expect(getElapsedMs(countdown, 500_000)).toBe(60_000);
    const stopwatch = { ...base, target_ms: 60_000 };
    expect(getElapsedMs(stopwatch, 121_000)).toBe(120_000);
  });
});

describe("alarm", () => {
  const countdown = { ...base, mode: "countdown" as const, target_ms: 60_000 };

  it("is due at start + target", () => {
    expect(getAlarmDueAt(countdown)).toBe(61_000);
    expect(isAlarmDue(countdown, 60_999)).toBe(false);
    expect(isAlarmDue(countdown, 61_000)).toBe(true);
  });

  it("respects remaining time after a pause", () => {
    const resumed = { ...countdown, accumulated_ms: 20_000, segment_started_at: 100_000 };
    expect(getAlarmDueAt(resumed)).toBe(140_000);
  });

  it("never fires twice", () => {
    expect(isAlarmDue({ ...countdown, alarm_fired: 1 }, 999_999)).toBe(false);
  });
});