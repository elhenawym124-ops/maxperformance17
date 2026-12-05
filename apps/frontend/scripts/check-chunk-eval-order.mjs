/**
 * Chunk evaluation-order guard.
 *
 * Route chunks import each other (admin -> super-admin -> marketplace -> admin),
 * so depending on which page loads first, a chunk's top-level code can run
 * BEFORE the body of a chunk it imports from. Reading an imported const / let /
 * class there throws at runtime ("Cannot access 'x' before initialization") and
 * every chunk on the evaluation stack is dead: on 2026-12-05 one such read in
 * route-marketplace showed the "تم تحديث النظام" fallback on 81 routes while
 * the build, lint and entry-chunk gates all stayed green.
 *
 * ES modules make this checkable: a dependency's body always runs before the
 * dependent's, except dependencies already on the evaluation stack (a cycle).
 * The scan below replays that order for the entry graph and then for every
 * lazily loaded root, and reports each module-top-level read of a binding whose
 * owning chunk is still pending at that moment. A hoisted function declaration
 * is safe to reference there, so only calling one is reported, as a warning.
 *
 * Wired into `vite build` by vite.config.ts (a finding fails the build before
 * anything reaches the server) and runnable by hand against a built dist:
 *
 *   node scripts/check-chunk-eval-order.mjs [distDir]
 *
 * Because vite.config.ts imports this file, it must not start with a shebang:
 * the config bundler would place it mid-file and fail to parse its own output.
 *
 * Exit codes: 0 clean, 1 unsafe reads found, 2 build could not be read.
 * CHUNK_GUARD_TYPESCRIPT=/path/to/typescript/lib/typescript.js selects a
 * TypeScript install when apps/frontend/node_modules is not available.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TAG = "[chunk-eval-order-guard]";

// Rollup emits static imports as `import{a as b,c}from"./x.js";` and esbuild
// keeps that shape. One alternation keeps them in textual order, which is the
// order a browser evaluates them in.
const IMPORT_RE =
  /\bimport\s*(?:\{([^}]*)\}\s*from\s*["']([^"']+)["']|\*\s*as\s*([A-Za-z0-9_$]+)\s*from\s*["']([^"']+)["']|["']([^"']+)["'])/g;

const loadTypeScript = async () => {
  const override = process.env.CHUNK_GUARD_TYPESCRIPT;
  const module = await import(override ? pathToFileURL(override).href : "typescript");
  return module.default;
};

const parseImports = (code) => {
  const imports = [];
  const aliases = [];
  const namespaces = [];
  for (const match of code.matchAll(IMPORT_RE)) {
    const [, specs, namedFrom, namespaceLocal, namespaceFrom, bareFrom] = match;
    if (bareFrom) {
      imports.push(bareFrom);
      continue;
    }
    const from = namedFrom || namespaceFrom;
    imports.push(from);
    if (namespaceLocal) {
      namespaces.push({ from, local: namespaceLocal, exported: "*" });
      continue;
    }
    for (const spec of specs.split(",")) {
      const parts = spec.trim().split(/\s+as\s+/);
      if (!parts[0]) continue;
      aliases.push({ from, exported: parts[0].trim(), local: (parts[1] || parts[0]).trim() });
    }
  }
  return { imports, aliases, namespaces };
};

// What the top level of one chunk reads, plus the facts needed to say whether a
// read binding is initialized by then. Everything inside a function body is
// skipped because it only runs when something calls it; an immediately invoked
// function literal runs right where it stands and is followed.
const analyze = (ts, code) => {
  const K = ts.SyntaxKind;
  const functionKinds = new Set([
    K.FunctionDeclaration,
    K.FunctionExpression,
    K.ArrowFunction,
    K.MethodDeclaration,
    K.Constructor,
    K.GetAccessor,
    K.SetAccessor,
  ]);
  const isFunction = (node) => functionKinds.has(node.kind);
  const wrapperKinds = new Set([
    K.ParenthesizedExpression,
    K.AsExpression,
    K.NonNullExpression,
    K.TypeAssertionExpression,
    K.SatisfiesExpression,
  ]);
  const unwrap = (node) => {
    while (node && wrapperKinds.has(node.kind)) {
      node = node.expression;
    }
    return node;
  };
  const refs = new Set();
  const calls = new Set();
  const declKinds = new Map();
  const exportLocals = new Map();
  const imported = new Map();
  const sourceFile = ts.createSourceFile("chunk.js", code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);

  const addPattern = (name, kind) => {
    if (!name) return;
    if (name.kind === K.Identifier) {
      declKinds.set(name.text, kind);
      return;
    }
    for (const element of name.elements || []) {
      if (element.kind !== K.OmittedExpression) addPattern(element.name, kind);
    }
  };

  const visit = (node) => {
    if (!node) return;
    if (isFunction(node)) {
      // Only a computed method key is evaluated while the class is defined.
      if (node.name && node.name.kind === K.ComputedPropertyName) visit(node.name.expression);
      return;
    }
    switch (node.kind) {
      case K.Identifier:
        refs.add(node.text);
        return;
      case K.PropertyAccessExpression:
        visit(node.expression);
        return;
      case K.PropertyAssignment:
        visit(node.initializer);
        return;
      case K.ShorthandPropertyAssignment:
        refs.add(node.name.text);
        return;
      case K.CallExpression:
      case K.NewExpression: {
        const callee = unwrap(node.expression);
        if (isFunction(callee)) visit(callee.body);
        else visit(node.expression);
        if (callee.kind === K.Identifier) calls.add(callee.text);
        if (callee.kind === K.PropertyAccessExpression && callee.expression.kind === K.Identifier) {
          calls.add(callee.expression.text);
        }
        for (const argument of node.arguments || []) visit(argument);
        return;
      }
      case K.ClassDeclaration:
      case K.ClassExpression: {
        for (const clause of node.heritageClauses || []) visit(clause.expression);
        for (const member of node.members) {
          if (member.name && member.name.kind === K.ComputedPropertyName) visit(member.name.expression);
          const isStatic = (ts.getModifiers(member) || []).some((modifier) => modifier.kind === K.StaticKeyword);
          if (member.kind === K.ClassStaticBlockDeclaration) {
            for (const statement of member.body.statements) visit(statement);
          } else if (member.kind === K.PropertyDeclaration && isStatic) {
            visit(member.initializer);
          }
        }
        return;
      }
      default:
        ts.forEachChild(node, visit);
    }
  };

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      const from = statement.moduleSpecifier.text;
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) {
          imported.set(element.name.text, { from, exported: (element.propertyName || element.name).text });
        }
      } else if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
        imported.set(clause.namedBindings.name.text, { from, exported: "*" });
      } else if (clause?.name) {
        imported.set(clause.name.text, { from, exported: "default" });
      }
      continue;
    }
    if (ts.isExportDeclaration(statement)) {
      const namedExports = statement.exportClause;
      if (namedExports && ts.isNamedExports(namedExports)) {
        for (const element of namedExports.elements) {
          // `export{local as exported}`: propertyName is the local name.
          exportLocals.set(element.name.text, (element.propertyName || element.name).text);
        }
      }
      continue;
    }
    if (ts.isVariableStatement(statement)) {
      const flags = statement.declarationList.flags;
      const kind = flags & (ts.NodeFlags.Const | ts.NodeFlags.Let) ? "tdz" : "var";
      for (const declaration of statement.declarationList.declarations) {
        addPattern(declaration.name, kind);
        visit(declaration.initializer);
      }
      continue;
    }
    if (ts.isFunctionDeclaration(statement)) {
      if (statement.name) declKinds.set(statement.name.text, "function");
      continue;
    }
    if (ts.isClassDeclaration(statement) && statement.name) declKinds.set(statement.name.text, "class");
    visit(statement);
  }
  return { refs, calls, declKinds, exportLocals, imported };
};

/**
 * Replay module evaluation for the entry graph and then for every lazily loaded root.
 *
 * @param {Record<string, { code: string, isEntry?: boolean }>} chunks keyed by file name
 * @returns {Promise<{ fileCount: number, rootCount: number, hazards: object[], warnings: object[] }>}
 */
