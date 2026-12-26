export interface Pos {
  line: number;
  column: number;
}

export type Expr =
  | ({ kind: 'number'; value: number } & Pos)
  | ({ kind: 'string'; parts: (string | Expr)[] } & Pos) // interpolation parts
  | ({ kind: 'bool'; value: boolean } & Pos)
  | ({ kind: 'null' } & Pos)
  | ({ kind: 'ident'; name: string } & Pos)
  | ({ kind: 'array'; items: Expr[] } & Pos)
  | ({ kind: 'map'; entries: { key: string; value: Expr }[] } & Pos)
  | ({ kind: 'unary'; op: string; expr: Expr } & Pos)
  | ({ kind: 'binary'; op: string; left: Expr; right: Expr } & Pos)
  | ({ kind: 'range'; from: Expr; to: Expr } & Pos) // from..<to (end exclusive)
  | ({ kind: 'call'; callee: Expr; args: Expr[] } & Pos)
  | ({ kind: 'member'; object: Expr; name: string } & Pos)
  | ({ kind: 'index'; object: Expr; index: Expr } & Pos)
  | ({ kind: 'lambda'; params: string[]; body: Stmt[]; exprBody: Expr | null } & Pos);

export type Stmt =
  | ({ kind: 'let'; name: string; mutable: boolean; value: Expr | null } & Pos)
  | ({ kind: 'assign'; target: Expr; op: string; value: Expr } & Pos)
  | ({ kind: 'expr'; expr: Expr } & Pos)
  | ({ kind: 'if'; cond: Expr; then: Stmt[]; otherwise: Stmt[] | null } & Pos)
  | ({ kind: 'while'; cond: Expr; body: Stmt[] } & Pos)
  | ({ kind: 'for'; name: string; iterable: Expr; body: Stmt[] } & Pos)
  | ({ kind: 'fn'; name: string; params: string[]; body: Stmt[] } & Pos)
  | ({ kind: 'return'; value: Expr | null } & Pos)
  | ({ kind: 'break' } & Pos)
  | ({ kind: 'continue' } & Pos)
  | ({ kind: 'try'; body: Stmt[]; catchName: string; catchBody: Stmt[] } & Pos)
  | ({ kind: 'throw'; value: Expr } & Pos)
  | ({ kind: 'onCommand'; command: string; body: Stmt[] } & Pos)
  | ({ kind: 'onMessage'; body: Stmt[] } & Pos)
  | ({ kind: 'match'; subject: Expr; arms: { pattern: Expr | null; body: Stmt[] }[] } & Pos)
  | ({ kind: 'block'; body: Stmt[] } & Pos);

export interface Program {
  body: Stmt[];
}
