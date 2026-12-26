import { BUILTIN_NAMES } from './builtins';
import type { Expr, Program, Stmt } from './ast';

const BUILTINS = new Set<string>(BUILTIN_NAMES);
const mangle = (name: string): string => `u$${name}`;

const BUILTIN_IMPL: Record<string, string> = {
  len: `len:function(v){if(typeof v==="string")return Array.from(v).length;if(Array.isArray(v))return v.length;if(__im(v))return Object.keys(v).length;throw new Error("len() は文字列・配列・マップで");}`,
  str: `str:__s`,
  num: `num:function(v){if(typeof v==="number")return v;var n=Number(__s(v).trim());return __s(v).trim()===""||isNaN(n)?null:n;}`,
  type: `type:function(v){if(v===null||v===undefined)return "null";if(Array.isArray(v))return "array";if(__im(v))return "map";return typeof v;}`,
  trim: `trim:function(s){return __s(s).trim();}`,
  upper: `upper:function(s){return __s(s).toUpperCase();}`,
  lower: `lower:function(s){return __s(s).toLowerCase();}`,
  contains: `contains:function(c,v){return __has(c,v);}`,
  startsWith: `startsWith:function(s,p){return __s(s).startsWith(__s(p));}`,
  endsWith: `endsWith:function(s,p){return __s(s).endsWith(__s(p));}`,
  replace: `replace:function(s,a,b){return __s(s).split(__s(a)).join(__s(b));}`,
  split: `split:function(s,sep){var str=__s(s);if(sep===undefined)return str.split(/\\s+/).filter(function(x){return x!=="";});if(sep==="")return Array.from(str);return str.split(__s(sep));}`,
  join: `join:function(arr,sep){if(!Array.isArray(arr))throw new Error("join() は配列で");return arr.map(__s).join(sep===undefined?"":__s(sep));}`,
  slice: `slice:function(v,a,b){var arr=typeof v==="string"?Array.from(v):v;if(!Array.isArray(arr))throw new Error("slice() は文字列か配列で");var out=arr.slice(a===undefined?0:a,b);return typeof v==="string"?out.join(""):out;}`,
  reverse: `reverse:function(v){if(typeof v==="string")return Array.from(v).reverse().join("");if(Array.isArray(v))return v.slice().reverse();throw new Error("reverse() は文字列か配列で");}`,
  repeat: `repeat:function(s,n){var out=__s(s).repeat(Math.max(0,Math.floor(n)||0));if(out.length>20000)throw new Error("文字列が長すぎます");return out;}`,
  keys: `keys:function(m){if(!__im(m))throw new Error("keys() はマップで");return Object.keys(m);}`,
  values: `values:function(m){if(!__im(m))throw new Error("values() はマップで");return Object.keys(m).map(function(k){return m[k];});}`,
  has: `has:function(c,k){return __has(c,k);}`,
  push: `push:function(arr,v){if(!Array.isArray(arr))throw new Error("push() は配列で");if(arr.length>=10000)throw new Error("配列が大きすぎます");arr.push(v);return arr;}`,
  sort: `sort:function(arr){if(!Array.isArray(arr))throw new Error("sort() は配列で");return arr.slice().sort(function(a,b){if(typeof a==="number"&&typeof b==="number")return a-b;var sa=__s(a),sb=__s(b);return sa<sb?-1:sa>sb?1:0;});}`,
  sum: `sum:function(arr){if(!Array.isArray(arr))throw new Error("sum() は配列で");return arr.reduce(function(a,b){return a+(typeof b==="number"?b:0);},0);}`,
  random: `random:function(){return Math.random();}`,
  randint: `randint:function(a,b){a=Math.floor(a);b=Math.floor(b);if(a>b){var t=a;a=b;b=t;}return a+Math.floor(Math.random()*(b-a+1));}`,
  choice: `choice:function(arr){if(!Array.isArray(arr)||arr.length===0)return null;return arr[Math.floor(Math.random()*arr.length)];}`,
  floor: `floor:Math.floor`,
  ceil: `ceil:Math.ceil`,
  round: `round:Math.round`,
  abs: `abs:Math.abs`,
  sqrt: `sqrt:Math.sqrt`,
  min: `min:function(){return Math.min.apply(null,arguments);}`,
  max: `max:function(){return Math.max.apply(null,arguments);}`,
  pow: `pow:function(a,b){return Math.pow(a,b);}`,
  clamp: `clamp:function(v,lo,hi){return Math.min(hi,Math.max(lo,v));}`,
  range: `range:function(a,b){var from=b===undefined?0:a,to=b===undefined?a:b;if(typeof from!=="number"||typeof to!=="number")throw new Error("range() は数値で");var out=[],step=from<=to?1:-1;for(var i=from;step>0?i<to:i>to;i+=step){out.push(i);if(out.length>10000)throw new Error("range が大きすぎます");}return out;}`,
};

