import { useSyncExternalStore } from 'react';
import { getTranslator } from '../../../modules/translator';

import { modelFiles } from './models';

type Packs = {
  installed: readonly string[];
  downloading: readonly string[];
};

let state: Packs | null = null;
const listeners = new Set<() => void>();

function current(): Packs {
  state ??= {
    installed: getTranslator()?.installed() ?? [],
    downloading: [],
  };
  return state;
}

function update(change: Partial<Packs>) {
  state = { ...current(), ...change };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The downloaded language directions and the ones on their way. */
export function useLanguagePacks(): Packs {
  return useSyncExternalStore(subscribe, current, current);
}

/** Only call after the user asked: this is a download from Google's servers. */
export async function downloadPacks(pairs: readonly string[]): Promise<void> {
  const translator = getTranslator();
  if (!translator) throw new Error('Unavailable');
  const wanted = pairs.filter(pair => !current().downloading.includes(pair));
  update({ downloading: [...current().downloading, ...wanted] });
  try {
    for (const pair of wanted) {
      await translator.download(pair, modelFiles(pair));
      update({ installed: translator.installed() });
    }
  } finally {
    update({
      downloading: current().downloading.filter(p => !wanted.includes(p)),
    });
  }
}

export async function removePack(pair: string): Promise<void> {
  const translator = getTranslator();
  if (!translator) return;
  await translator.remove(pair);
  update({ installed: translator.installed() });
}
