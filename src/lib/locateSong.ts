import { useSyncExternalStore } from 'react';

export type LocateSongRequest = {
  id: number;
  uri: string;
};

let request: LocateSongRequest | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function requestLocateSong(uri: string): void {
  request = { id: nextId++, uri };
  emit();
}

export function clearLocateSongRequest(id: number): void {
  if (request?.id !== id) return;
  request = null;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getRequest(): LocateSongRequest | null {
  return request;
}

export function useLocateSongRequest(): LocateSongRequest | null {
  return useSyncExternalStore(subscribe, getRequest);
}