const DISPATCHABLE = ["trim","upper","lower","contains","startsWith","endsWith","replace","split","slice","reverse","join","sort","keys","values","has","push"];

function runtimePrelude(stepLimit: number, maxCallDepth: number, used: Set<string>): string {
  const dispatch = DISPATCHABLE.filter((n) => used.has(n));
  const builtinEntries = Object.keys(BUILTIN_IMPL).filter((n) => used.has(n)).map((n) => BUILTIN_IMPL[n]).join(",\n");
  return `const __sl=${stepLimit},__dl=${maxCallDepth};
let __steps=0,__depth=0;
function __st(){if(++__steps>__sl)throw new Error("ステップ上限を超えました（無限ループ？）");}
function __en(){__st();if(++__depth>__dl){__depth--;throw new Error("再帰の深さ上限を超えました");}}
function __ex(){__depth--;}
function __s(v){if(v===null||v===undefined)return "";if(typeof v==="string")return v;if(typeof v==="number"||typeof v==="boolean")return String(v);if(Array.isArray(v))return v.map(__s).join(", ");if(typeof v==="function")return "[関数]";try{return JSON.stringify(v);}catch(_){return String(v);}}
function __im(v){return v!==null&&typeof v==="object"&&!Array.isArray(v);}
function __eq(a,b){if(a===b)return true;if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every(function(x,i){return __eq(x,b[i]);});if(__im(a)&&__im(b)){var ka=Object.keys(a),kb=Object.keys(b);return ka.length===kb.length&&ka.every(function(k){return Object.prototype.hasOwnProperty.call(b,k)&&__eq(a[k],b[k]);});}return false;}
function __add(a,b){if(typeof a==="string"||typeof b==="string"){var s=__s(a)+__s(b);if(s.length>20000)throw new Error("文字列が長すぎます");return s;}if(Array.isArray(a)&&Array.isArray(b)){if(a.length+b.length>10000)throw new Error("配列が大きすぎます");return a.concat(b);}if(typeof a==="number"&&typeof b==="number")return a+b;throw new Error("+ は数値・文字列・配列同士で");}
function __no(op,a,b){if(typeof a!=="number"||typeof b!=="number")throw new Error(op+" は数値同士で");if((op==="/"||op==="%")&&b===0)throw new Error("0で割ることはできません");if(op==="-")return a-b;if(op==="*")return a*b;if(op==="/")return a/b;return a%b;}
function __bk(k){return k==="__proto__"||k==="constructor"||k==="prototype";}
function __get(o,k){if(o===null||o===undefined)return null;if(typeof k==="string"&&__bk(k))return null;if(Array.isArray(o)||typeof o==="string"){var arr=typeof o==="string"?Array.from(o):o;if(k==="length")return arr.length;if(typeof k==="number"){var idx=k<0?arr.length+k:k;return idx>=0&&idx<arr.length?arr[idx]:null;}return null;}if(__im(o)){var key=String(k);return Object.prototype.hasOwnProperty.call(o,key)?o[key]:null;}return null;}
function __set(o,k,v){if(Array.isArray(o)){if(typeof k!=="number"||k%1!==0||k<0||k>o.length)throw new Error("添字が範囲外です: "+k);if(k===o.length&&o.length>=10000)throw new Error("配列が大きすぎます");o[k]=v;return v;}if(__im(o)){var key=String(k);if(__bk(key))throw new Error("使えないキー: "+key);o[key]=v;return v;}throw new Error("代入先は配列かマップで");}
function __map(pairs){var o=Object.create(null);for(var i=0;i<pairs.length;i++)o[pairs[i][0]]=pairs[i][1];return o;}
function __it(v){if(Array.isArray(v))return v.slice();if(typeof v==="string")return Array.from(v);if(__im(v))return Object.keys(v);throw new Error("for は配列・文字列・マップ・range で");}
function __has(c,v){if(Array.isArray(c))return c.some(function(x){return __eq(x,v);});if(typeof c==="string")return c.includes(__s(v));if(__im(c))return Object.prototype.hasOwnProperty.call(c,String(v));return false;}
function __rp(v){ctx.reply(__s(v));}
function __lg(v){ctx.log(__s(v));}
function __sk(k){var key=String(k);if(key.length>64)throw new Error("storeキーは64文字まで");if(__bk(key))throw new Error("使えないキー: "+key);return key;}
function __sg(k,d){var v=ctx.store.get(__sk(k));return v===undefined?(d===undefined?null:d):v;}
function __ss(k,v){ctx.store.set(__sk(k),v);return v;}
function __sd(k){ctx.store.del(__sk(k));return null;}
const __so={get:__sg,set:__ss,del:__sd};
function __m(o,name,args){if(o===__so){if(name==="get")return __sg(args[0],args[1]);if(name==="set")return __ss(args[0],args[1]);if(name==="del")return __sd(args[0]);throw new Error("store."+name+" はありません（get/set/del）");}
if(name==="length"&&(typeof o==="string"||Array.isArray(o)))return __B.len(o);
if(${JSON.stringify(dispatch)}.indexOf(name)>=0)return __B[name](o,args[0],args[1]);
if(Array.isArray(o)){switch(name){case "pop":return o.length?o.pop():null;case "includes":return __has(o,args[0]);case "indexOf":for(var i=0;i<o.length;i++)if(__eq(o[i],args[0]))return i;return -1;case "map":return o.map(function(x){return args[0](x);});case "filter":return o.filter(function(x){return !!args[0](x);});}}
throw new Error("メソッド "+name+" はありません");}
const __B={
${builtinEntries}
};
`;
}


