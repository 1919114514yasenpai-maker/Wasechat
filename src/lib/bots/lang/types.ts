// WaseScript — a small, safe scripting language for WaseChat self-bots.
// Pure module: no DOM, no network, no storage access. Compiles to a
// JavaScript function body that runs inside the existing isolated sandbox
// (executeSelfBotInSandbox), receiving only `msg` and `ctx`.

export interface Diagnostic {
  line: number; // 1-based
  column: number; // 1-based
  message: string;
  severity?: 'error' | 'warning';
}

// Interface contract from docs/selfbot-language-spec.md §4.1
export type SelfBotCompileResult =
  | {
      ok: true;
      target: 'js' | 'wasm';
      output: string | Uint8Array;
      diagnostics?: Diagnostic[];
    }
  | {
      ok: false;
      diagnostics: Diagnostic[];
    };

export interface CompileOptions {
  /** Max source length in characters. Default 65536 (v2 multi-KB target). */
  maxSourceLength?: number;
  /** Max executed steps (loop iterations + function entries). Default 100000. */
  stepLimit?: number;
  /** Max function call depth. Default 200. */
  maxCallDepth?: number;
}

export class CompileError extends Error {
  line: number;
  column: number;
  constructor(message: string, line: number, column: number) {
    super(message);
    this.line = line;
    this.column = column;
  }
}