export async function scanChunkGraph(chunks) {
  const ts = await loadTypeScript();
  const files = Object.keys(chunks);
  const parsed = new Map();
  const analyzed = new Map();
  const edgeCache = new Map();

  const resolve = (file, specifier) =>
    /^\.{1,2}\//.test(specifier)
      ? path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier))
      : null;
  const importsOf = (file) => {
    if (!parsed.has(file)) parsed.set(file, parseImports(chunks[file].code));
    return parsed.get(file);
  };
  // Static dependencies and imported bindings, with specifiers resolved to
  // chunk file names. Targets that are not chunks in this bundle are dropped.
  const graphOf = (file) => {
    if (!edgeCache.has(file)) {
      const { imports, aliases, namespaces } = importsOf(file);
      const toChunk = (specifier) => {
        const target = resolve(file, specifier);
        return target && chunks[target] ? target : null;
      };
      edgeCache.set(file, {
        dependencies: imports.map(toChunk).filter(Boolean),
        bindings: [...aliases, ...namespaces]
          .map((alias) => ({ ...alias, from: toChunk(alias.from) }))
          .filter((alias) => alias.from),
      });
    }
    return edgeCache.get(file);
  };
  const analyzeChunk = (file) => {
    if (!analyzed.has(file)) analyzed.set(file, analyze(ts, chunks[file].code));
    return analyzed.get(file);
  };

  // Follows re-exports to the chunk that really declares the binding.
  const resolveBinding = (file, exported, seen = new Set()) => {
    const key = `${file}|${exported}`;
    if (seen.has(key)) return { kind: "unknown", file, local: exported };
    seen.add(key);
    const info = analyzeChunk(file);
    const local = info.exportLocals.get(exported);
    if (!local) return { kind: "unknown", file, local: exported };
    const declared = info.declKinds.get(local);
    if (declared) return { kind: declared, file, local };
    const reexport = info.imported.get(local);
    if (!reexport || reexport.exported === "*") return { kind: "unknown", file, local };
    const target = resolve(file, reexport.from);
    return target && chunks[target]
      ? resolveBinding(target, reexport.exported, seen)
      : { kind: "unknown", file, local };
  };

  // The entry graph is evaluated while the app boots, before any lazy load.
  const boot = new Set();
  const markBoot = (file) => {
    if (boot.has(file)) return;
    boot.add(file);
    for (const dependency of graphOf(file).dependencies) markBoot(dependency);
  };
  for (const file of files) if (chunks[file].isEntry) markBoot(file);

  const hazards = [];
  const warnings = [];
  const hazardIndex = new Map();
  const warningIndex = new Set();

  for (const root of files) {
    if (boot.has(root)) continue;
    const state = new Map();
    for (const file of boot) state.set(file, "done");
    const stack = [];
    const visit = (file) => {
      if (state.has(file)) return;
      state.set(file, "pending");
      stack.push(file);
      for (const dependency of graphOf(file).dependencies) visit(dependency);

      // This chunk's body runs now; every chunk still on the stack is uninitialized.
      const pending = graphOf(file).bindings.filter((alias) => state.get(alias.from) === "pending");
      if (pending.length === 0) {
        stack.pop();
        state.set(file, "done");
        return;
      }
      const info = analyzeChunk(file);
      for (const alias of pending) {
        if (!info.refs.has(alias.local)) continue;
        // The import regexes also see string contents; only a real import declaration counts.
        const real = info.imported.get(alias.local);
        if (!real || resolve(file, real.from) !== alias.from) continue;
        const binding =
          alias.exported === "*"
            ? { kind: "namespace", file: alias.from, local: alias.local }
            : resolveBinding(alias.from, alias.exported);
        const finding = {
          file,
          from: alias.from,
          exported: alias.exported,
          local: alias.local,
          kind: binding.kind,
          ownerFile: binding.file,
          ownerLocal: binding.local,
          roots: [],
          chain: stack.slice(stack.indexOf(alias.from)),
        };
        if (binding.kind === "function") {
          // Hoisted, so the reference itself is fine; its body may still touch
          // top-level constants of a chunk that has not run.
          if (!info.calls.has(alias.local)) continue;
          const id = `call|${file}|${alias.from}|${alias.exported}`;
          if (!warningIndex.has(id)) {
            warningIndex.add(id);
            warnings.push(finding);
          }
          continue;
        }
        const id = `${file}|${alias.from}|${alias.exported}`;
        const known = hazardIndex.get(id);
        if (known) known.roots.push(root);
        else {
          finding.roots.push(root);
          hazardIndex.set(id, finding);
          hazards.push(finding);
        }
      }
      stack.pop();
      state.set(file, "done");
    };
    visit(root);
  }

  return {
    fileCount: files.length,
    rootCount: files.length - boot.size,
    hazards,
    warnings,
  };
}

