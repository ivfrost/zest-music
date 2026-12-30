type Listener = () => void;

let listener: Listener | null = null;

export function setConnectOfferListener(next: Listener | null): void {
  listener = next;
}

export function showConnectOffer(): void {
  listener?.();
}
