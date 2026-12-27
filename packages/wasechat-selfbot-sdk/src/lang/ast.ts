export interface SourcePos {
  line: number;
  column: number;
}

export interface BotScriptDiagnostic {
  line: number;
  column: number;
  message: string;
}

export interface BotCardButton {
  id: string;
  label: string;
}

export interface BotCard {
  title: string;
  body: string;
  footer?: string;
  buttons?: BotCardButton[];
  fallbackText: string;
}

export interface BotExecutionLimits {
  maxSteps: number;
  maxCallDepth: number;
  maxReplies: number;
  maxReplyLength: number;
  maxLogs: number;
  maxLogLength: number;
  maxReactions: number;
  maxCards: number;
  maxStateBytes: number;
  maxCodeLength: number;
}

export const DEFAULT_BOT_EXECUTION_LIMITS: BotExecutionLimits = {
  maxSteps: 20_000,
  maxCallDepth: 32,
  maxReplies: 3,
  maxReplyLength: 800,
  maxLogs: 5,
  maxLogLength: 200,
  maxReactions: 5,
  maxCards: 2,
  maxStateBytes: 4096,
  maxCodeLength: 16_000,
};

export type BotChannelKind = 'dm' | 'group' | 'public' | 'thread' | (string & {});

export interface BotUser {
  id: string;
  name: string;
  roles: string[];
}

export interface BotChannel {
  id: string;
  kind: BotChannelKind;
  name?: string;
}

export interface BotEvent {
  platform: string;
  eventType: string;
  channel: BotChannel;
  user: BotUser;
  text: string;
  prefix?: string;
  prefixes?: string[];
  now?: number;
  messageId?: string;
  actionId?: string;
  metadata?: Record<string, unknown>;
}

export interface BotScriptRunOptions {
  stateJson?: string;
  limits?: Partial<BotExecutionLimits>;
  random?: () => number;
}

export interface BotScriptOutboundMessage {
  channelId: string;
  text: string;
}

export interface BotScriptResult {
  ok: boolean;
  replies: string[];
  whispers: string[];
  outbound: BotScriptOutboundMessage[];
  reactions: string[];
  cards: BotCard[];
  logs: string[];
  stateJson: string;
  stepsUsed: number;
  stopped: boolean;
  matchedTriggers: string[];
  diagnostics: BotScriptDiagnostic[];
  error?: string;
}

// --- AST Nodes ---

export type ExprNode =
  | { kind: 'NumberLiteral'; value: number; pos: SourcePos }
  | { kind: 'StringLiteral'; value: string; pos: SourcePos }
  | { kind: 'BooleanLiteral'; value: boolean; pos: SourcePos }
  | { kind: 'NullLiteral'; pos: SourcePos }
  | { kind: 'TemplateLiteral'; parts: ExprNode[]; pos: SourcePos }
  | { kind: 'Identifier'; name: string; pos: SourcePos }
  | { kind: 'ListLiteral'; elements: ExprNode[]; pos: SourcePos }
  | { kind: 'MapLiteral'; entries: { key: string; value: ExprNode; pos: SourcePos }[]; pos: SourcePos }
  | { kind: 'UnaryExpr'; op: '-' | '!'; expr: ExprNode; pos: SourcePos }
  | {
      kind: 'BinaryExpr';
      op: '+' | '-' | '*' | '/' | '%' | '^' | '==' | '!=' | '<' | '<=' | '>' | '>=' | '&&' | '||';
      left: ExprNode;
      right: ExprNode;
      pos: SourcePos;
    }
  | { kind: 'RangeExpr'; start: ExprNode; end: ExprNode; pos: SourcePos }
  | { kind: 'IndexExpr'; target: ExprNode; index: ExprNode; pos: SourcePos }
  | { kind: 'MemberExpr'; target: ExprNode; property: string; pos: SourcePos }
  | { kind: 'CallExpr'; callee: ExprNode; args: ExprNode[]; pos: SourcePos };

export type AssignTarget =
  | { kind: 'Identifier'; name: string; pos: SourcePos }
  | { kind: 'IndexTarget'; target: ExprNode; index: ExprNode; pos: SourcePos }
  | { kind: 'MemberTarget'; target: ExprNode; property: string; pos: SourcePos };

export type TriggerSpec =
  | { kind: 'command'; names: string[]; argVar?: string }
  | { kind: 'match'; patterns: string[]; exact: boolean }
  | { kind: 'regex'; pattern: string; captureVar?: string }
  | { kind: 'event'; names: string[] }
  | { kind: 'any' };

export interface FnParam {
  name: string;
  defaultValue?: ExprNode;
}

export type StmtNode =
  | { kind: 'VarDecl'; isConst: boolean; name: string; value: ExprNode; pos: SourcePos }
  | {
      kind: 'AssignStmt';
      target: AssignTarget;
      op: '=' | '+=' | '-=' | '*=' | '/=';
      value: ExprNode;
      pos: SourcePos;
    }
  | { kind: 'ExprStmt'; expr: ExprNode; pos: SourcePos }
  | { kind: 'BlockStmt'; body: StmtNode[]; pos: SourcePos }
  | {
      kind: 'IfStmt';
      condition: ExprNode;
      consequent: StmtNode[];
      alternate?: StmtNode[];
      pos: SourcePos;
    }
  | { kind: 'WhileStmt'; condition: ExprNode; body: StmtNode[]; pos: SourcePos }
  | { kind: 'ForInStmt'; varName: string; iterable: ExprNode; body: StmtNode[]; pos: SourcePos }
  | { kind: 'FnDecl'; name: string; params: FnParam[]; body: StmtNode[]; pos: SourcePos }
  | { kind: 'ReturnStmt'; value?: ExprNode; pos: SourcePos }
  | { kind: 'BreakStmt'; pos: SourcePos }
  | { kind: 'ContinueStmt'; pos: SourcePos }
  | { kind: 'StopStmt'; pos: SourcePos }
  | { kind: 'ReplyStmt'; ephemeral: boolean; value: ExprNode; pos: SourcePos }
  | { kind: 'SendStmt'; channel?: ExprNode; value: ExprNode; pos: SourcePos }
  | { kind: 'ReactStmt'; emoji: ExprNode; pos: SourcePos }
  | { kind: 'CardStmt'; value: ExprNode; pos: SourcePos }
  | { kind: 'LogStmt'; value: ExprNode; pos: SourcePos }
  | { kind: 'OnStmt'; trigger: TriggerSpec; body: StmtNode[]; pos: SourcePos };

export interface ProgramNode {
  kind: 'Program';
  statements: StmtNode[];
}
