export type AppDialogKind = 'alert' | 'confirm' | 'prompt';

export interface AppDialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  defaultValue?: string;
  placeholder?: string;
  readOnly?: boolean;
}

export interface AppDialogRequest extends AppDialogOptions {
  id: number;
  kind: AppDialogKind;
  resolve: (value: any) => void;
}

type Listener = (queue: AppDialogRequest[]) => void;

let nextId = 1;
let queue: AppDialogRequest[] = [];
const listeners = new Set<Listener>();

function emit() {
  const snapshot = queue.slice();
  listeners.forEach((fn) => fn(snapshot));
}

function inferDanger(message: string): boolean {
  return /削除|剥奪|解除|停止|BAN|キャンセル|ブロック|スキャン/.test(message);
}

function enqueue<T>(kind: AppDialogKind, input: string | AppDialogOptions): Promise<T> {
  const opts: AppDialogOptions = typeof input === 'string' ? { message: input } : input;
  return new Promise<T>((resolve) => {
    queue = [
      ...queue,
      {
        ...opts,
        danger: opts.danger ?? (kind === 'confirm' ? inferDanger(opts.message) : false),
        id: nextId++,
        kind,
        resolve,
      },
    ];
    emit();
  });
}

export function confirmDialog(input: string | AppDialogOptions): Promise<boolean> {
  return enqueue<boolean>('confirm', input);
}

export function alertDialog(input: string | AppDialogOptions): Promise<void> {
  return enqueue<void>('alert', input);
}

export function promptDialog(input: string | AppDialogOptions): Promise<string | null> {
  return enqueue<string | null>('prompt', input);
}

export function resolveAppDialog(id: number, value: any): void {
  const idx = queue.findIndex((item) => item.id === id);
  if (idx === -1) return;
  const target = queue[idx];
  queue = queue.slice(0, idx).concat(queue.slice(idx + 1));
  emit();
  target.resolve(value);
}

export function subscribeAppDialogs(listener: Listener): () => void {
  listeners.add(listener);
  listener(queue.slice());
  return () => {
    listeners.delete(listener);
  };
}
