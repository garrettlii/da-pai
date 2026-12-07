import { useSyncExternalStore } from "react";

const ZH_ONLY_STORAGE_KEY = "shengji:zhOnly";

let zhOnlyCache: boolean | null = null;
const listeners = new Set<() => void>();

function readZhOnlyStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ZH_ONLY_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeZhOnlyStorage(value: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (value) window.localStorage.setItem(ZH_ONLY_STORAGE_KEY, "1");
    else window.localStorage.removeItem(ZH_ONLY_STORAGE_KEY);
  } catch {
    // Ignore storage errors in private mode.
  }
}

export function isChineseOnly(): boolean {
  if (zhOnlyCache === null) zhOnlyCache = readZhOnlyStorage();
  return zhOnlyCache;
}

export function setChineseOnly(value: boolean): void {
  zhOnlyCache = value;
  writeZhOnlyStorage(value);
  for (const listener of listeners) listener();
}

export function toggleChineseOnly(): boolean {
  const next = !isChineseOnly();
  setChineseOnly(next);
  return next;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Reactive subscription to the "hide English" (Chinese-only) toggle. */
export function useChineseOnly(): boolean {
  return useSyncExternalStore(subscribe, isChineseOnly, () => false);
}
