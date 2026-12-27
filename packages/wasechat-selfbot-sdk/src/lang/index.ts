export {
  DEFAULT_BOT_EXECUTION_LIMITS,
  type AssignTarget,
  type BotCard,
  type BotCardButton,
  type BotChannel,
  type BotChannelKind,
  type BotEvent,
  type BotExecutionLimits,
  type BotScriptDiagnostic,
  type BotScriptOutboundMessage,
  type BotScriptResult,
  type BotScriptRunOptions,
  type BotUser,
  type ExprNode,
  type FnParam,
  type ProgramNode,
  type SourcePos,
  type StmtNode,
  type TriggerSpec,
} from './ast.js';

export {
  tokenizeBotScript,
  KEYWORDS,
  type Token,
  type TokenType,
  type LexResult,
  type LexFailure,
} from './lexer.js';

export { parseBotScript, parseBotScript as parseSelfBotLang, type ParseResult } from './parser.js';

export {
  parseBotCommand,
  tokenizeCommandArgs,
  rollDiceExpr,
  compileSafeRegex,
  type ParsedBotCommand,
  type DiceRollResult,
} from './builtins.js';

export { runBotScript, runBotScript as runSelfBotLang } from './interpreter.js';

export {
  SELF_BOT_LANG_NAME,
  SELFBOT_LANG_HEADER_PREFIX,
  BOTSCRIPT_HEADER_PREFIX,
  isSelfBotLangSource,
  isBotScriptSource,
  withSelfBotLangHeader,
  withBotScriptHeader,
  stripSelfBotLangHeader,
  stripBotScriptHeader,
  compileBotScriptProgram,
  compileSelfBotLangToJs,
  compileBotScriptToJs,
  createSelfBotLangCompiler,
  createBotScriptCompiler,
} from './compiler.js';

export {
  fromWaseChatContext,
  fromGenericWebhook,
  fromDiscordMessageLike,
  fromSlackEventLike,
  fromLineWebhookEvent,
  createBotRunner,
  type WaseChatContextLike,
  type GenericWebhookPayload,
  type DiscordMessageLike,
  type SlackEventLike,
  type LineWebhookEventLike,
  type BotRunner,
} from './adapters.js';

export { SELFBOT_LANG_TEMPLATES, BOTSCRIPT_TEMPLATES, type BotScriptTemplate } from './templates.js';
