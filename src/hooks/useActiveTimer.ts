// src/hooks/useActiveTimer.ts
import {
  getActiveTimer,
  handleAlarmDue,
  subscribeTimer,
  touchHeartbeat,
} from "@/services/timerService";
import { getElapsedMs, isAlarmDue, type ActiveTimer } from "@/utils/timer";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

/**
 * Reads the persisted timer and re-renders it. The 250ms tick is display
 * only: elapsed time is recomputed from timestamps, so if the tick stops
 * (app backgrounded, JS paused) no time is lost.
 */
export function useActiveTimer() {
  const [timer, setTimer] = useState<ActiveTimer | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const checkingAlarm = useRef(false);

  const reload = useCallback(async () => {
    try {
      setTimer(await getActiveTimer());
      setNowMs(Date.now());
    } catch (error) {
      console.log("Failed to load timer:", error);
    } finally {
      setLoaded(true);
    }
  }, []);

  // Initial load + refresh whenever anything (UI, notification button, alarm) changes the timer
  useEffect(() => {
    reload();
    return subscribeTimer(() => {
      reload();
    });
  }, [reload]);

  // Refresh when coming back to the app; write a heartbeat when leaving it
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") reload();
      else touchHeartbeat().catch(() => {});
    });
    return () => sub.remove();
  }, [reload]);

  // Display tick, only while running
  const running = timer?.status === "running";
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  // Foreground heartbeat
  const live = timer !== null && timer.status !== "completed";
  useEffect(() => {
    if (!live) return;
    touchHeartbeat().catch(() => {});
    const id = setInterval(() => touchHeartbeat().catch(() => {}), 15_000);
    return () => clearInterval(id);
  }, [live]);

  // The alarm moment arrived while the app is open
  useEffect(() => {
    if (!timer || checkingAlarm.current || !isAlarmDue(timer, nowMs)) return;
    checkingAlarm.current = true;
    handleAlarmDue()
      .catch((error: any) => console.log("Alarm check failed:", error))
      .finally(() => {
        checkingAlarm.current = false;
      });
  }, [timer, nowMs]);

  const elapsedMs = timer ? getElapsedMs(timer, nowMs) : 0;

  return { timer, loaded, nowMs, elapsedMs, reload };
}