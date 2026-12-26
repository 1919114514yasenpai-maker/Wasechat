import { check } from './check';
import { generate } from './codegen';
import { parse } from './parser';
import {
  CompileError,
  type CompileOptions,
  type Diagnostic,
  type SelfBotCompileResult,
} from './types';

export type { CompileOptions, Diagnostic, SelfBotCompileResult } from './types';
export { WASESCRIPT_TEMPLATES, type WaseScriptTemplate } from './templates';
export { BUILTIN_NAMES, HOST_NAMES } from './builtins';

/** v1 sandbox code-length limit (MAX_BOT_CODE_LENGTH in botEngine.ts). */
export const V1_SANDBOX_CODE_LIMIT = 8000;

/** Upper bound for compiled JS handed to the sandbox (source stays <=8000). */
export const MAX_COMPILED_CODE_LENGTH = 65536;

/**
 * Compile WaseScript source to a JavaScript function body for the existing
 * isolated sandbox: `new Function('msg', 'ctx', output)` inside the
 * sandboxed iframe. Pure and side-effect free; never evaluates user code.
 */
export function compileWaseScript(
  source: string,
  options: CompileOptions = {},
): SelfBotCompileResult {
  const maxSourceLength = options.maxSourceLength ?? 65536;
  const stepLimit = options.stepLimit ?? 100000;
  const maxCallDepth = options.maxCallDepth ?? 200;

  if (typeof source !== 'string') {
    return { ok: false, diagnostics: [{ line: 1, column: 1, message: 'ソースは文字列で渡してください' }] };
  }
  if (source.length > maxSourceLength) {
    return {
      ok: false,
      diagnostics: [
        { line: 1, column: 1, message: `コードが長すぎます（最大 ${maxSourceLength} 文字）` },
      ],
    };
  }

  try {
    const program = parse(source);
    check(program);
    const output = generate(program, stepLimit, maxCallDepth);
    const diagnostics: Diagnostic[] = [];
    if (output.length > V1_SANDBOX_CODE_LIMIT) {
      diagnostics.push({
        line: 1,
        column: 1,
        severity: 'warning',
        message:
          `生成JSが ${output.length} 文字で、現行v1サンドボックスの上限 ${V1_SANDBOX_CODE_LIMIT} 文字を超えています。` +
          '統合時はコンパイル済みコード用の上限（v2の64〜256KB）を別途設けてください。',
      });
    }
    return { ok: true, target: 'js', output, diagnostics };
  } catch (err) {
    if (err instanceof CompileError) {
      return {
        ok: false,
        diagnostics: [{ line: err.line, column: err.column, message: err.message }],
      };
    }
    return {
      ok: false,
      diagnostics: [
        { line: 1, column: 1, message: `内部エラー: ${err instanceof Error ? err.message : String(err)}` },
      ],
    };
  }
}