const KIND_TEXT = {
  tdz: "an uninitialized const/let/class",
  var: "a var that is still undefined",
  namespace: "a namespace whose chunk has not run",
  unknown: "a binding whose chunk has not initialized it",
};

const listFiles = (files, limit = 3) => {
  const shown = files.slice(0, limit).join(", ");
  return files.length > limit ? `${shown}, +${files.length - limit} more` : shown;
};

/**
 * @param {object} hazard
 * @param {{ readable?: (file: string, from: string, exported: string) => string | null | undefined,
 *           declaredAs?: (file: string, exported: string) => string | null | undefined,
 *           modules?: (file: string) => Record<string, { renderedExports?: string[] }> }} [names]
 *   Supplied by the Vite plugin: `readable` is the local alias a chunk used for
 *   `exported` before minification, `declaredAs` the pre-minification name in
 *   the chunk that declares the binding.
 */
export function describeFinding(hazard, names = {}) {
  const { file, from, exported, local, kind, ownerFile = from, roots, chain } = hazard;
  const alias = names.readable?.(file, from, exported) || local;
  const owner = names.declaredAs?.(ownerFile, exported)?.replace(/\$\d+$/, "");
  const ownerModules = owner
    ? Object.entries(names.modules?.(ownerFile) || {})
        .filter(([, info]) => (info.renderedExports || []).includes(owner))
        .map(([id]) => id.replace(/\\/g, "/").replace(/^.*?\/src\//, "src/"))
    : [];
  const binding = ownerModules.length
    ? `${owner} declared in ${ownerModules.join(", ")}`
    : `export "${exported}" of ${ownerFile}`;
  // Pages that merely lead into the cycle explain the failure better than its own members.
  const ordered = [...roots].sort((a, b) => Number(chain.includes(a)) - Number(chain.includes(b)));
  const order = chain[0] === ordered[0] ? chain : [ordered[0], ...chain];
  return [
    `- ${file}: module top level reads ${alias} (${binding}), which is ${KIND_TEXT[kind]} while ${from} has not been evaluated.`,
    `  Affected: ${roots.length} lazy chunk(s), e.g. ${listFiles(ordered)}.`,
    `  Evaluation order on the first one: ${order.join(" > ")}`,
    "  Fix: give that module an explicit neutral home in build.rollupOptions.output.manualChunks (e.g. 'app-shared-core'), or stop reading it at module top level.",
  ].join("\n");
}

/**
 * Vite plugin: replays chunk evaluation on the finished bundle and fails the
 * build when a route can read a binding before its chunk initializes.
 */
export function chunkEvalOrderGuard() {
  // Shortened export names ("C") and minified locals ("o") only exist in the
  // final output, and chunk file names are still hash placeholders in
  // renderChunk. So each chunk's readable import aliases and export list are
  // kept from renderChunk, keyed by the modules the chunk contains, and joined
  // back in generateBundle by final file name.
  const preMinifier = new Map();
  const signatureOf = (ids) => [...ids].sort().join("\n");
  return {
    name: "maxp:chunk-eval-order-guard",
    apply: "build",
    renderChunk(code, chunk) {
      const exportedLocals = new Map();
      for (const match of code.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
        for (const spec of match[1].split(",")) {
          const parts = spec.trim().split(/\s+as\s+/);
          if (parts[0]) exportedLocals.set((parts[1] || parts[0]).trim(), parts[0].trim());
        }
      }
      preMinifier.set(signatureOf(chunk.moduleIds), {
        imports: chunk.imports,
        aliases: parseImports(code).aliases,
        exportedLocals,
      });
      return null;
    },
    async generateBundle(_options, bundle) {
      const chunks = {};
      for (const [file, info] of Object.entries(bundle)) {
        if (info.type === "chunk") chunks[file] = { code: info.code, isEntry: info.isEntry };
      }
      let result;
      try {
        result = await scanChunkGraph(chunks);
      } catch (error) {
        // A broken guard must not be able to block deploys on its own.
        this.warn(`${TAG} could not analyze the bundle: ${error.message}`);
        return;
      }
      const recordOf = (file) => preMinifier.get(signatureOf(Object.keys(bundle[file]?.modules || {})));
      const names = {
        readable: (file, from, exported) => {
          const record = recordOf(file);
          for (let i = 0; record && i < record.imports.length; i += 1) {
            // chunk.imports holds the same imports in the same order before and after hashing.
            if (path.posix.basename(bundle[file].imports[i]) !== path.posix.basename(from)) continue;
            const hit = record.aliases.find(
              (alias) =>
                path.posix.basename(alias.from) === path.posix.basename(record.imports[i]) &&
                alias.exported === exported,
            );
            if (hit) return hit.local;
          }
          return null;
        },
        declaredAs: (file, exported) => recordOf(file)?.exportedLocals.get(exported) ?? null,
        modules: (file) => bundle[file]?.modules,
      };
      for (const warning of result.warnings) {
        this.warn(`${TAG} a module top level calls into a chunk that may not have run:\n${describeFinding(warning, names)}`);
      }
      if (result.hazards.length === 0) {
        this.info(`${TAG} OK: ${result.rootCount} lazy chunks replayed, no unsafe top-level read.`);
        return;
      }
      this.error(
        [
          "a chunk reads a binding at module top level before its chunk is initialized. This ships as \"Cannot access 'x' before initialization\" on every affected route:",
          ...result.hazards.map((hazard) => describeFinding(hazard, names)),
        ].join("\n"),
      );
    },
  };
}

// Standalone: audit an already built dist. Only chunks reachable from the HTML
// entry are scanned, so files left behind by older builds are ignored.
const readDist = (distDir) => {
  const html = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
  const entries = [...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+\.js)"/g)].map((match) =>
    match[1].replace(/^\.?\//, ""),
  );
  if (entries.length === 0) throw new Error(`no module entry script in ${path.join(distDir, "index.html")}`);
  const chunks = {};
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop();
    if (chunks[file]) continue;
    chunks[file] = { code: fs.readFileSync(path.join(distDir, file), "utf8"), isEntry: entries.includes(file) };
    for (const match of chunks[file].code.matchAll(/["']\.\/([A-Za-z0-9_.-]+\.js)["']/g)) {
      const target = path.posix.join(path.posix.dirname(file), match[1]);
      if (!chunks[target] && fs.existsSync(path.join(distDir, target))) queue.push(target);
    }
  }
  return chunks;
};

const isDirectRun = () => {
  if (!process.argv[1]) return false;
  const normalize = (value) => (process.platform === "win32" ? value.toLowerCase() : value);
  return normalize(path.resolve(process.argv[1])) === normalize(fileURLToPath(import.meta.url));
};

if (isDirectRun()) {
  try {
    const distDir = process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
    const result = await scanChunkGraph(readDist(distDir));
    if (result.hazards.length === 0) {
      console.log(`${TAG} OK: ${result.fileCount} chunks, ${result.rootCount} lazy roots replayed, no unsafe top-level read.`);
    } else {
      console.error(`${TAG} ${result.hazards.length} unsafe top-level read(s) in ${distDir}:`);
      for (const hazard of result.hazards) console.error(describeFinding(hazard));
    }
    for (const warning of result.warnings) {
      console.warn(`${TAG} a module top level calls into a chunk that may not have run:\n${describeFinding(warning)}`);
    }
    process.exitCode = result.hazards.length === 0 ? 0 : 1;
  } catch (error) {
    console.error(`${TAG} ${error.message}`);
    process.exitCode = 2;
  }
}
