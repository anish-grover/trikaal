"use client";

import { useSyncExternalStore } from "react";
import type { BarEvent, Funnel, JournalSummary, Latency, LogRec, Regime, Signal, StatusResp } from "./types";

export const API = process.env.NEXT_PUBLIC_API || "http://localhost:8000";
export const WS = API.replace(/^http/, "ws");

export type LiveState = {
  connected: boolean;
  status: StatusResp | null;
  logs: LogRec[];
  signals: Signal[];
  regime: Regime | null;
  quotes: { chg: number[]; px: number[]; hi: number[]; lo: number[] } | null;
  symbols: string[];
  sectors: string[];
  names: string[];
  prevClose: number[];
  funnel: Funnel | null;
  latency: Latency | null;
  journal: JournalSummary | null;
  lastBar: BarEvent | null;
  barSeq: number;
  flash: Record<string, number>; // symbol -> time of last signal
  audit: Record<string, unknown> | null;
};

const initial: LiveState = {
  connected: false,
  status: null,
  logs: [],
  signals: [],
  regime: null,
  quotes: null,
  symbols: [],
  sectors: [],
  names: [],
  prevClose: [],
  funnel: null,
  latency: null,
  journal: null,
  lastBar: null,
  barSeq: 0,
  flash: {},
  audit: null,
};

let state: LiveState = initial;
const listeners = new Set<() => void>();
const barListeners = new Set<(b: BarEvent) => void>();
const signalListeners = new Set<(s: Signal) => void>();
let scheduled = false;

function emit() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    listeners.forEach((l) => l());
  });
}

function set(patch: Partial<LiveState>) {
  state = { ...state, ...patch };
  emit();
}

export function getState() {
  return state;
}

export function onBar(fn: (b: BarEvent) => void) {
  barListeners.add(fn);
  return () => {
    barListeners.delete(fn);
  };
}
export function onSignal(fn: (s: Signal) => void) {
  signalListeners.add(fn);
  return () => {
    signalListeners.delete(fn);
  };
}

export function useLive<T>(sel: (s: LiveState) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => sel(state),
    () => sel(initial),
  );
}

let ws: WebSocket | null = null;
let started = false;
let pollTimer: ReturnType<typeof setInterval> | null = null;

async function pollStatus() {
  try {
    const r = await fetch(`${API}/v1/status`, { cache: "no-store" });
    const s = (await r.json()) as StatusResp;
    set({ status: s });
    if (s.boot.phase === "live" && state.symbols.length === 0) {
      // engine just came up: reconnect to receive a full snapshot
      ws?.close();
    }
  } catch {
    /* backend not up yet */
  }
}

function handle(ev: { type: string; data: any }) {
  switch (ev.type) {
    case "snapshot": {
      const d = ev.data;
      set({
        logs: d.logs ?? [],
        status: d.status ?? state.status,
        signals: (d.signals ?? []).slice().reverse(),
        regime: d.regime ?? null,
        quotes: d.quotes ?? null,
        funnel: d.funnel ?? null,
        latency: d.latency ?? null,
        journal: d.journal ?? null,
        symbols: d.universe?.symbols ?? state.symbols,
        sectors: d.universe?.sectors ?? state.sectors,
        names: d.universe?.names ?? state.names,
        prevClose: d.universe?.prev_close ?? state.prevClose,
      });
      break;
    }
    case "log": {
      const logs = state.logs.length > 700 ? state.logs.slice(-600) : state.logs.slice();
      logs.push(ev.data);
      set({ logs });
      break;
    }
    case "signal": {
      const s = ev.data as Signal;
      const signals = [s, ...state.signals].slice(0, 160);
      set({ signals, flash: { ...state.flash, [s.symbol]: Date.now() } });
      signalListeners.forEach((f) => f(s));
      break;
    }
    case "bar":
      set({ lastBar: ev.data, barSeq: state.barSeq + 1 });
      barListeners.forEach((f) => f(ev.data));
      break;
    case "regime":
      set({ regime: ev.data });
      break;
    case "quotes":
      set({ quotes: ev.data });
      break;
    case "funnel":
      set({ funnel: ev.data });
      break;
    case "latency":
      set({ latency: ev.data });
      break;
    case "journal":
      set({ journal: ev.data });
      break;
    case "audit":
      set({ audit: ev.data });
      break;
    case "status":
      if (state.status) set({ status: { ...state.status, live: ev.data } });
      break;
    case "screener":
      break;
  }
}

function connect() {
  try {
    ws = new WebSocket(`${WS}/v1/stream`);
  } catch {
    setTimeout(connect, 1500);
    return;
  }
  ws.onopen = () => set({ connected: true });
  ws.onmessage = (m) => {
    try {
      handle(JSON.parse(m.data));
    } catch {
      /* ignore */
    }
  };
  ws.onclose = () => {
    set({ connected: false });
    setTimeout(connect, 1200);
  };
  ws.onerror = () => ws?.close();
}

export function startLive() {
  if (started || typeof window === "undefined") return;
  started = true;
  connect();
  pollStatus();
  pollTimer = setInterval(pollStatus, 2500);
}

export async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, { cache: "no-store", ...init });
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
}

export async function control(action: "pause" | "resume" | "speed", value?: number) {
  return api("/v1/live/control", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, value }),
  });
}
