import { useSyncExternalStore } from 'react';

export type ColorScheme = 'light' | 'dark';
type StoredScheme = ColorScheme | null;

const STORAGE_KEY = 'color-scheme';
const listeners = new Set<() => void>();

function getSystemScheme(): ColorScheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function readStoredScheme(): StoredScheme {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function syncMeta(stored: StoredScheme) {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', stored ?? 'light dark');
  }
}

let currentStored: StoredScheme = readStoredScheme();
let currentSystem: ColorScheme = getSystemScheme();
let currentResolved: ColorScheme = currentStored ?? currentSystem;

function publish() {
  currentResolved = currentStored ?? currentSystem;
  syncMeta(currentStored);
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  if (window.matchMedia) {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', (event) => {
      currentSystem = event.matches ? 'dark' : 'light';
      publish();
    });
  }

  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      currentStored = readStoredScheme();
      publish();
    }
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ColorScheme {
  return currentResolved;
}

export function toggleTheme() {
  const target: ColorScheme = currentResolved === 'dark' ? 'light' : 'dark';
  const latestSystem = getSystemScheme();
  currentSystem = latestSystem;
  const nextStored: StoredScheme = target === latestSystem ? null : target;
  try {
    if (nextStored === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, nextStored);
    }
  } catch {
    /* Storage may be unavailable; in-memory theme state still updates. */
  }
  currentStored = nextStored;
  publish();
}

export function useTheme() {
  const resolved = useSyncExternalStore(subscribe, getSnapshot);
  return { resolved, toggleTheme };
}
