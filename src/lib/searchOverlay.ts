import { useSyncExternalStore } from 'react';

let isOpen = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function openSearch(): void {
  if (isOpen) return;
  isOpen = true;
  emit();
}

export function closeSearch(): void {
  if (!isOpen) return;
  isOpen = false;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getIsSearchOpen(): boolean {
  return isOpen;
}

export function useIsSearchOpen(): boolean {
  return useSyncExternalStore(subscribe, getIsSearchOpen);
}