function collectUsedBuiltins(program: Program): Set<string> {
  const used = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node && typeof node === 'object') {
      const rec = node as Record<string, unknown>;
      if (rec.kind === 'ident' && typeof rec.name === 'string' && BUILTINS.has(rec.name)) used.add(rec.name);
      if (rec.kind === 'member' && typeof rec.name === 'string') {
        if (DISPATCHABLE.includes(rec.name)) used.add(rec.name);
        if (rec.name === 'length') used.add('len');
      }
      if (rec.kind === 'range') used.add('range');
      Object.values(rec).forEach(walk);
    }
  };
  walk(program.body);
  return used;
}

// The runtime prelude is written readably above but emitted compactly so
// compiled output stays within the v1 sandbox code-length limit (8000)
// for typical bots. String literals are preserved verbatim.
function compactPrelude(src: string): string {
  const parts = src.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part; // string literal
      return part
        .replace(/\s+/g, ' ')
        .replace(/ ?([{}();,:=<>+\-*/%!&|?[\].]) ?/g, '$1');
    })
    .join('')
    .trim();
}

export function generate(program: Program, stepLimit: number, maxCallDepth: number): string {
  let tempId = 0;
  const ind = (depth: number): string => '  '.repeat(depth);

  function expr(e: Expr): string {
    switch (e.kind) {
      case 'number':
        return String(e.value);
      case 'bool':
        return e.value ? 'true' : 'false';
      case 'null':
        return 'null';
      case 'string': {
        if (e.parts.length === 1 && typeof e.parts[0] === 'string') {
          return JSON.stringify(e.parts[0]);
        }
        const pieces = e.parts.map((p) =>
          typeof p === 'string' ? JSON.stringify(p) : `__s(${expr(p)})`,
        );
        return `(${pieces.join(' + ')})`;
      }
      case 'ident': {
        if (e.name === 'msg') return 'msg';
        if (e.name === 'reply') return '__rp';
        if (e.name === 'log') return '__lg';
        if (e.name === 'store') return '__so';
        if (BUILTINS.has(e.name)) return `__B.${e.name}`;
        return mangle(e.name);
      }
      case 'array':
        return `[${e.items.map(expr).join(', ')}]`;
      case 'map':
        return `__map([${e.entries
          .map((en) => `[${JSON.stringify(en.key)}, ${expr(en.value)}]`)
          .join(', ')}])`;
      case 'unary':
        if (e.op === '!') return `(!(${expr(e.expr)}))`;
        return `__no("-", 0, ${expr(e.expr)})`;
      case 'binary': {
        const l = expr(e.left);
        const r = expr(e.right);
        switch (e.op) {
          case '+':
            return `__add(${l}, ${r})`;
          case '-':
          case '*':
          case '/':
          case '%':
            return `__no(${JSON.stringify(e.op)}, ${l}, ${r})`;
          case '==':
            return `__eq(${l}, ${r})`;
          case '!=':
            return `(!__eq(${l}, ${r}))`;
          case 'in':
            return `__has(${r}, ${l})`;
          default:
            return `((${l}) ${e.op} (${r}))`;
        }
      }
      case 'range':
        return `__B.range(${expr(e.from)}, ${expr(e.to)})`;
      case 'member':
        return `__get(${expr(e.object)}, ${JSON.stringify(e.name)})`;
      case 'index':
        return `__get(${expr(e.object)}, ${expr(e.index)})`;
      case 'call': {
        const args = e.args.map(expr).join(', ');
        if (e.callee.kind === 'member') {
          return `__m(${expr(e.callee.object)}, ${JSON.stringify(e.callee.name)}, [${args}])`;
        }
        return `${expr(e.callee)}(${args})`;
      }
      case 'lambda': {
        const params = e.params.map(mangle).join(', ');
        if (e.exprBody) {
          return `((${params}) => { __en(); try { return ${expr(e.exprBody)}; } finally { __ex(); } })`;
        }
        const body = e.body.map((s) => stmt(s, 1)).join('\n');
        return `((${params}) => { __en(); try {\n${body}\n} finally { __ex(); } })`;
      }
    }
  }

  function block(stmts: Stmt[], depth: number): string {
    return stmts.map((s) => stmt(s, depth)).join('\n');
  }

  function stmt(s: Stmt, depth: number): string {
    const p = ind(depth);
    switch (s.kind) {
      case 'let':
        return `${p}${s.mutable ? 'let' : 'const'} ${mangle(s.name)} = ${s.value ? expr(s.value) : 'null'};`;
      case 'assign': {
        if (s.target.kind === 'ident') {
          const name = mangle(s.target.name);
          if (s.op === '=') return `${p}${name} = ${expr(s.value)};`;
          const op = s.op[0];
          const combined =
            op === '+' ? `__add(${name}, ${expr(s.value)})` : `__no(${JSON.stringify(op)}, ${name}, ${expr(s.value)})`;
          return `${p}${name} = ${combined};`;
        }
        const obj = s.target.kind === 'member' ? expr(s.target.object) : expr((s.target as Extract<Expr, { kind: 'index' }>).object);
        const key =
          s.target.kind === 'member'
            ? JSON.stringify(s.target.name)
            : expr((s.target as Extract<Expr, { kind: 'index' }>).index);
        if (s.op === '=') return `${p}__set(${obj}, ${key}, ${expr(s.value)});`;
        const op = s.op[0];
        const combined =
          op === '+'
            ? `__add(__get(__o, __k), ${expr(s.value)})`
            : `__no(${JSON.stringify(op)}, __get(__o, __k), ${expr(s.value)})`;
        return `${p}((__o, __k) => __set(__o, __k, ${combined}))(${obj}, ${key});`;
      }
      case 'expr':
        return `${p}${expr(s.expr)};`;
      case 'if': {
        let out = `${p}if (${expr(s.cond)}) {\n${block(s.then, depth + 1)}\n${p}}`;
        if (s.otherwise) {
          out += ` else {\n${block(s.otherwise, depth + 1)}\n${p}}`;
        }
        return out;
      }
      case 'while':
        return `${p}while (${expr(s.cond)}) { __st();\n${block(s.body, depth + 1)}\n${p}}`;
      case 'for':
        return `${p}for (const ${mangle(s.name)} of __it(${expr(s.iterable)})) { __st();\n${block(s.body, depth + 1)}\n${p}}`;
      case 'fn': {
        const params = s.params.map(mangle).join(', ');
        return `${p}function ${mangle(s.name)}(${params}) { __en(); try {\n${block(s.body, depth + 1)}\n${p}} finally { __ex(); } }`;
      }
      case 'return':
        return `${p}return${s.value ? ` ${expr(s.value)}` : ''};`;
      case 'break':
        return `${p}break;`;
      case 'continue':
        return `${p}continue;`;
      case 'try':
        return `${p}try {\n${block(s.body, depth + 1)}\n${p}} catch (__e) { const ${mangle(s.catchName)} = __e && __e.message ? String(__e.message) : __s(__e);\n${block(s.catchBody, depth + 1)}\n${p}}`;
      case 'throw':
        return `${p}throw new Error(__s(${expr(s.value)}));`;
      case 'onMessage':
        return `${p}{\n${block(s.body, depth + 1)}\n${p}}`;
      case 'onCommand': {
        const cmd = JSON.stringify(s.command);
        return [
          `${p}{ const __t = msg.text.trim();`,
          `${p}  if (__t === ${cmd} || __t.startsWith(${cmd} + " ")) {`,
          `${p}    const ${mangle('args')} = __t.slice(${s.command.length}).trim();`,
          block(s.body, depth + 2),
          `${p}  }`,
          `${p}}`,
        ].join('\n');
      }
      case 'match': {
        const tmp = `__m${tempId++}`;
        const lines = [`${p}{ const ${tmp} = ${expr(s.subject)};`];
        s.arms.forEach((arm, i) => {
          const cond = arm.pattern === null ? null : `__eq(${tmp}, ${expr(arm.pattern)})`;
          if (i === 0) {
            lines.push(cond === null ? `${p}  {` : `${p}  if (${cond}) {`);
          } else {
            lines.push(cond === null ? `${p}  else {` : `${p}  else if (${cond}) {`);
          }
          lines.push(block(arm.body, depth + 2));
          lines.push(`${p}  }`);
        });
        lines.push(`${p}}`);
        return lines.join('\n');
      }
      case 'block':
        return `${p}{\n${block(s.body, depth + 1)}\n${p}}`;
    }
  }

  return (
    '// WaseScript\n' +
    compactPrelude(runtimePrelude(stepLimit, maxCallDepth, collectUsedBuiltins(program))) +
    '\n' +
    block(program.body, 0) +
    '\n'
  );
}
