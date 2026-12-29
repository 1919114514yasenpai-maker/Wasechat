#!/usr/bin/env node
/**
 * Exports `selfbot-lang` from the monorepo single source of truth into a
 * completely standalone, zero-dependency repository ready to push to GitHub
 * or publish to npm / GitHub Packages.
 *
 * Usage:
 *   node scripts/export-selfbot-lang-repo.mjs
 *   node scripts/export-selfbot-lang-repo.mjs --out /tmp/selfbot-lang-repo
 *   node scripts/export-selfbot-lang-repo.mjs --out /tmp/selfbot-lang-repo --name @owner/selfbot-lang --repo owner/selfbot-lang
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = {
    outDir: path.join(ROOT_DIR, 'dist', 'selfbot-lang-repo'),
    packageName: process.env.SELFBOT_LANG_PACKAGE_NAME || 'selfbot-lang',
    version: process.env.SELFBOT_LANG_VERSION || '0.1.0',
    repoSlug: process.env.SELFBOT_LANG_MIRROR_REPO || '',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === '--out' && next) {
      args.outDir = path.resolve(next);
      i += 1;
    } else if (key === '--name' && next) {
      args.packageName = next.trim();
      i += 1;
    } else if (key === '--version' && next) {
      args.version = next.trim();
      i += 1;
    } else if (key === '--repo' && next) {
      args.repoSlug = next.trim();
      i += 1;
    } else if (key === '--help' || key === '-h') {
      console.log(
        'Usage: node scripts/export-selfbot-lang-repo.mjs [--out <dir>] [--name <pkg>] [--version <ver>] [--repo <owner/repo>]'
      );
      process.exit(0);
    }
  }
  return args;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeFile(filePath, content) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, content, 'utf8');
}

function copyIfExists(src, dest) {
  if (!fs.existsSync(src)) return false;
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
  return true;
}

function buildStandaloneCompilerTs(raw) {
  const importPattern = /import type \{ SelfBotCompileResult, SelfBotCompiler \} from '\.\.\/types\.js';/;
  if (!importPattern.test(raw)) {
    throw new Error('Expected SelfBotCompileResult/SelfBotCompiler import not found in src/lang/compiler.ts');
  }

  const inlineTypes = `export interface SelfBotDiagnostic {
  line: number;
  column: number;
  message: string;
}

export type SelfBotCompileResult =
  | {
      ok: true;
      target: 'js' | 'wasm';
      output: string | Uint8Array;
      diagnostics?: SelfBotDiagnostic[];
    }
  | {
      ok: false;
      diagnostics: SelfBotDiagnostic[];
    };

export interface SelfBotCompiler {
  id: string;
  label: string;
  compile(source: string): SelfBotCompileResult;
}`;

  return raw.replace(importPattern, inlineTypes);
}

function buildStandaloneIndexTs(raw) {
  const extraExport = `
export type {
  SelfBotDiagnostic,
  SelfBotCompileResult,
  SelfBotCompiler,
} from './compiler.js';
`;
  return `${raw.trimEnd()}\n${extraExport}`;
}

function buildStandaloneTestMjs(raw) {
  const oldImports = `import {
  BOTSCRIPT_HEADER_PREFIX,
  BOTSCRIPT_TEMPLATES,
  compileBotScriptToJs,
  createBotRunner,
  createBotScriptCompiler,
  createMockSelfBotContext,
  fromDiscordMessageLike,
  fromGenericWebhook,
  fromLineWebhookEvent,
  fromSlackEventLike,
  fromWaseChatContext,
  isBotScriptSource,
  parseBotScript,
  runBotScript,
  stripBotScriptHeader,
  withBotScriptHeader,
} from '../dist/index.js';
import * as langEntry from '../dist/lang/index.js';
import * as adaptersEntry from '../dist/lang/adapters.js';`;

  if (!raw.includes(oldImports)) {
    throw new Error('Unexpected import block in packages/wasechat-selfbot-sdk/tests/lang.test.mjs');
  }

  const newImports = `import {
  BOTSCRIPT_HEADER_PREFIX,
  BOTSCRIPT_TEMPLATES,
  compileBotScriptToJs,
  createBotRunner,
  createBotScriptCompiler,
  fromDiscordMessageLike,
  fromGenericWebhook,
  fromLineWebhookEvent,
  fromSlackEventLike,
  fromWaseChatContext,
  isBotScriptSource,
  parseBotScript,
  runBotScript,
  stripBotScriptHeader,
  withBotScriptHeader,
} from '../dist/index.js';
import * as langEntry from '../dist/index.js';
import * as adaptersEntry from '../dist/adapters.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function createMockSelfBotContext(options = {}) {
  let initial = {};
  try {
    const parsed = JSON.parse(options.stateJson ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (!FORBIDDEN_KEYS.has(k)) initial[k] = v;
      }
    }
  } catch {
    initial = {};
  }
  const safeInitial = JSON.stringify(initial);
  const storeObj = { ...initial };
  const replies = [];
  const logs = [];
  const roomId = String(options.roomId ?? 'dm_test');
  const roomType = options.roomType ?? (roomId.startsWith('pri_') ? 'private' : 'dm');

  const msg = Object.freeze({
    roomId,
    roomType,
    text: String(options.text ?? '').slice(0, 1000),
    userId: String(options.userId ?? 'test_user'),
    now: typeof options.now === 'number' && Number.isFinite(options.now) ? options.now : Date.now(),
  });

  const ctx = {
    reply(text) {
      if (replies.length >= 3) return;
      const body = String(text ?? '').slice(0, 400).trim();
      if (body) replies.push(body);
    },
    log(value) {
      if (logs.length >= 10) return;
      logs.push(String(value ?? '').slice(0, 160));
    },
    store: {
      get(key) {
        if (typeof key !== 'string') return undefined;
        return Object.prototype.hasOwnProperty.call(storeObj, key) ? storeObj[key] : undefined;
      },
      set(key, value) {
        if (typeof key !== 'string' || key.length > 48 || FORBIDDEN_KEYS.has(key)) return;
        storeObj[key] = value;
      },
      del(key) {
        if (typeof key !== 'string') return;
        delete storeObj[key];
      },
    },
  };

  return {
    msg,
    ctx,
    getResult(ok = true, error) {
      let stateJson = safeInitial;
      if (ok) {
        try {
          const s = JSON.stringify(storeObj);
          if (s.length <= 4096) stateJson = s;
        } catch {
          stateJson = safeInitial;
        }
      }
      return {
        ok,
        replies: [...replies],
        logs: [...logs],
        stateJson,
        ...(error !== undefined ? { error: String(error).slice(0, 240) } : {}),
      };
    },
  };
}`;

  return raw.replace(oldImports, newImports);
}

function buildPackageJson({ packageName, version, repoSlug }) {
  const pkg = {
    name: packageName,
    version,
    description:
      'Universal, zero-dependency programming language for bots across Discord, Slack, LINE, WaseChat, and webhooks (AST interpreter + sandbox JS compiler).',
    license: 'PolyForm-Noncommercial-1.0.0',
    type: 'module',
    sideEffects: false,
    main: './dist/index.js',
    types: './dist/index.d.ts',
    exports: {
      '.': {
        types: './dist/index.d.ts',
        import: './dist/index.js',
        default: './dist/index.js',
      },
      './adapters': {
        types: './dist/adapters.d.ts',
        import: './dist/adapters.js',
        default: './dist/adapters.js',
      },
      './package.json': './package.json',
    },
    files: ['dist', 'docs', 'README.md', 'LICENSE'],
    engines: {
      node: '>=22.0.0',
    },
    scripts: {
      clean: "node -e \"import('node:fs').then((fs)=>fs.rmSync('dist',{recursive:true,force:true}))\"",
      typecheck: 'tsc -p tsconfig.json --noEmit',
      build: 'npm run clean && tsc -p tsconfig.json',
      test: 'node --test tests/*.test.mjs',
      'pack:check': 'npm pack --dry-run',
      check: 'npm run typecheck && npm run build && npm test && npm run pack:check',
      prepublishOnly: 'npm run typecheck && npm run build && npm test',
      'publish:github': 'npm publish --registry=https://npm.pkg.github.com',
      'publish:npm': 'npm publish --registry=https://registry.npmjs.org --access public',
    },
    devDependencies: {
      typescript: '~5.8.3',
    },
    keywords: [
      'selfbot-lang',
      'bot',
      'dsl',
      'interpreter',
      'compiler',
      'discord',
      'slack',
      'line',
      'wasechat',
      'sandbox',
    ],
  };

  if (repoSlug) {
    pkg.repository = {
      type: 'git',
      url: `https://github.com/${repoSlug}.git`,
    };
    pkg.homepage = `https://github.com/${repoSlug}#readme`;
    pkg.bugs = {
      url: `https://github.com/${repoSlug}/issues`,
    };
  }

  return `${JSON.stringify(pkg, null, 2)}\n`;
}

function buildTsconfigJson() {
  return `${JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        lib: ['ES2022'],
        declaration: true,
        declarationMap: false,
        sourceMap: false,
        removeComments: false,
        strict: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
        noUncheckedIndexedAccess: true,
        noImplicitOverride: true,
        forceConsistentCasingInFileNames: true,
        skipLibCheck: true,
        isolatedModules: true,
        verbatimModuleSyntax: true,
        rootDir: 'src',
        outDir: 'dist',
      },
      include: ['src/**/*.ts'],
    },
    null,
    2
  )}\n`;
}

function buildReadme({ packageName, repoSlug }) {
  const installLine = repoSlug
    ? `npm install https://github.com/${repoSlug}/releases/latest/download/selfbot-lang.tgz`
    : `npm install ${packageName}`;

  return `# selfbot-lang

**Discord / Slack / LINE / WaseChat / 汎用 Webhook** のどこでも同じコードがそのまま動く、ゼロ依存の **汎用 × Bot 専用プログラミング言語** です。

- **ゼロ \`eval\` インタプリタ (\`runSelfBotLang\`)**: サーバー・Edge Worker・CSP 環境で安全に AST を直接解釈実行
- **サンドボックス JS コンパイラ (\`compileSelfBotLangToJs\`)**: 隔離 \`iframe\` 等で実行可能な JS コードへコンパイル
- **安全性組み込み**: 実行ステップ上限・再帰深さ制限・ReDoS 検証・\`__proto__\` / \`constructor\` / \`prototype\` 遮断
- **マルチプラットフォーム・アダプタ (\`./adapters\`)**: Discord / Slack / LINE / WaseChat / Generic Webhook 対応

仕様の詳細は [docs/selfbot-lang.md](docs/selfbot-lang.md) および [docs/selfbot-language-spec.md](docs/selfbot-language-spec.md) を参照してください。

## インストール

\`\`\`bash
${installLine}
\`\`\`

## クイックスタート

\`\`\`ts
import {
  createBotRunner,
  fromDiscordMessageLike,
  fromSlackEventLike,
  fromLineWebhookEvent,
  fromWaseChatContext,
} from '${packageName}';

const script = \`#!selfbot-lang
on command "roll" (args) {
  let expr = arg(0, "2d6")
  let d = roll(expr)
  reply "🎲 \${user.name} (\${platform}): \${d.total}"
}\`;

const runner = createBotRunner(script);

const discordRes = runner.run(fromDiscordMessageLike({
  channelId: '123',
  guildId: '456',
  content: '!roll 2d6',
  author: { id: 'u1', username: 'alice' },
}));

const slackRes = runner.run(fromSlackEventLike({
  type: 'message',
  text: '/roll 1d100',
  user: 'U1',
  channel: 'C1',
}));

const lineRes = runner.run(fromLineWebhookEvent({
  type: 'message',
  source: { type: 'group', userId: 'U9', groupId: 'G1' },
  message: { type: 'text', text: '!roll' },
}));

const waseRes = runner.run(fromWaseChatContext({
  roomId: 'dm_alice_bob',
  userId: 'alice',
  text: '!roll',
}));
\`\`\`

## 開発・検証

\`\`\`bash
npm install
npm run check
\`\`\`

## ライセンス

\`PolyForm-Noncommercial-1.0.0\`（[LICENSE](LICENSE) を参照）
`;
}

