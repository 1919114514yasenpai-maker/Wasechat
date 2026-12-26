// Names provided by the host/runtime. User code cannot redeclare them.
export const HOST_NAMES = ['msg', 'reply', 'log', 'store'] as const;

export const BUILTIN_NAMES = [
  'len', 'str', 'num', 'type',
  'trim', 'upper', 'lower', 'contains', 'startsWith', 'endsWith',
  'replace', 'split', 'join', 'slice', 'reverse', 'repeat',
  'keys', 'values', 'has', 'push', 'sort', 'sum',
  'random', 'randint', 'choice',
  'floor', 'ceil', 'round', 'abs', 'min', 'max', 'sqrt', 'pow', 'clamp',
  'range',
] as const;

export const KEYWORDS = [
  'let', 'const', 'fn', 'if', 'else', 'while', 'for', 'in',
  'break', 'continue', 'return', 'true', 'false', 'null',
  'on', 'command', 'message', 'try', 'catch', 'throw', 'match',
  'and', 'or', 'not',
] as const;
