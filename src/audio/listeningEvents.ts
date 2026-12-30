export type ListeningEvent =
  | 'userTrackChange'
  | 'naturalEnd'
  | 'stop'
  | 'error'
  | 'historyCleared';

type Handler = (event: ListeningEvent) => void;

let handler: Handler | null = null;

export function setListeningEventHandler(next: Handler | null): void {
  handler = next;
}

export function emitListeningEvent(event: ListeningEvent): void {
  handler?.(event);
}
