import { MAX_BOT_CODE_LENGTH } from './botEngine';
import {
  SELFBOT_LANG_HEADER_PREFIX,
  SELFBOT_LANG_TEMPLATES,
  compileSelfBotLangToJs,
  createSelfBotLangCompiler,
  fromWaseChatContext,
  isSelfBotLangSource,
  parseSelfBotLang,
  runSelfBotLang,
  stripSelfBotLangHeader,
  withSelfBotLangHeader,
} from '../../../packages/wasechat-selfbot-sdk/src/lang/index.js';

export {
  SELFBOT_LANG_HEADER_PREFIX,
  SELFBOT_LANG_TEMPLATES,
  compileSelfBotLangToJs,
  createSelfBotLangCompiler,
  fromWaseChatContext,
  isSelfBotLangSource,
  parseSelfBotLang,
  runSelfBotLang,
  stripSelfBotLangHeader,
  withSelfBotLangHeader,
};

export const COMPILED_SELFBOT_LANG_MAX_LENGTH = 64_000;

export type SelfBotCodePrepareResult =
  | {
      ok: true;
      language: 'selfbot-lang' | 'js';
      code: string;
      maxCodeLength: number;
    }
  | {
      ok: false;
      language: 'selfbot-lang' | 'js';
      error: string;
    };

export function prepareSelfBotSandboxCode(rawCode: string): SelfBotCodePrepareResult {
  const source = String(rawCode || '');
  if (source.length > MAX_BOT_CODE_LENGTH) {
    return {
      ok: false,
      language: isSelfBotLangSource(source) ? 'selfbot-lang' : 'js',
      error: `コードが長すぎます（最大 ${MAX_BOT_CODE_LENGTH} 文字）`,
    };
  }

  if (!isSelfBotLangSource(source)) {
    return {
      ok: true,
      language: 'js',
      code: source,
      maxCodeLength: MAX_BOT_CODE_LENGTH,
    };
  }

  const compiled = compileSelfBotLangToJs(source);
  if (!compiled.ok || typeof compiled.output !== 'string' || !compiled.output) {
    const first = compiled.diagnostics?.[0];
    const message = first
      ? `${first.line}:${first.column} ${first.message}`
      : 'selfbot-lang のコンパイルに失敗しました';
    return {
      ok: false,
      language: 'selfbot-lang',
      error: message,
    };
  }

  return {
    ok: true,
    language: 'selfbot-lang',
    code: compiled.output,
    maxCodeLength: COMPILED_SELFBOT_LANG_MAX_LENGTH,
  };
}
