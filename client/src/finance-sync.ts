const financeUpdateMessage = 'finance-updated';
const listeners = new Set<() => void>();
const financeChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('sapienza-finance-updates') : null;

if (financeChannel) financeChannel.onmessage = (event: MessageEvent<unknown>) => {
  if (event.data === financeUpdateMessage) listeners.forEach((listener) => listener());
};

export function notifyFinanceDataChanged() {
  listeners.forEach((listener) => listener());
  financeChannel?.postMessage(financeUpdateMessage);
}

export function subscribeToFinanceDataChanges(onUpdate: () => void) {
  listeners.add(onUpdate);
  return () => { listeners.delete(onUpdate); };
}