function buildCiWorkflow() {
  return `name: CI

on:
  push:
    branches: [main, master]
  pull_request:
    branches: [main, master]

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: npm install --no-audit --no-fund --ignore-scripts
      - run: npm run check
`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const langSrcDir = path.join(ROOT_DIR, 'packages', 'wasechat-selfbot-sdk', 'src', 'lang');
  const testSrcFile = path.join(ROOT_DIR, 'packages', 'wasechat-selfbot-sdk', 'tests', 'lang.test.mjs');
  const licenseSrcFile = path.join(ROOT_DIR, 'packages', 'wasechat-selfbot-sdk', 'LICENSE');
  const docsSrcDir = path.join(ROOT_DIR, 'docs');

  if (!fs.existsSync(langSrcDir)) {
    throw new Error(`Source directory not found: ${langSrcDir}`);
  }

  fs.rmSync(args.outDir, { recursive: true, force: true });
  ensureDir(path.join(args.outDir, 'src'));
  ensureDir(path.join(args.outDir, 'tests'));
  ensureDir(path.join(args.outDir, 'docs'));

  const entries = fs.readdirSync(langSrcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const srcPath = path.join(langSrcDir, entry.name);
    const destPath = path.join(args.outDir, 'src', entry.name);
    if (entry.name === 'compiler.ts') {
      const raw = fs.readFileSync(srcPath, 'utf8');
      writeFile(destPath, buildStandaloneCompilerTs(raw));
    } else if (entry.name === 'index.ts') {
      const raw = fs.readFileSync(srcPath, 'utf8');
      writeFile(destPath, buildStandaloneIndexTs(raw));
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }

  const rawTest = fs.readFileSync(testSrcFile, 'utf8');
  writeFile(path.join(args.outDir, 'tests', 'lang.test.mjs'), buildStandaloneTestMjs(rawTest));

  writeFile(path.join(args.outDir, 'package.json'), buildPackageJson(args));
  writeFile(path.join(args.outDir, 'tsconfig.json'), buildTsconfigJson());
  writeFile(path.join(args.outDir, '.gitignore'), 'node_modules/\ndist/\n*.tgz\n.DS_Store\n');
  writeFile(path.join(args.outDir, 'README.md'), buildReadme(args));
  writeFile(path.join(args.outDir, '.github', 'workflows', 'ci.yml'), buildCiWorkflow());

  copyIfExists(licenseSrcFile, path.join(args.outDir, 'LICENSE'));
  copyIfExists(path.join(docsSrcDir, 'selfbot-lang.md'), path.join(args.outDir, 'docs', 'selfbot-lang.md'));
  copyIfExists(
    path.join(docsSrcDir, 'selfbot-language-spec.md'),
    path.join(args.outDir, 'docs', 'selfbot-language-spec.md')
  );

  console.log(`Exported standalone selfbot-lang repository to: ${args.outDir}`);
}

main();
