/**
 * Repository-wide enforcement and detector self-tests for the 8 plugin rules (Issue #313).
 * Uses Node 22 built-ins only; Python files are parsed with python3 ast.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGINS_DIR = path.join(REPO_ROOT, 'plugins');

const JS_EXTENSIONS = new Set(['.js', '.mjs', '.cjs']);
const SCRIPT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.py', '.sh']);
const TRAP_BINARIES = [
  'aws',
  'gcloud',
  'az',
  'gh',
  'op',
  'vault',
  'curl',
  'wget',
  'drata',
  'testssl.sh',
  'oscal-cli',
];

const REGEX_PREFIX_KEYWORDS = new Set([
  'return',
  'throw',
  'case',
  'default',
  'delete',
  'void',
  'typeof',
  'await',
  'yield',
  'in',
  'instanceof',
  'new',
  'of',
  'else',
  'do',
  'export',
]);

const REGEX_PREFIX_PUNCT = new Set([
  '(',
  '[',
  '{',
  '}',
  ',',
  ';',
  ':',
  '?',
  '=',
  '===',
  '!==',
  '==',
  '!=',
  '<=',
  '>=',
  '=>',
  '&&',
  '||',
  '??',
  '!',
  '~',
  '&',
  '|',
  '^',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
  '<<',
  '>>',
  '>>>',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
  '&&=',
  '||=',
  '??=',
  '...',
  '?.',
]);

const TAINTED_JS_SEEDS = new Set(['__dirname', '__filename', 'CLAUDE_PLUGIN_ROOT']);
const TAINTED_SHELL_SEEDS = new Set(['CLAUDE_PLUGIN_ROOT', 'BASH_SOURCE', '0']);
const USER_CONFIG_SHELL_VARS = new Set([
  'HOME',
  'CLAUDE_GRC_CONFIG_DIR',
  'XDG_CONFIG_HOME',
  'XDG_CACHE_HOME',
]);

const JS_WRITE_SINGLE_TARGET = new Set([
  'writeFile',
  'writeFileSync',
  'appendFile',
  'appendFileSync',
  'createWriteStream',
  'mkdir',
  'mkdirSync',
  'rm',
  'rmSync',
  'unlink',
  'unlinkSync',
]);
const JS_WRITE_BOTH_TARGETS = new Set(['rename', 'renameSync']);
const JS_WRITE_DEST_TARGET = new Set(['copyFile', 'copyFileSync', 'cp', 'cpSync']);

const REPO_SCRIPT_PATH_RE = /(?:^|[\s"'`=:(])(?:\.\/|\.grc\/)?plugins\/(?:[A-Za-z0-9._<>-]+\/){1,3}(?:scripts|hooks)(?:\/[^\s"'`)]*)?/g;
const UNESCAPED_DOLLAR_DIGIT_RE = /(?:^|[^\\])(?:\\\\)*\$\d/;

const PYTHON_AST_INSPECTOR = String.raw`
import ast
import json
import os
import sys

WRITE_FLAGS = ("w", "a", "x", "+")
OS_WRITE_ATTRS = {"O_WRONLY", "O_RDWR", "O_CREAT", "O_APPEND", "O_TRUNC"}
PATH_WRITE_METHODS = {"write_text", "write_bytes", "mkdir", "touch", "unlink", "rmdir"}
PATH_RENAME_METHODS = {"rename", "replace"}
OS_SINGLE_WRITE_FUNCS = {"makedirs", "mkdir", "remove", "unlink", "rmdir"}
OS_PAIR_WRITE_FUNCS = {"rename", "replace"}
SHUTIL_COPY_DEST_FUNCS = {"copy", "copy2", "copyfile", "copytree"}


def is_tainted(node, tainted):
    if node is None:
        return False
    for sub in ast.walk(node):
        if isinstance(sub, ast.Name) and sub.id in tainted:
            return True
        if isinstance(sub, ast.Constant) and sub.value == "CLAUDE_PLUGIN_ROOT":
            return True
    return False


def get_const_str(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    return None


def get_kwarg(call, name):
    for kw in call.keywords:
        if kw.arg == name:
            return kw.value
    return None


def get_arg(call, idx, name=None):
    if idx < len(call.args):
        return call.args[idx]
    if name is not None:
        return get_kwarg(call, name)
    return None


def expr_has_os_write_flag(node):
    if node is None:
        return False
    for sub in ast.walk(node):
        if isinstance(sub, ast.Attribute) and sub.attr in OS_WRITE_ATTRS:
            return True
        if isinstance(sub, ast.Name) and sub.id in OS_WRITE_ATTRS:
            return True
    return False


def bind_targets(target, tainted):
    if isinstance(target, ast.Name):
        tainted.add(target.id)
    elif isinstance(target, (ast.Tuple, ast.List)):
        for elt in target.elts:
            bind_targets(elt, tainted)


def check_write_call(call, tainted, violations, rel_path):
    func = call.func
    if isinstance(func, ast.Name):
        fname = func.id
        if fname == "open":
            target = get_arg(call, 0, "file")
            mode_node = get_arg(call, 1, "mode")
            mode = get_const_str(mode_node) if mode_node is not None else "r"
            if mode is not None and any(ch in mode for ch in WRITE_FLAGS) and is_tainted(target, tainted):
                violations.append({"file": rel_path, "line": call.lineno, "call": "open"})
        elif fname == "ZipFile":
            target = get_arg(call, 0, "file")
            mode_node = get_arg(call, 1, "mode")
            mode = get_const_str(mode_node) if mode_node is not None else "r"
            if mode is not None and any(ch in mode for ch in ("w", "a", "x")) and is_tainted(target, tainted):
                violations.append({"file": rel_path, "line": call.lineno, "call": "ZipFile"})
        elif fname in OS_SINGLE_WRITE_FUNCS:
            target = get_arg(call, 0, "path") or get_arg(call, 0, "name")
            if is_tainted(target, tainted):
                violations.append({"file": rel_path, "line": call.lineno, "call": fname})
        elif fname in SHUTIL_COPY_DEST_FUNCS:
            dst = get_arg(call, 1, "dst")
            if is_tainted(dst, tainted):
                violations.append({"file": rel_path, "line": call.lineno, "call": fname})
        elif fname == "rmtree":
            target = get_arg(call, 0, "path")
            if is_tainted(target, tainted):
                violations.append({"file": rel_path, "line": call.lineno, "call": "rmtree"})
    elif isinstance(func, ast.Attribute):
        attr = func.attr
        owner = func.value
        if isinstance(owner, ast.Name) and owner.id == "io" and attr == "open":
            target = get_arg(call, 0, "file")
            mode_node = get_arg(call, 1, "mode")
            mode = get_const_str(mode_node) if mode_node is not None else "r"
            if mode is not None and any(ch in mode for ch in WRITE_FLAGS) and is_tainted(target, tainted):
                violations.append({"file": rel_path, "line": call.lineno, "call": "io.open"})
        elif isinstance(owner, ast.Name) and owner.id == "os":
            if attr == "open":
                target = get_arg(call, 0, "path")
                flags_node = get_arg(call, 1, "flags")
                if expr_has_os_write_flag(flags_node) and is_tainted(target, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": "os.open"})
            elif attr in OS_SINGLE_WRITE_FUNCS:
                target = get_arg(call, 0, "path") or get_arg(call, 0, "name")
                if is_tainted(target, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": f"os.{attr}"})
            elif attr in OS_PAIR_WRITE_FUNCS:
                src = get_arg(call, 0, "src")
                dst = get_arg(call, 1, "dst")
                if is_tainted(src, tainted) or is_tainted(dst, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": f"os.{attr}"})
        elif isinstance(owner, ast.Name) and owner.id == "zipfile" and attr == "ZipFile":
            target = get_arg(call, 0, "file")
            mode_node = get_arg(call, 1, "mode")
            mode = get_const_str(mode_node) if mode_node is not None else "r"
            if mode is not None and any(ch in mode for ch in ("w", "a", "x")) and is_tainted(target, tainted):
                violations.append({"file": rel_path, "line": call.lineno, "call": "zipfile.ZipFile"})
        elif isinstance(owner, ast.Name) and owner.id == "shutil":
            if attr in SHUTIL_COPY_DEST_FUNCS:
                dst = get_arg(call, 1, "dst")
                if is_tainted(dst, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": f"shutil.{attr}"})
            elif attr == "move":
                src = get_arg(call, 0, "src")
                dst = get_arg(call, 1, "dst")
                if is_tainted(src, tainted) or is_tainted(dst, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": "shutil.move"})
            elif attr == "rmtree":
                target = get_arg(call, 0, "path")
                if is_tainted(target, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": "shutil.rmtree"})
            elif attr == "make_archive":
                target = get_arg(call, 0, "base_name")
                if is_tainted(target, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": "shutil.make_archive"})
            elif attr == "unpack_archive":
                target = get_arg(call, 1, "extract_dir")
                if is_tainted(target, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": "shutil.unpack_archive"})
        else:
            if attr == "open" and not (isinstance(owner, ast.Name) and owner.id in {"zipfile", "tarfile", "codecs"}):
                mode_node = get_arg(call, 0, "mode")
                mode = get_const_str(mode_node) if mode_node is not None else "r"
                if mode is not None and any(ch in mode for ch in WRITE_FLAGS) and is_tainted(owner, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": "Path.open"})
            elif attr in PATH_WRITE_METHODS and is_tainted(owner, tainted):
                violations.append({"file": rel_path, "line": call.lineno, "call": f"Path.{attr}"})
            elif attr in PATH_RENAME_METHODS:
                target = get_arg(call, 0, "target")
                if is_tainted(owner, tainted) or is_tainted(target, tainted):
                    violations.append({"file": rel_path, "line": call.lineno, "call": f"Path.{attr}"})


def walk_exprs_only(node):
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        return
    yield node
    for field, value in ast.iter_fields(node):
        if field in ("body", "orelse", "finalbody", "handlers", "cases"):
            continue
        if isinstance(value, ast.AST):
            yield from walk_exprs_only(value)
        elif isinstance(value, list):
            for item in value:
                if isinstance(item, ast.AST):
                    yield from walk_exprs_only(item)


def scan_stmts_taint(stmts, tainted, violations, rel_path):
    for stmt in stmts:
        if isinstance(stmt, ast.Assign):
            if is_tainted(stmt.value, tainted):
                for tgt in stmt.targets:
                    bind_targets(tgt, tainted)
        elif isinstance(stmt, ast.AnnAssign) and stmt.value is not None:
            if is_tainted(stmt.value, tainted):
                bind_targets(stmt.target, tainted)
        elif isinstance(stmt, ast.AugAssign):
            if is_tainted(stmt.value, tainted):
                bind_targets(stmt.target, tainted)
        elif isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
            local_tainted = set(tainted)
            for arg in (
                list(stmt.args.posonlyargs)
                + list(stmt.args.args)
                + list(stmt.args.kwonlyargs)
                + ([stmt.args.vararg] if stmt.args.vararg else [])
                + ([stmt.args.kwarg] if stmt.args.kwarg else [])
            ):
                local_tainted.discard(arg.arg)
            scan_stmts_taint(stmt.body, local_tainted, violations, rel_path)
            continue
        elif isinstance(stmt, ast.ClassDef):
            scan_stmts_taint(stmt.body, set(tainted), violations, rel_path)
            continue

        for node in walk_exprs_only(stmt):
            if isinstance(node, ast.NamedExpr) and is_tainted(node.value, tainted):
                bind_targets(node.target, tainted)
            if isinstance(node, ast.Call):
                check_write_call(node, tainted, violations, rel_path)

        for field in ("body", "orelse", "finalbody"):
            sub = getattr(stmt, field, None)
            if isinstance(sub, list):
                scan_stmts_taint(sub, tainted, violations, rel_path)
        for handler in getattr(stmt, "handlers", []):
            scan_stmts_taint(handler.body, tainted, violations, rel_path)
        for case in getattr(stmt, "cases", []):
            scan_stmts_taint(case.body, tainted, violations, rel_path)


def resolve_local_module(base_dirs, mod_parts, plugin_real):
    for base in base_dirs:
        candidate_py = os.path.join(base, *mod_parts) + ".py"
        candidate_pkg = os.path.join(base, *mod_parts, "__init__.py")
        for cand in (candidate_py, candidate_pkg):
            if os.path.isfile(cand):
                cand_real = os.path.realpath(cand)
                if cand_real.startswith(plugin_real + os.sep):
                    return cand_real
    return None


def main():
    payload = json.load(sys.stdin)
    plugin_root = payload["pluginRoot"]
    plugin_real = os.path.realpath(plugin_root)
    stdlib = sys.stdlib_module_names
    import_violations = []
    write_violations = []
    imported_files = []

    for file_path in payload["files"]:
        rel_path = os.path.relpath(file_path, plugin_root)
        file_dir = os.path.dirname(os.path.realpath(file_path))
        try:
            with open(file_path, "r", encoding="utf-8") as fh:
                source = fh.read()
            tree = ast.parse(source, filename=file_path)
        except Exception as exc:
            import_violations.append({"file": rel_path, "line": 1, "message": str(exc)})
            continue

        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    top = alias.name.split(".")[0]
                    if top in stdlib:
                        continue
                    resolved = resolve_local_module([file_dir, plugin_real], alias.name.split("."), plugin_real)
                    if resolved:
                        imported_files.append(resolved)
                    else:
                        import_violations.append({
                            "file": rel_path,
                            "line": node.lineno,
                            "spec": alias.name,
                            "message": f"Non-stdlib Python import outside plugin: {alias.name}",
                        })
            elif isinstance(node, ast.ImportFrom):
                if node.level > 0:
                    base = file_dir
                    for _ in range(node.level - 1):
                        base = os.path.dirname(base)
                    base_real = os.path.realpath(base)
                    if not (base_real == plugin_real or base_real.startswith(plugin_real + os.sep)):
                        import_violations.append({
                            "file": rel_path,
                            "line": node.lineno,
                            "spec": "." * node.level + (node.module or ""),
                            "message": "Relative Python import escapes plugin root",
                        })
                        continue
                    if node.module:
                        resolved = resolve_local_module([base_real], node.module.split("."), plugin_real)
                        if resolved:
                            imported_files.append(resolved)
                        else:
                            import_violations.append({
                                "file": rel_path,
                                "line": node.lineno,
                                "spec": "." * node.level + node.module,
                                "message": f"Relative Python module not found inside plugin: {node.module}",
                            })
                    else:
                        for alias in node.names:
                            resolved = resolve_local_module([base_real], [alias.name], plugin_real)
                            if resolved:
                                imported_files.append(resolved)
                            else:
                                import_violations.append({
                                    "file": rel_path,
                                    "line": node.lineno,
                                    "spec": f".{alias.name}",
                                    "message": f"Relative Python import not found inside plugin: .{alias.name}",
                                })
                else:
                    mod = node.module or ""
                    top = mod.split(".")[0]
                    if top in stdlib:
                        continue
                    resolved = resolve_local_module([file_dir, plugin_real], mod.split("."), plugin_real)
                    if not resolved and len(node.names) == 1:
                        resolved = resolve_local_module([file_dir, plugin_real], mod.split(".") + [node.names[0].name], plugin_real)
                    if resolved:
                        imported_files.append(resolved)
                    else:
                        import_violations.append({
                            "file": rel_path,
                            "line": node.lineno,
                            "spec": mod,
                            "message": f"Non-stdlib Python import outside plugin: {mod}",
                        })

        tainted = {"__file__", "CLAUDE_PLUGIN_ROOT"}
        changed = True
        while changed:
            before = len(tainted)
            for stmt in tree.body:
                if isinstance(stmt, ast.Assign) and is_tainted(stmt.value, tainted):
                    for tgt in stmt.targets:
                        bind_targets(tgt, tainted)
                elif isinstance(stmt, ast.AnnAssign) and stmt.value is not None and is_tainted(stmt.value, tainted):
                    bind_targets(stmt.target, tainted)
            changed = len(tainted) != before
        scan_stmts_taint(tree.body, tainted, write_violations, rel_path)

    print(json.dumps({
        "importViolations": import_violations,
        "writeViolations": write_violations,
        "importedFiles": sorted(set(imported_files)),
    }))


if __name__ == "__main__":
    main()
`;

function discoverPlugins(pluginsDir = PLUGINS_DIR) {
  const plugins = [];
  if (!fs.existsSync(pluginsDir)) return plugins;
  for (const catEntry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!catEntry.isDirectory()) continue;
    const catDir = path.join(pluginsDir, catEntry.name);
    for (const plugEntry of fs.readdirSync(catDir, { withFileTypes: true })) {
      if (!plugEntry.isDirectory()) continue;
      const root = path.join(catDir, plugEntry.name);
      plugins.push({
        category: catEntry.name,
        name: plugEntry.name,
        root,
        relRoot: path.relative(REPO_ROOT, root),
      });
    }
  }
  return plugins.sort((a, b) => a.root.localeCompare(b.root));
}

function walkFiles(dir, predicate = () => true, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      if (predicate(full, entry)) out.push(full);
    }
  }
  return out;
}

function walkDirs(dir, predicate = () => true, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (predicate(full, entry)) out.push(full);
    walkDirs(full, predicate, out);
  }
  return out;
}

function isIdentStart(ch) {
  return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_' || ch === '$' || (ch.charCodeAt(0) >= 0x80 && /[\p{ID_Start}]/u.test(ch));
}

function isIdentContinue(ch) {
  return (
    (ch >= 'A' && ch <= 'Z') ||
    (ch >= 'a' && ch <= 'z') ||
    (ch >= '0' && ch <= '9') ||
    ch === '_' ||
    ch === '$' ||
    (ch.charCodeAt(0) >= 0x80 && /[\p{ID_Continue}\u200c\u200d]/u.test(ch))
  );
}

function canStartRegex(prevToken) {
  if (!prevToken) return true;
  if (prevToken.type === 'ident') return REGEX_PREFIX_KEYWORDS.has(prevToken.value);
  if (prevToken.type === 'punct') return REGEX_PREFIX_PUNCT.has(prevToken.value);
  return prevToken.type === 'template_head' || prevToken.type === 'template_mid';
}

function scanJsString(source, startIdx, quote, startLine) {
  let i = startIdx + 1;
  let line = startLine;
  let value = '';
  while (i < source.length) {
    const ch = source[i];
    if (ch === '\\') {
      if (i + 1 < source.length) {
        const next = source[i + 1];
        if (next === '\n') line += 1;
        else if (next === '\r' && source[i + 2] === '\n') {
          line += 1;
          i += 1;
        }
        value += next;
        i += 2;
        continue;
      }
      i += 1;
      break;
    }
    if (ch === quote) {
      return { value, endIdx: i + 1, line };
    }
    if (ch === '\n') line += 1;
    value += ch;
    i += 1;
  }
  return { value, endIdx: i, line };
}

function tryScanRegexLiteral(source, startIdx) {
  let i = startIdx + 1;
  let inClass = false;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '\n' || ch === '\r') return null;
    if (ch === '\\') {
      if (i + 1 >= source.length || source[i + 1] === '\n' || source[i + 1] === '\r') return null;
      i += 2;
      continue;
    }
    if (inClass) {
      if (ch === ']') inClass = false;
      i += 1;
      continue;
    }
    if (ch === '[') {
      inClass = true;
      i += 1;
      continue;
    }
    if (ch === '/') {
      i += 1;
      while (i < source.length && /[A-Za-z]/.test(source[i])) i += 1;
      return { endIdx: i, value: source.slice(startIdx, i) };
    }
    i += 1;
  }
  return null;
}

/**
 * Tokenizes JavaScript while stripping comments and isolating string/template literal contents
 * from code tokens; expressions inside `${...}` remain tokenized as JavaScript.
 */
export function tokenizeJs(source) {
  const tokens = [];
  const templateStack = [];
  let i = 0;
  let line = 1;

  if (source.startsWith('#!')) {
    const nl = source.indexOf('\n');
    if (nl === -1) return tokens;
    i = nl + 1;
    line = 2;
  }

  function scanTemplateSegment(fromIdx, isHead) {
    let idx = fromIdx;
    let text = '';
    const tokenLine = line;
    while (idx < source.length) {
      const ch = source[idx];
      if (ch === '\\') {
        if (idx + 1 < source.length) {
          const next = source[idx + 1];
          if (next === '\n') line += 1;
          else if (next === '\r' && source[idx + 2] === '\n') {
            line += 1;
            idx += 1;
          }
          text += next;
          idx += 2;
          continue;
        }
        idx += 1;
        break;
      }
      if (ch === '`') {
        if (isHead) {
          tokens.push({ type: 'string', value: text, isTemplate: true, line: tokenLine });
        } else {
          tokens.push({ type: 'template_tail', value: text, line: tokenLine });
        }
        return idx + 1;
      }
      if (ch === '$' && source[idx + 1] === '{') {
        tokens.push({ type: isHead ? 'template_head' : 'template_mid', value: text, line: tokenLine });
        templateStack.push(1);
        return idx + 2;
      }
      if (ch === '\n') line += 1;
      text += ch;
      idx += 1;
    }
    tokens.push({ type: isHead ? 'string' : 'template_tail', value: text, isTemplate: true, line: tokenLine });
    return idx;
  }

  while (i < source.length) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f' || ch === '\v') {
      i += 1;
      continue;
    }
    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }

    if (ch === '/' && source[i + 1] === '/') {
      const nl = source.indexOf('\n', i + 2);
      if (nl === -1) break;
      line += 1;
      i = nl + 1;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      let end = i + 2;
      while (end < source.length) {
        if (source[end] === '*' && source[end + 1] === '/') {
          end += 2;
          break;
        }
        if (source[end] === '\n') line += 1;
        end += 1;
      }
      i = end;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const tokLine = line;
      const res = scanJsString(source, i, ch, line);
      line = res.line;
      tokens.push({ type: 'string', value: res.value, isTemplate: false, line: tokLine });
      i = res.endIdx;
      continue;
    }

    if (ch === '`') {
      i = scanTemplateSegment(i + 1, true);
      continue;
    }

    if (ch === '{' && templateStack.length > 0) {
      templateStack[templateStack.length - 1] += 1;
      tokens.push({ type: 'punct', value: '{', line });
      i += 1;
      continue;
    }
    if (ch === '}' && templateStack.length > 0) {
      templateStack[templateStack.length - 1] -= 1;
      if (templateStack[templateStack.length - 1] === 0) {
        templateStack.pop();
        i = scanTemplateSegment(i + 1, false);
        continue;
      }
      tokens.push({ type: 'punct', value: '}', line });
      i += 1;
      continue;
    }

    if (ch === '/') {
      const prev = tokens[tokens.length - 1];
      if (canStartRegex(prev)) {
        const regexRes = tryScanRegexLiteral(source, i);
        if (regexRes) {
          tokens.push({ type: 'regex', value: regexRes.value, line });
          i = regexRes.endIdx;
          continue;
        }
      }
    }

    if (isIdentStart(ch)) {
      const start = i;
      i += 1;
      while (i < source.length && isIdentContinue(source[i])) i += 1;
      tokens.push({ type: 'ident', value: source.slice(start, i), line });
      continue;
    }

    if ((ch >= '0' && ch <= '9') || (ch === '.' && source[i + 1] >= '0' && source[i + 1] <= '9')) {
      const start = i;
      i += 1;
      while (i < source.length && /[0-9A-Za-z_.]/.test(source[i])) {
        if ((source[i] === 'e' || source[i] === 'E') && (source[i + 1] === '+' || source[i + 1] === '-')) {
          i += 2;
          continue;
        }
        i += 1;
      }
      tokens.push({ type: 'number', value: source.slice(start, i), line });
      continue;
    }

    const three = source.slice(i, i + 3);
    if (three === '===' || three === '!==' || three === '>>>' || three === '...' || three === '&&=' || three === '||=' || three === '??=') {
      tokens.push({ type: 'punct', value: three, line });
      i += 3;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (
      two === '=>' ||
      two === '==' ||
      two === '!=' ||
      two === '<=' ||
      two === '>=' ||
      two === '&&' ||
      two === '||' ||
      two === '??' ||
      two === '++' ||
      two === '--' ||
      two === '**' ||
      two === '<<' ||
      two === '>>' ||
      two === '+=' ||
      two === '-=' ||
      two === '*=' ||
      two === '/=' ||
      two === '%=' ||
      two === '?.'
    ) {
      tokens.push({ type: 'punct', value: two, line });
      i += 2;
      continue;
    }

    tokens.push({ type: 'punct', value: ch, line });
    i += 1;
  }

  return tokens;
}

/**
 * Extracts static ESM and CommonJS import specifiers from tokenized JS source.
 */
export function extractJsImportSpecs(tokens) {
  const specs = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const prev = tokens[i - 1];
    if (tok.type !== 'ident') continue;

    if (tok.value === 'import' && prev?.value !== '.' && prev?.value !== 'function') {
      const next = tokens[i + 1];
      if (!next) continue;
      if (next.type === 'string' && !next.isTemplate) {
        specs.push({ spec: next.value, line: tok.line, kind: 'import' });
        i += 1;
        continue;
      }
      if (next.value === '(') {
        const arg = tokens[i + 2];
        const afterArg = tokens[i + 3];
        if (arg?.type === 'string' && (afterArg?.value === ')' || afterArg?.value === ',')) {
          specs.push({ spec: arg.value, line: tok.line, kind: 'dynamic-import' });
          i += 3;
        }
        continue;
      }
      if (next.value === '.') continue;

      let j = i + 1;
      let braceDepth = 0;
      while (j < tokens.length) {
        const cur = tokens[j];
        if (cur.value === '{') {
          braceDepth += 1;
        } else if (cur.value === '}') {
          braceDepth = Math.max(0, braceDepth - 1);
        } else if (braceDepth === 0 && cur.type === 'ident' && cur.value === 'from') {
          const str = tokens[j + 1];
          if (str?.type === 'string' && !str.isTemplate) {
            specs.push({ spec: str.value, line: tok.line, kind: 'import' });
            i = j + 1;
          }
          break;
        } else if (cur.value === ';' || (braceDepth === 0 && cur.type !== 'ident' && cur.value !== '*' && cur.value !== ',')) {
          break;
        }
        j += 1;
      }
      continue;
    }

    if (tok.value === 'export' && prev?.value !== '.') {
      let j = i + 1;
      let braceDepth = 0;
      while (j < tokens.length) {
        const cur = tokens[j];
        if (cur.value === '{') {
          braceDepth += 1;
        } else if (cur.value === '}') {
          braceDepth = Math.max(0, braceDepth - 1);
        } else if (braceDepth === 0 && cur.type === 'ident' && cur.value === 'from') {
          const str = tokens[j + 1];
          if (str?.type === 'string' && !str.isTemplate) {
            specs.push({ spec: str.value, line: tok.line, kind: 'export' });
            i = j + 1;
          }
          break;
        } else if (cur.type === 'ident') {
          if (braceDepth === 0 && ['function', 'class', 'const', 'let', 'var', 'async'].includes(cur.value)) {
            break;
          }
        } else if (cur.value !== '*' && cur.value !== ',' && cur.value !== 'as') {
          break;
        }
        j += 1;
      }
      continue;
    }

    if (tok.value === 'require' && prev?.value !== '.' && prev?.value !== 'function' && prev?.value !== 'class') {
      if (tokens[i + 1]?.value === '(' && tokens[i + 2]?.type === 'string' && tokens[i + 3]?.value === ')') {
        specs.push({ spec: tokens[i + 2].value, line: tok.line, kind: 'require' });
        i += 3;
      }
    }
  }
  return specs;
}

function isBuiltinModuleSpec(spec) {
  if (spec.startsWith('node:')) return true;
  if (builtinModules.includes(spec)) return true;
  const base = spec.split('/')[0];
  return builtinModules.includes(base);
}

function resolveExistingRelativeImport(importerPath, spec, kind) {
  const cleanSpec = spec.split('?')[0].split('#')[0];
  const resolved = path.resolve(path.dirname(importerPath), cleanSpec);
  const candidates = [resolved];
  if (kind === 'require' && !path.extname(resolved)) {
    candidates.push(`${resolved}.js`, `${resolved}.cjs`, `${resolved}.mjs`, `${resolved}.json`);
    candidates.push(path.join(resolved, 'index.js'), path.join(resolved, 'index.cjs'));
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function extractShellVarKind(rhs) {
  if (/\$\{?(?:BASH_SOURCE|CLAUDE_PLUGIN_ROOT|0)\b/.test(rhs)) return 'plugin';
  if (/\$\{?(?:HOME|CLAUDE_GRC_CONFIG_DIR|XDG_CONFIG_HOME|XDG_CACHE_HOME)\b/.test(rhs)) return 'user_config';
  return null;
}

function splitShellOutsideQuotes(line) {
  const words = [];
  let current = '';
  let quote = null;
  let i = 0;

  while (i < line.length) {
    const ch = line[i];
    if (quote === "'") {
      current += ch;
      if (ch === "'") quote = null;
      i += 1;
      continue;
    }
    if (quote === '"') {
      if (ch === '\\' && i + 1 < line.length) {
        current += ch + line[i + 1];
        i += 2;
        continue;
      }
      current += ch;
      if (ch === '"') quote = null;
      i += 1;
      continue;
    }

    if (ch === '#') {
      if (current.length === 0) break;
      current += ch;
      i += 1;
      continue;
    }
    if (ch === '\\' && i + 1 < line.length) {
      current += ch + line[i + 1];
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      i += 1;
      continue;
    }
    if (ch === ' ' || ch === '\t') {
      if (current.length > 0) {
        words.push(current);
        current = '';
      }
      i += 1;
      continue;
    }
    if (ch === ';' || ch === '|' || ch === '&') {
      if (current.length > 0) {
        words.push(current);
        current = '';
      }
      if ((ch === '|' || ch === '&') && line[i + 1] === ch) {
        words.push(ch + ch);
        i += 2;
      } else {
        words.push(ch);
        i += 1;
      }
      continue;
    }
    current += ch;
    i += 1;
  }
  if (current.length > 0) words.push(current);
  return words;
}

function stripOuterQuotes(word) {
  if ((word.startsWith('"') && word.endsWith('"')) || (word.startsWith("'") && word.endsWith("'"))) {
    return word.slice(1, -1);
  }
  return word;
}

function extractLeadingVarName(pathExpr) {
  const unquoted = stripOuterQuotes(pathExpr.trim());
  const match = unquoted.match(/^\$(?:\{([A-Za-z_][A-Za-z0-9_]*|0)\}|([A-Za-z_][A-Za-z0-9_]*|0)\b)/);
  return match ? match[1] || match[2] : null;
}

function stripShellLeadingVars(line) {
  const result = [];
  let i = 0;
  let quote = null;
  let inBracket = 0;
  let inArith = 0;

  while (i < line.length) {
    const ch = line[i];
    if (quote === "'") {
      if (ch === "'") quote = null;
      i += 1;
      continue;
    }
    if (quote === '"') {
      if (ch === '\\' && i + 1 < line.length) {
        i += 2;
        continue;
      }
      if (ch === '"') quote = null;
      result.push(ch);
      i += 1;
      continue;
    }
    if (ch === '#') break;
    if (ch === '\\' && i + 1 < line.length) {
      i += 2;
      continue;
    }
    if (ch === "'") {
      quote = "'";
      i += 1;
      continue;
    }
    if (ch === '"') {
      quote = '"';
      result.push(ch);
      i += 1;
      continue;
    }
    if (line.slice(i, i + 2) === '((') {
      inArith += 1;
      i += 2;
      continue;
    }
    if (inArith > 0 && line.slice(i, i + 2) === '))') {
      inArith -= 1;
      i += 2;
      continue;
    }
    if (line.slice(i, i + 2) === '[[') {
      inBracket += 1;
      i += 2;
      continue;
    }
    if (inBracket > 0 && line.slice(i, i + 2) === ']]') {
      inBracket -= 1;
      i += 2;
      continue;
    }
    if (inArith === 0 && inBracket === 0) {
      result.push(ch);
    }
    i += 1;
  }
  return result.join('');
}

function parseShellLines(source) {
  const rawLines = source.split(/\r?\n/);
  const activeLines = [];
  let heredocDelim = null;
  let heredocStripTabs = false;

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const line = rawLines[idx];
    const lineNumber = idx + 1;
    if (heredocDelim !== null) {
      const candidate = heredocStripTabs ? line.replace(/^\t+/, '') : line;
      if (candidate === heredocDelim) {
        heredocDelim = null;
        heredocStripTabs = false;
      }
      continue;
    }

    activeLines.push({ lineNumber, line });

    const opener = findHeredocOpener(line);
    if (opener) {
      heredocStripTabs = opener.stripTabs;
      heredocDelim = opener.delimiter;
    }
  }
  return activeLines;
}

// Finds a heredoc opener (<<EOF, <<'EOF', <<-"EOF") that the shell would act on.
// One inside quotes or a comment is only text, but "$(cat <<EOF" is real: a
// command substitution starts fresh, even inside double quotes.
function findHeredocOpener(line) {
  const contexts = ['code'];
  let i = 0;
  while (i < line.length) {
    const inString = contexts.at(-1) === 'string';
    const rest = line.slice(i);
    if (rest[0] === '\\') {
      i += 2;
    } else if (rest.startsWith('$((') || (!inString && rest.startsWith('(('))) {
      const end = line.indexOf('))', i);
      i = end === -1 ? line.length : end + 2;
    } else if (rest.startsWith('$(')) {
      contexts.push('code');
      i += 2;
    } else if (rest[0] === '"') {
      if (inString) contexts.pop();
      else contexts.push('string');
      i += 1;
    } else if (inString) {
      i += 1;
    } else if (rest[0] === "'") {
      const end = line.indexOf("'", i + 1);
      i = end === -1 ? line.length : end + 1;
    } else if (rest[0] === '#' && (i === 0 || /[\s;&|()]/.test(line[i - 1]))) {
      return null;
    } else if (rest.startsWith('<<<')) {
      i += 3;
    } else if (rest.startsWith('<<')) {
      const match = rest.match(/^<<(-?)\s*(?:(['"])([A-Za-z_][A-Za-z0-9_]*)\2|\\?([A-Za-z_][A-Za-z0-9_]*))/);
      if (match) return { stripTabs: match[1] === '-', delimiter: match[3] || match[4] };
      i += 2;
    } else {
      if (rest[0] === '(') contexts.push('code');
      if (rest[0] === ')' && contexts.length > 1) contexts.pop();
      i += 1;
    }
  }
  return null;
}

function splitShellCommands(line) {
  const words = splitShellOutsideQuotes(line);
  const commands = [];
  let current = [];
  for (const word of words) {
    if ([';', '&&', '||', '|', '&'].includes(word)) {
      if (current.length > 0) commands.push(current);
      current = [];
      continue;
    }
    if (current.length === 0 && ['then', 'else', 'elif', 'do', '{', '(', '!'].includes(word)) {
      continue;
    }
    if (current.length === 0 && /^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) {
      continue;
    }
    current.push(word);
  }
  if (current.length > 0) commands.push(current);
  return commands;
}

/**
 * Inspects shell source or shell snippets for Rule 1 (`source`/`.` targets) and Rule 8 (plugin-dir writes).
 */
export function analyzeShellContent(source, filePath, pluginRoot, relPath) {
  const realPluginRoot = fs.realpathSync(pluginRoot);
  const varKinds = new Map([
    ['CLAUDE_PLUGIN_ROOT', 'plugin'],
    ['BASH_SOURCE', 'plugin'],
    ['0', 'plugin'],
  ]);
  const varDerivedFromPluginRoot = new Set(['CLAUDE_PLUGIN_ROOT']);
  const sourceViolations = [];
  const writeViolations = [];
  const sourcedFiles = [];

  const activeLines = parseShellLines(source);
  for (const { lineNumber, line } of activeLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const assignMatch = trimmed.match(/^(?:(?:local|export|readonly|declare(?:\s+-[A-Za-z]+)?)\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.+)$/);
    if (assignMatch) {
      const varName = assignMatch[1];
      const rhs = assignMatch[2];
      let kind = extractShellVarKind(rhs);
      if (!kind) {
        const refs = rhs.matchAll(/\$(?:\{([A-Za-z_][A-Za-z0-9_]*)|([A-Za-z_][A-Za-z0-9_]*))/g);
        for (const m of refs) {
          const refName = m[1] || m[2];
          if (varKinds.has(refName)) {
            kind = varKinds.get(refName);
            break;
          }
        }
      }
      if (kind) {
        varKinds.set(varName, kind);
        if (/\$\{?CLAUDE_PLUGIN_ROOT\b/.test(rhs)) {
          varDerivedFromPluginRoot.add(varName);
        }
      }
    }

    const strippedForRedir = stripShellLeadingVars(line);
    const redirMatches = strippedForRedir.matchAll(/(?:^|[\s;|&()])(?:[0-9&])?>>?\s*([^\s;|&()]+)/g);
    for (const rm of redirMatches) {
      const target = rm[1];
      if (!target || target.startsWith('&') || target === '/dev/null') continue;
      const beforeMatch = strippedForRedir.slice(0, rm.index);
      if (/<[A-Za-z0-9_.-]*$/.test(beforeMatch)) continue;
      const leadVar = extractLeadingVarName(target);
      if (leadVar && varKinds.get(leadVar) === 'plugin') {
        writeViolations.push({
          file: relPath,
          line: lineNumber,
          op: rm[0].trim(),
          target,
          message: `Shell redirection writes into plugin-derived path: ${target}`,
        });
      }
    }

    for (const cmdWords of splitShellCommands(line)) {
      const cmd = cmdWords[0];
      const args = cmdWords.slice(1);

      if (cmd === 'source' || cmd === '.') {
        const rawTarget = args[0];
        if (!rawTarget) continue;
        const target = stripOuterQuotes(rawTarget);
        if (target.startsWith("'") || target === '-') continue;
        const leadVar = extractLeadingVarName(target);
        if (leadVar && varKinds.get(leadVar) === 'user_config') continue;

        let resolvedTarget = null;
        if (leadVar && varKinds.get(leadVar) === 'plugin') {
          const suffix = target.replace(/^\$(?:\{[^}]+\}|[A-Za-z0-9_]+)\/?/, '');
          const baseDir = varDerivedFromPluginRoot.has(leadVar) ? realPluginRoot : fs.realpathSync(path.dirname(filePath));
          resolvedTarget = path.resolve(baseDir, suffix);
        } else if (!target.includes('$')) {
          resolvedTarget = path.resolve(fs.realpathSync(path.dirname(filePath)), target);
        } else {
          sourceViolations.push({
            file: relPath,
            line: lineNumber,
            target,
            message: `Shell ${cmd} target uses non-plugin variable: ${target}`,
          });
          continue;
        }

        const isInside = resolvedTarget.startsWith(realPluginRoot + path.sep);
        if (!isInside) {
          sourceViolations.push({
            file: relPath,
            line: lineNumber,
            target,
            message: `Shell ${cmd} resolves outside plugin root: ${target}`,
          });
        } else if (!fs.existsSync(resolvedTarget)) {
          sourceViolations.push({
            file: relPath,
            line: lineNumber,
            target,
            message: `Shell ${cmd} target does not exist inside plugin: ${target}`,
          });
        } else {
          const realTarget = fs.realpathSync(resolvedTarget);
          if (!realTarget.startsWith(realPluginRoot + path.sep)) {
            sourceViolations.push({
              file: relPath,
              line: lineNumber,
              target,
              message: `Shell ${cmd} symlink resolves outside plugin root: ${target}`,
            });
          } else {
            sourcedFiles.push(realTarget);
          }
        }
        continue;
      }

      if (cmd === 'tee' || cmd === 'mkdir' || cmd === 'rm') {
        for (let a = 0; a < args.length; a += 1) {
          const arg = args[a];
          if (arg === '>' || arg === '>>' || arg.startsWith('>') || arg.startsWith('1>') || arg.startsWith('2>')) break;
          if (arg === '-m' && cmd === 'mkdir') {
            a += 1;
            continue;
          }
          if (arg.startsWith('-')) continue;
          const leadVar = extractLeadingVarName(arg);
          if (leadVar && varKinds.get(leadVar) === 'plugin') {
            writeViolations.push({
              file: relPath,
              line: lineNumber,
              op: cmd,
              target: arg,
              message: `Shell ${cmd} targets plugin-derived path: ${arg}`,
            });
          }
        }
      } else if (cmd === 'cp' || cmd === 'mv') {
        let explicitDest = null;
        const positional = [];
        for (let a = 0; a < args.length; a += 1) {
          const arg = args[a];
          if (arg === '>' || arg === '>>' || arg.startsWith('>') || arg.startsWith('1>') || arg.startsWith('2>')) break;
          if (arg === '-t' && a + 1 < args.length) {
            explicitDest = args[a + 1];
            a += 1;
            continue;
          }
          if (arg.startsWith('--target-directory=')) {
            explicitDest = arg.slice('--target-directory='.length);
            continue;
          }
          if (arg.startsWith('-')) continue;
          positional.push(arg);
        }
        const dest = explicitDest ?? (positional.length >= 2 ? positional[positional.length - 1] : null);
        if (dest) {
          const leadVar = extractLeadingVarName(dest);
          if (leadVar && varKinds.get(leadVar) === 'plugin') {
            writeViolations.push({
              file: relPath,
              line: lineNumber,
              op: cmd,
              target: dest,
              message: `Shell ${cmd} writes into plugin-derived destination: ${dest}`,
            });
          }
        }
      }
    }
  }

  return { sourceViolations, writeViolations, sourcedFiles };
}

function runPythonInspector(pluginRoot, pyFiles) {
  if (pyFiles.length === 0) {
    return { importViolations: [], writeViolations: [], importedFiles: [] };
  }
  const stdout = execFileSync('python3', ['-c', PYTHON_AST_INSPECTOR], {
    input: JSON.stringify({ pluginRoot, files: pyFiles }),
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

/**
 * Rule 1: validates that all JS, Python, and Shell imports/sources stay inside `pluginRoot`.
 */
export function checkPluginImports(pluginRoot) {
  const realPluginRoot = fs.realpathSync(pluginRoot);
  const files = walkFiles(pluginRoot, (full) => SCRIPT_EXTENSIONS.has(path.extname(full)));
  const violations = [];
  const importedLocalFiles = new Set();
  const pyFiles = [];

  const vendorDir = path.join(pluginRoot, 'vendor');
  if (fs.existsSync(vendorDir)) {
    const realVendor = fs.realpathSync(vendorDir);
    if (!realVendor.startsWith(realPluginRoot + path.sep)) {
      violations.push({ file: 'vendor', line: 1, message: `vendor directory resolves outside plugin root: ${realVendor}` });
    }
  }

  for (const filePath of files) {
    const relPosix = path.relative(pluginRoot, filePath).split(path.sep).join('/');
    const realFile = fs.realpathSync(filePath);
    if (!realFile.startsWith(realPluginRoot + path.sep)) {
      violations.push({ file: relPosix, line: 1, message: `File resolves outside plugin root: ${realFile}` });
      continue;
    }

    const ext = path.extname(filePath);
    if (JS_EXTENSIONS.has(ext)) {
      if (relPosix === 'vendor/js-yaml.cjs') continue;
      const source = fs.readFileSync(filePath, 'utf8');
      const specs = extractJsImportSpecs(tokenizeJs(source));
      for (const { spec, line, kind } of specs) {
        if (isBuiltinModuleSpec(spec)) continue;
        if (spec.startsWith('./') || spec.startsWith('../')) {
          const resolved = resolveExistingRelativeImport(filePath, spec, kind);
          if (!resolved) {
            violations.push({ file: relPosix, line, message: `Relative import not found: ${spec}` });
            continue;
          }
          const realResolved = fs.realpathSync(resolved);
          if (!realResolved.startsWith(realPluginRoot + path.sep)) {
            violations.push({ file: relPosix, line, message: `Relative import escapes plugin root: ${spec}` });
            continue;
          }
          importedLocalFiles.add(realResolved);
        } else {
          violations.push({ file: relPosix, line, message: `Disallowed non-builtin import outside plugin: ${spec}` });
        }
      }
    } else if (ext === '.py') {
      pyFiles.push(filePath);
    } else if (ext === '.sh') {
      const source = fs.readFileSync(filePath, 'utf8');
      const shellRes = analyzeShellContent(source, filePath, pluginRoot, relPosix);
      violations.push(...shellRes.sourceViolations);
      for (const sf of shellRes.sourcedFiles) importedLocalFiles.add(sf);
    }
  }

  const pyRes = runPythonInspector(pluginRoot, pyFiles);
  violations.push(...pyRes.importViolations);
  for (const pf of pyRes.importedFiles) importedLocalFiles.add(pf);

  return { violations, importedLocalFiles };
}

function splitFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return null;
  return { raw: match[1], body: content.slice(match[0].length), headerLineCount: match[0].split(/\r?\n/).length - 1 };
}

function parseSimpleYamlFrontmatter(raw) {
  const lines = raw.split(/\r?\n/);
  const result = {};
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) {
      i += 1;
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) {
      i += 1;
      continue;
    }
    const key = kv[1];
    let val = kv[2].trim();
    // YAML: a quoted scalar may carry a trailing comment; in a plain scalar, " #" starts a comment.
    const quoted = val.match(/^("|')(.*)\1\s*(?:#.*)?$/);
    if (quoted) {
      result[key] = quoted[2];
      i += 1;
      continue;
    }
    val = val.replace(/(^|\s+)#.*$/, '').trim();
    if (val === '|' || val === '>' || val === '|-' || val === '>-') {
      const collected = [];
      i += 1;
      while (i < lines.length && (/^\s+/.test(lines[i]) || lines[i].trim() === '')) {
        if (lines[i].trim() !== '') collected.push(lines[i].trim());
        i += 1;
      }
      result[key] = collected.join(' ');
      continue;
    }
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else if (val === '') {
      const collected = [];
      let j = i + 1;
      while (j < lines.length && /^\s+\S/.test(lines[j])) {
        collected.push(lines[j].trim());
        j += 1;
      }
      if (collected.length > 0) {
        val = collected.join(' ');
        i = j;
        result[key] = val;
        continue;
      }
    }
    result[key] = val;
    i += 1;
  }
  return result;
}

function parseFenceLine(line) {
  const m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if (!m) return null;
  return { char: m[1][0], len: m[1].length, info: m[2].trim() };
}

function isClosingFence(line, fence) {
  const m = line.match(/^ {0,3}(`+|~+)\s*$/);
  if (!m) return false;
  return m[1][0] === fence.char && m[1].length >= fence.len;
}

/**
 * Rule 2: flags repo-relative script/hook references in SKILL.md outside CI headings and in hooks.json.
 */
export function checkPluginRootInvocations(pluginRoot) {
  const violations = [];
  const skillFiles = walkFiles(pluginRoot, (full) => path.basename(full) === 'SKILL.md');

  for (const filePath of skillFiles) {
    const relPath = path.relative(pluginRoot, filePath).split(path.sep).join('/');
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);
    const fm = splitFrontmatter(content);
    const startLineIdx = fm ? fm.headerLineCount : 0;

    let fence = null;
    let headingStack = [];

    for (let idx = startLineIdx; idx < lines.length; idx += 1) {
      const line = lines[idx];
      const lineNumber = idx + 1;

      if (fence) {
        if (isClosingFence(line, fence)) {
          fence = null;
        }
      } else {
        const opened = parseFenceLine(line);
        if (opened) {
          fence = opened;
        } else {
          const headingMatch = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*$/);
          if (headingMatch) {
            const level = headingMatch[1].length;
            const title = headingMatch[2].trim();
            headingStack = headingStack.filter((h) => h.level < level);
            headingStack.push({ level, title });
          }
        }
      }

      REPO_SCRIPT_PATH_RE.lastIndex = 0;
      let match;
      while ((match = REPO_SCRIPT_PATH_RE.exec(line)) !== null) {
        const inCiSection = headingStack.some((h) => /\bCI\b/i.test(h.title));
        if (!inCiSection) {
          violations.push({
            file: relPath,
            line: lineNumber,
            match: match[0].trim(),
            headings: headingStack.map((h) => h.title),
            snippet: line.trim(),
          });
        }
      }
    }
  }

  const hooksJson = path.join(pluginRoot, 'hooks', 'hooks.json');
  if (fs.existsSync(hooksJson)) {
    const parsed = JSON.parse(fs.readFileSync(hooksJson, 'utf8'));
    const checkVal = (val, keyPath) => {
      if (typeof val === 'string') {
        REPO_SCRIPT_PATH_RE.lastIndex = 0;
        const m = REPO_SCRIPT_PATH_RE.exec(val);
        if (m) {
          violations.push({
            file: 'hooks/hooks.json',
            line: 1,
            match: m[0].trim(),
            headings: [],
            snippet: `${keyPath}: ${val}`,
          });
        }
      } else if (Array.isArray(val)) {
        val.forEach((item, idx) => checkVal(item, `${keyPath}[${idx}]`));
      } else if (val && typeof val === 'object') {
        for (const [k, v] of Object.entries(val)) {
          checkVal(v, `${keyPath}.${k}`);
        }
      }
    };
    checkVal(parsed, 'hooks');
  }

  return violations;
}

function hasShebang(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(2);
    const bytesRead = fs.readSync(fd, buf, 0, 2, 0);
    return bytesRead === 2 && buf.toString('utf8') === '#!';
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Rule 4: ensures no `commands/` directory exists under the given directory.
 */
export function checkNoCommandsDir(rootDir) {
  return walkDirs(rootDir, (_full, entry) => entry.name === 'commands').map((d) => path.relative(rootDir, d));
}

/**
 * Rule 5: validates every skill directory has SKILL.md and valid frontmatter (`name` + `description`).
 */
export function checkSkillFrontmatter(pluginRoot) {
  const violations = [];
  const skillsDir = path.join(pluginRoot, 'skills');
  if (fs.existsSync(skillsDir) && fs.statSync(skillsDir).isDirectory()) {
    for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skillMd = path.join(skillsDir, entry.name, 'SKILL.md');
      if (!fs.existsSync(skillMd) || !fs.statSync(skillMd).isFile()) {
        violations.push({
          file: path.join('skills', entry.name, 'SKILL.md'),
          message: 'Skill directory is missing SKILL.md',
        });
      }
    }
  }

  const skillFiles = walkFiles(pluginRoot, (full) => path.basename(full) === 'SKILL.md');
  for (const filePath of skillFiles) {
    const relPath = path.relative(pluginRoot, filePath).split(path.sep).join('/');
    const content = fs.readFileSync(filePath, 'utf8');
    const fm = splitFrontmatter(content);
    if (!fm) {
      violations.push({ file: relPath, message: 'Missing YAML frontmatter fence (---\\n...\\n---)' });
      continue;
    }
    const fields = parseSimpleYamlFrontmatter(fm.raw);
    const expectedName = path.basename(path.dirname(filePath));
    if (!fields.name) {
      violations.push({ file: relPath, message: 'Frontmatter missing required name field' });
    } else if (fields.name !== expectedName) {
      violations.push({
        file: relPath,
        message: `Frontmatter name "${fields.name}" does not match folder "${expectedName}"`,
      });
    }
    if (!fields.description || !fields.description.trim()) {
      violations.push({ file: relPath, message: 'Frontmatter missing non-empty description' });
    }
  }

  return violations;
}

/**
 * Rule 6: detects unescaped literal `$<digit>` references in SKILL.md files.
 */
export function checkSkillDollarDigit(pluginRoot) {
  const violations = [];
  const skillFiles = walkFiles(pluginRoot, (full) => path.basename(full) === 'SKILL.md');
  for (const filePath of skillFiles) {
    const relPath = path.relative(pluginRoot, filePath).split(path.sep).join('/');
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      if (UNESCAPED_DOLLAR_DIGIT_RE.test(line)) {
        violations.push({
          file: relPath,
          line: idx + 1,
          snippet: line.trim(),
        });
      }
    }
  }
  return violations;
}

/**
 * Rule 6: detects `"$ARGUMENTS"` in SKILL.md files. Claude Code replaces it with
 * the text the user typed, so the quotes turn all the arguments into one, and
 * quotes the user typed end them early.
 */
export function checkSkillQuotedArguments(pluginRoot) {
  const skillFiles = walkFiles(pluginRoot, (full) => path.basename(full) === 'SKILL.md');
  return skillFiles.flatMap((filePath) =>
    fs.readFileSync(filePath, 'utf8').split(/\r?\n/).flatMap((line, idx) =>
      /(["'])\$ARGUMENTS\1/.test(line)
        ? [{ file: path.relative(pluginRoot, filePath).split(path.sep).join('/'), line: idx + 1, snippet: line.trim() }]
        : []
    )
  );
}

/**
 * Rule 7: checks `marketplace.json` metadata.version, absence of entry versions, and matching plugin.json versions.
 */
export function checkMarketplaceVersions(repoRoot) {
  const violations = [];
  const marketplacePath = path.join(repoRoot, '.claude-plugin', 'marketplace.json');
  if (!fs.existsSync(marketplacePath)) {
    return [{ file: '.claude-plugin/marketplace.json', message: 'Missing marketplace.json' }];
  }
  const marketplace = JSON.parse(fs.readFileSync(marketplacePath, 'utf8'));
  const expectedVersion = marketplace?.metadata?.version;
  if (typeof expectedVersion !== 'string' || !expectedVersion.trim()) {
    violations.push({ file: '.claude-plugin/marketplace.json', message: 'Missing metadata.version' });
  }
  for (const entry of marketplace.plugins || []) {
    if (Object.hasOwn(entry, 'version') && entry.version !== undefined) {
      violations.push({
        file: '.claude-plugin/marketplace.json',
        message: `Marketplace entry "${entry.name}" must not define version`,
      });
    }
  }

  const plugins = discoverPlugins(path.join(repoRoot, 'plugins'));
  for (const plugin of plugins) {
    const manifestPath = path.join(plugin.root, '.claude-plugin', 'plugin.json');
    const relManifest = path.relative(repoRoot, manifestPath).split(path.sep).join('/');
    if (!fs.existsSync(manifestPath)) {
      violations.push({ file: relManifest, message: 'Missing .claude-plugin/plugin.json' });
      continue;
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (manifest.version !== expectedVersion) {
      violations.push({
        file: relManifest,
        message: `Version "${manifest.version}" does not match marketplace metadata.version "${expectedVersion}"`,
      });
    }
  }

  return violations;
}

function isTaintedJsExpression(exprTokens, scopeChain) {
  for (let i = 0; i < exprTokens.length; i += 1) {
    const tok = exprTokens[i];
    if (tok.type === 'ident') {
      if (tok.value === 'import' && exprTokens[i + 1]?.value === '.' && exprTokens[i + 2]?.value === 'meta' && exprTokens[i + 3]?.value === '.') {
        const prop = exprTokens[i + 4]?.value;
        if (prop === 'dirname' || prop === 'filename' || prop === 'url') {
          return true;
        }
      }
      // Checked before the property-name skip so process.env.CLAUDE_PLUGIN_ROOT is caught.
      if (tok.value === 'CLAUDE_PLUGIN_ROOT') return true;
      if (exprTokens[i - 1]?.value === '.') continue;
      for (let s = scopeChain.length - 1; s >= 0; s -= 1) {
        if (scopeChain[s].declared.has(tok.value)) {
          if (scopeChain[s].tainted.has(tok.value)) return true;
          break;
        }
      }
    } else if (
      tok.type === 'string' &&
      tok.value === 'CLAUDE_PLUGIN_ROOT' &&
      exprTokens[i - 1]?.value === '[' &&
      exprTokens[i + 1]?.value === ']'
    ) {
      return true;
    }
  }
  return false;
}

function extractCallArgs(tokens, openParenIdx) {
  const args = [];
  let current = [];
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let i = openParenIdx + 1;

  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.value === '(') paren += 1;
    else if (tok.value === ')') {
      if (paren === 0 && bracket === 0 && brace === 0) {
        if (current.length > 0) args.push(current);
        return { args, closeIdx: i };
      }
      paren -= 1;
    } else if (tok.value === '[') bracket += 1;
    else if (tok.value === ']') bracket -= 1;
    else if (tok.value === '{') brace += 1;
    else if (tok.value === '}') brace -= 1;
    else if (tok.value === ',' && paren === 0 && bracket === 0 && brace === 0) {
      args.push(current);
      current = [];
      i += 1;
      continue;
    }
    current.push(tok);
    i += 1;
  }
  if (current.length > 0) args.push(current);
  return { args, closeIdx: i };
}

function findJsDeclRhsEnd(tokens, startIdx) {
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let i = startIdx;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.value === '(') paren += 1;
    else if (tok.value === ')') paren -= 1;
    else if (tok.value === '[') bracket += 1;
    else if (tok.value === ']') bracket -= 1;
    else if (tok.value === '{') brace += 1;
    else if (tok.value === '}') {
      if (brace === 0 && paren === 0 && bracket === 0) return i;
      brace -= 1;
    } else if ((tok.value === ';' || tok.value === ',') && paren === 0 && bracket === 0 && brace === 0) {
      return i;
    }
    i += 1;
  }
  return i;
}

function collectModuleScopeJsTaint(tokens) {
  const moduleScope = {
    declared: new Set(TAINTED_JS_SEEDS),
    tainted: new Set(TAINTED_JS_SEEDS),
  };

  const decls = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.value === '{') { braceDepth += 1; continue; }
    if (tok.value === '}') { braceDepth = Math.max(0, braceDepth - 1); continue; }
    if (tok.value === '(') { parenDepth += 1; continue; }
    if (tok.value === ')') { parenDepth = Math.max(0, parenDepth - 1); continue; }
    if (tok.value === '[') { bracketDepth += 1; continue; }
    if (tok.value === ']') { bracketDepth = Math.max(0, bracketDepth - 1); continue; }

    if (braceDepth === 0 && parenDepth === 0 && bracketDepth === 0 && tok.type === 'ident' && ['const', 'let', 'var'].includes(tok.value)) {
      let j = i + 1;
      while (j < tokens.length) {
        const id = tokens[j];
        if (id.type === 'ident') {
          moduleScope.declared.add(id.value);
          if (tokens[j + 1]?.value === '=') {
            const rhsStart = j + 2;
            const rhsEnd = findJsDeclRhsEnd(tokens, rhsStart);
            decls.push({ name: id.value, rhs: tokens.slice(rhsStart, rhsEnd) });
            j = rhsEnd;
          }
        }
        if (tokens[j]?.value === ',') {
          j += 1;
          continue;
        }
        break;
      }
      i = j;
    }
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const d of decls) {
      if (!moduleScope.tainted.has(d.name) && isTaintedJsExpression(d.rhs, [moduleScope])) {
        moduleScope.tainted.add(d.name);
        changed = true;
      }
    }
  }
  return moduleScope;
}

function collectParamNames(paramTokens) {
  const names = new Set();
  for (let i = 0; i < paramTokens.length; i += 1) {
    const t = paramTokens[i];
    if (t.type === 'ident' && paramTokens[i - 1]?.value !== '.' && paramTokens[i + 1]?.value !== ':') {
      names.add(t.value);
    }
  }
  return names;
}

/**
 * Checks JS source for Rule 8 violations: writes targeting paths derived from `__dirname`,
 * `__filename`, `import.meta.*`, or `CLAUDE_PLUGIN_ROOT`.
 */
export function checkJsPluginLocationWrites(source, relPath) {
  const tokens = tokenizeJs(source);
  const moduleScope = collectModuleScopeJsTaint(tokens);
  const scopeChain = [moduleScope];
  const violations = [];
  let pendingParams = null;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.value === '{') {
      scopeChain.push({ declared: pendingParams ?? new Set(), tainted: new Set() });
      pendingParams = null;
      continue;
    }
    if (tok.value === '}') {
      if (scopeChain.length > 1) scopeChain.pop();
      continue;
    }

    if (tok.type === 'ident' && tok.value === 'function' && tokens[i - 1]?.value !== '.') {
      let p = i + 1;
      if (tokens[p]?.value === '*') p += 1;
      if (tokens[p]?.type === 'ident') p += 1;
      if (tokens[p]?.value === '(') {
        const { args, closeIdx } = extractCallArgs(tokens, p);
        if (tokens[closeIdx + 1]?.value === '{') {
          pendingParams = new Set();
          for (const a of args) {
            for (const name of collectParamNames(a)) pendingParams.add(name);
          }
        }
      }
    } else if (tok.value === '(') {
      const { args, closeIdx } = extractCallArgs(tokens, i);
      if (tokens[closeIdx + 1]?.value === '=>' && tokens[closeIdx + 2]?.value === '{') {
        pendingParams = new Set();
        for (const a of args) {
          for (const name of collectParamNames(a)) pendingParams.add(name);
        }
      }
    } else if (tok.type === 'ident' && tokens[i + 1]?.value === '=>' && tokens[i + 2]?.value === '{') {
      pendingParams = new Set([tok.value]);
    }

    const activeScope = scopeChain[scopeChain.length - 1];
    if (tok.type === 'ident' && ['const', 'let', 'var'].includes(tok.value) && tokens[i - 1]?.value !== '.') {
      let j = i + 1;
      while (j < tokens.length) {
        const id = tokens[j];
        if (id?.type === 'ident') {
          const targetScope = tok.value === 'var' ? moduleScope : activeScope;
          targetScope.declared.add(id.value);
          if (tokens[j + 1]?.value === '=') {
            const rhsStart = j + 2;
            const rhsEnd = findJsDeclRhsEnd(tokens, rhsStart);
            if (isTaintedJsExpression(tokens.slice(rhsStart, rhsEnd), scopeChain)) {
              targetScope.tainted.add(id.value);
            }
            j = rhsEnd;
          }
        }
        if (tokens[j]?.value === ',') {
          j += 1;
          continue;
        }
        break;
      }
      continue;
    }

    if (
      tok.type === 'ident' &&
      tokens[i + 1]?.value === '=' &&
      tokens[i - 1]?.value !== '.' &&
      !['const', 'let', 'var'].includes(tokens[i - 1]?.value || '')
    ) {
      const rhsStart = i + 2;
      const rhsEnd = findJsDeclRhsEnd(tokens, rhsStart);
      if (isTaintedJsExpression(tokens.slice(rhsStart, rhsEnd), scopeChain)) {
        for (let s = scopeChain.length - 1; s >= 0; s -= 1) {
          if (scopeChain[s].declared.has(tok.value)) {
            scopeChain[s].tainted.add(tok.value);
            break;
          }
        }
      }
      continue;
    }

    if (tok.type === 'ident' && tokens[i + 1]?.value === '(' && tokens[i - 1]?.value !== 'function') {
      const fnName = tok.value;
      const single = JS_WRITE_SINGLE_TARGET.has(fnName);
      const both = JS_WRITE_BOTH_TARGETS.has(fnName);
      const dest = JS_WRITE_DEST_TARGET.has(fnName);
      if (!single && !both && !dest) continue;

      const { args } = extractCallArgs(tokens, i + 1);
      const targetsToCheck = [];
      if (single && args[0]) targetsToCheck.push(args[0]);
      if (both) {
        if (args[0]) targetsToCheck.push(args[0]);
        if (args[1]) targetsToCheck.push(args[1]);
      }
      if (dest && args[1]) targetsToCheck.push(args[1]);

      if (targetsToCheck.some((argTokens) => isTaintedJsExpression(argTokens, scopeChain))) {
        violations.push({
          file: relPath,
          line: tok.line,
          call: fnName,
          message: `Write call ${fnName}() targets path derived from plugin location`,
        });
      }
    }
  }

  return violations;
}

function extractSkillShellSnippets(content) {
  const snippets = [];
  const lines = content.split(/\r?\n/);
  let fence = null;
  let blockLines = [];
  let blockStartLine = 1;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    if (!fence) {
      const opened = parseFenceLine(line);
      if (opened) {
        fence = opened;
        blockLines = [];
        blockStartLine = idx + 2;
      }
    } else if (isClosingFence(line, fence)) {
      const lang = fence.info.split(/\s+/)[0].toLowerCase();
      if (['', 'bash', 'sh', 'shell', 'zsh', 'console'].includes(lang)) {
        snippets.push({ startLine: blockStartLine, text: blockLines.join('\n') });
      } else if (lang === 'yaml' || lang === 'yml') {
        const shellCmds = blockLines.filter((l) => /CLAUDE_PLUGIN_ROOT|BASH_SOURCE|\$0/.test(l));
        if (shellCmds.length > 0) {
          snippets.push({ startLine: blockStartLine, text: blockLines.join('\n') });
        }
      }
      fence = null;
    } else {
      blockLines.push(line);
    }
  }

  return snippets;
}

/**
 * Rule 8: ensures no script, SKILL.md snippet, or hook command writes to a plugin-location-derived path.
 */
export function checkNoPluginLocationWrites(pluginRoot) {
  const violations = [];
  const allScripts = walkFiles(pluginRoot, (full) => SCRIPT_EXTENSIONS.has(path.extname(full)));
  const pyFiles = [];

  for (const filePath of allScripts) {
    const relPosix = path.relative(pluginRoot, filePath).split(path.sep).join('/');
    const ext = path.extname(filePath);
    if (JS_EXTENSIONS.has(ext)) {
      if (relPosix === 'vendor/js-yaml.cjs') continue;
      const source = fs.readFileSync(filePath, 'utf8');
      violations.push(...checkJsPluginLocationWrites(source, relPosix));
    } else if (ext === '.py') {
      pyFiles.push(filePath);
    } else if (ext === '.sh') {
      const source = fs.readFileSync(filePath, 'utf8');
      const shellRes = analyzeShellContent(source, filePath, pluginRoot, relPosix);
      violations.push(...shellRes.writeViolations);
    }
  }

  const pyRes = runPythonInspector(pluginRoot, pyFiles);
  violations.push(...pyRes.writeViolations);

  const skillFiles = walkFiles(pluginRoot, (full) => path.basename(full) === 'SKILL.md');
  for (const filePath of skillFiles) {
    const relPosix = path.relative(pluginRoot, filePath).split(path.sep).join('/');
    const content = fs.readFileSync(filePath, 'utf8');
    for (const snippet of extractSkillShellSnippets(content)) {
      const res = analyzeShellContent(snippet.text, filePath, pluginRoot, relPosix);
      for (const v of res.writeViolations) {
        violations.push({ ...v, line: snippet.startLine + v.line - 1 });
      }
    }
  }

  const hooksJson = path.join(pluginRoot, 'hooks', 'hooks.json');
  if (fs.existsSync(hooksJson)) {
    const parsed = JSON.parse(fs.readFileSync(hooksJson, 'utf8'));
    const inspectHooks = (val) => {
      if (typeof val === 'string') {
        const res = analyzeShellContent(val, hooksJson, pluginRoot, 'hooks/hooks.json');
        violations.push(...res.writeViolations);
      } else if (Array.isArray(val)) {
        val.forEach(inspectHooks);
      } else if (val && typeof val === 'object') {
        Object.values(val).forEach(inspectHooks);
      }
    };
    inspectHooks(parsed);
  }

  return violations;
}

function createHelpSandboxHarness() {
  const harnessDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-rules-help-harness-'));
  const shimDir = path.join(harnessDir, 'bin');
  fs.mkdirSync(shimDir, { recursive: true });

  for (const binName of TRAP_BINARIES) {
    const binPath = path.join(shimDir, binName);
    fs.writeFileSync(
      binPath,
      '#!/usr/bin/env bash\nprintf \'%s %s\\n\' "$(basename "$0")" "$*" >> "${CLI_TRAP_MARKER_FILE:?}"\nexit 99\n',
      { mode: 0o755 }
    );
  }

  const netGuardPath = path.join(harnessDir, 'net-guard.mjs');
  const netGuardSource = `
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import dns from 'node:dns';

function block(api) {
  return function blockedNetworkCall() {
    const marker = process.env.NET_GUARD_MARKER_FILE;
    if (marker) {
      fs.appendFileSync(marker, api + '\\n');
    }
    throw new Error('Network access forbidden during --help');
  };
}

globalThis.fetch = block('fetch');
net.Socket.prototype.connect = block('net.Socket.connect');
net.connect = block('net.connect');
net.createConnection = block('net.createConnection');
tls.connect = block('tls.connect');
http.request = block('http.request');
http.get = block('http.get');
https.request = block('https.request');
https.get = block('https.get');
http2.connect = block('http2.connect');
dns.lookup = block('dns.lookup');
dns.resolve = block('dns.resolve');
if (dns.promises) {
  dns.promises.lookup = block('dns.promises.lookup');
}
syncBuiltinESMExports();
`;
  fs.writeFileSync(netGuardPath, netGuardSource, 'utf8');

  return {
    harnessDir,
    shimDir,
    netGuardUrl: pathToFileURL(netGuardPath).href,
    cleanup() {
      fs.rmSync(harnessDir, { recursive: true, force: true });
    },
  };
}

function runScriptHelpIsolated(scriptPath, harness, timeoutMs = 15000) {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-rules-run-'));
  const cwd = path.join(runDir, 'cwd');
  const fakeHome = path.join(runDir, 'home');
  const cliTrapMarker = path.join(runDir, 'cli-trap.log');
  const netTrapMarker = path.join(runDir, 'net-trap.log');
  fs.mkdirSync(cwd);
  fs.mkdirSync(fakeHome);

  const ext = path.extname(scriptPath);
  const command = ext === '.py' ? 'python3' : ext === '.sh' ? 'bash' : process.execPath;
  const args = [scriptPath, '--help'];

  const env = {
    ...process.env,
    HOME: fakeHome,
    XDG_CACHE_HOME: path.join(fakeHome, '.cache'),
    XDG_CONFIG_HOME: path.join(fakeHome, '.config'),
    CLAUDE_GRC_CONFIG_DIR: path.join(fakeHome, '.config', 'claude-grc'),
    HTTP_PROXY: 'http://127.0.0.1:1',
    HTTPS_PROXY: 'http://127.0.0.1:1',
    ALL_PROXY: 'http://127.0.0.1:1',
    NO_PROXY: '',
    http_proxy: 'http://127.0.0.1:1',
    https_proxy: 'http://127.0.0.1:1',
    all_proxy: 'http://127.0.0.1:1',
    no_proxy: '',
    PATH: `${harness.shimDir}${path.delimiter}${process.env.PATH || ''}`,
    NODE_OPTIONS: `--import=${harness.netGuardUrl}`,
    CLI_TRAP_MARKER_FILE: cliTrapMarker,
    NET_GUARD_MARKER_FILE: netTrapMarker,
  };

  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });

    child.on('error', (err) => {
      clearTimeout(timer);
      fs.rmSync(runDir, { recursive: true, force: true });
      resolve({
        status: null,
        signal: null,
        stdout,
        stderr: `${stderr}\n${err.message}`,
        cwdEntries: [],
        homeEntries: [],
        cliTraps: [],
        netTraps: [],
        timedOut,
      });
    });

    child.on('close', (status, signal) => {
      clearTimeout(timer);
      const cwdEntries = fs.existsSync(cwd) ? fs.readdirSync(cwd) : [];
      const homeEntries = fs.existsSync(fakeHome) ? fs.readdirSync(fakeHome) : [];
      const cliTraps = fs.existsSync(cliTrapMarker)
        ? fs.readFileSync(cliTrapMarker, 'utf8').trim().split(/\r?\n/).filter(Boolean)
        : [];
      const netTraps = fs.existsSync(netTrapMarker)
        ? fs.readFileSync(netTrapMarker, 'utf8').trim().split(/\r?\n/).filter(Boolean)
        : [];
      fs.rmSync(runDir, { recursive: true, force: true });
      resolve({
        status,
        signal,
        stdout,
        stderr,
        cwdEntries,
        homeEntries,
        cliTraps,
        netTraps,
        timedOut,
      });
    });
  });
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  async function runNext() {
    while (nextIdx < items.length) {
      const idx = nextIdx;
      nextIdx += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, Math.max(items.length, 1)) }, () => runNext());
  await Promise.all(workers);
  return results;
}

function assertHelpResultClean(res, label) {
  const problems = [];
  if (res.timedOut) problems.push('timed out');
  if (res.status !== 0) problems.push(`exit status=${res.status}`);
  if (res.signal !== null) problems.push(`signal=${res.signal}`);
  if (!res.stdout || res.stdout.trim().length === 0) problems.push('stdout is empty');
  if (res.cwdEntries.length > 0) problems.push(`wrote cwd entries: ${res.cwdEntries.join(', ')}`);
  if (res.homeEntries.length > 0) problems.push(`wrote HOME entries: ${res.homeEntries.join(', ')}`);
  if (res.cliTraps.length > 0) problems.push(`invoked trapped CLI(s): ${res.cliTraps.join('; ')}`);
  if (res.netTraps.length > 0) problems.push(`attempted network API(s): ${res.netTraps.join(', ')}`);
  if (problems.length > 0) {
    const errPreview = res.stderr.trim() ? ` | stderr=${res.stderr.trim().slice(0, 200)}` : '';
    return `${label}: ${problems.join('; ')}${errPreview}`;
  }
  return null;
}

function makeTempPluginTree() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-rules-selftest-'));
  const pluginRoot = path.join(root, 'plugins', 'connectors', 'sample-plugin');
  fs.mkdirSync(path.join(pluginRoot, '.claude-plugin'), { recursive: true });
  fs.mkdirSync(path.join(pluginRoot, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(pluginRoot, 'skills', 'demo'), { recursive: true });
  return {
    root,
    pluginRoot,
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

describe('Plugin rule detector self-tests', () => {
  test('Rule 1: JS comment/regex/template isolation and import enforcement', () => {
    const tree = makeTempPluginTree();
    try {
      fs.mkdirSync(path.join(tree.pluginRoot, 'src'), { recursive: true });
      fs.mkdirSync(path.join(tree.pluginRoot, 'vendor'), { recursive: true });
      fs.writeFileSync(path.join(tree.pluginRoot, 'src', 'helper.js'), 'export const ok = 1;\n');
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'vendor', 'js-yaml.cjs'),
        'require("external-umd-dep-ignored");\n'
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'valid.js'),
        [
          "import fs from 'node:fs/promises';",
          "import path from 'path';",
          "import { ok } from '../src/helper.js';",
          '// import bogus from "commented-pkg";',
          '/* require("block-comment-pkg"); */',
          'const re = /import\\s+[\'"`]/;',
          'const pyCode = `',
          'import boto3',
          'from datetime import datetime',
          'import "tfplan/v2" as tfplan',
          'require("inside-template-text")',
          '`;',
          'const interpOk = `${ok}`;',
          'export { ok } from "../src/helper.js";',
        ].join('\n')
      );
      assert.deepEqual(checkPluginImports(tree.pluginRoot).violations, []);

      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'bad-npm.js'),
        "import yaml from 'js-yaml';\n"
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'bad-escape.js'),
        "import x from '../../other/leak.js';\n"
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'bad-template-expr.js'),
        'const s = `${require("evil-in-interpolation")}`;\n'
      );
      const res = checkPluginImports(tree.pluginRoot);
      assert.equal(res.violations.length, 3);
    } finally {
      tree.cleanup();
    }
  });

  test('Rule 1: Python stdlib/local imports vs external imports and Shell source checks', () => {
    const tree = makeTempPluginTree();
    try {
      fs.writeFileSync(path.join(tree.pluginRoot, 'scripts', 'local_mod.py'), 'VALUE = 42\n');
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'ok.py'),
        'import json\nimport os\nimport local_mod\n'
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'lib.sh'),
        'LIB_OK=1\n'
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'ok.sh'),
        [
          '#!/usr/bin/env bash',
          'ENV_FILE="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors/sample.env"',
          'if [[ -f "$ENV_FILE" ]]; then source "$ENV_FILE"; fi',
          'SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"',
          'source "$SCRIPT_DIR/lib.sh"',
          '# source /etc/not-a-command',
          'echo "Run setup.sh or . other.sh for help"',
          "cat <<'EOF'",
          'source /etc/example',
          'EOF',
          'cat <<-"DOC"',
          '\t. /etc/also-printed',
          '\tDOC',
        ].join('\n')
      );
      assert.deepEqual(checkPluginImports(tree.pluginRoot).violations, []);

      fs.writeFileSync(path.join(tree.pluginRoot, 'scripts', 'bad.py'), 'import requests\n');
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'bad.sh'),
        '#!/usr/bin/env bash\nsource ../../outside.sh\n'
      );
      const res = checkPluginImports(tree.pluginRoot);
      assert.equal(res.violations.length, 2);
    } finally {
      tree.cleanup();
    }
  });

  test('Rule 1: only a real heredoc hides the lines after it', () => {
    const printed = [
      `echo "cat <<'EOF'"`,
      `echo 'cat <<EOF'`,
      'echo "a \\" cat <<EOF"',
      'true # cat <<EOF',
      'grep -q x <<<EOF',
      'grep -q x <<< "EOF"',
      'echo $((1 << EOF))',
      'if (( flags << EOF )); then true; fi',
    ];
    const real = [
      'cat <<EOF',
      `cat <<'EOF'`,
      'cat <<"EOF"',
      'cat <<\\EOF',
      'cat <<-EOF',
      `body="$(cat <<'EOF'`,
      `echo "it's" && cat <<EOF`,
      'if ((1 << 2)); then cat <<EOF',
      'x=${#list} cat <<EOF',
    ];
    const violationsAfter = opener => {
      const tree = makeTempPluginTree();
      try {
        fs.writeFileSync(
          path.join(tree.pluginRoot, 'scripts', 'demo.sh'),
          `#!/usr/bin/env bash\n${opener}\nsource /etc/example\nEOF\n`
        );
        return checkPluginImports(tree.pluginRoot).violations.length;
      } finally {
        tree.cleanup();
      }
    };
    for (const line of printed) assert.equal(violationsAfter(line), 1, `${line} hides the next line`);
    for (const line of real) assert.equal(violationsAfter(line), 0, `${line} is a heredoc`);
  });

  test('Rule 2: heading hierarchy with fenced code blocks and CI exception', () => {
    const tree = makeTempPluginTree();
    try {
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'skills', 'demo', 'SKILL.md'),
        [
          '---',
          'name: demo',
          'description: Demo skill',
          '---',
          '# Demo',
          '',
          'Mention `plugins/frameworks/soc2/` without scripts.',
          '',
          '```yaml',
          '# Heading inside fenced block should be ignored',
          'run: echo "ok"',
          '```',
          '',
          '## Usage',
          '',
          '```bash',
          'node "${CLAUDE_PLUGIN_ROOT}/scripts/run.js"',
          '```',
          '',
          '## CI/CD Integration',
          '',
          '### GitHub Actions',
          '',
          '```bash',
          'node plugins/connectors/sample-plugin/scripts/run.js',
          'node .grc/plugins/personas/engineer/scripts/scan-iac.js',
          '```',
        ].join('\n')
      );
      assert.deepEqual(checkPluginRootInvocations(tree.pluginRoot), []);

      fs.writeFileSync(
        path.join(tree.pluginRoot, 'skills', 'demo', 'SKILL.md'),
        [
          '---',
          'name: demo',
          'description: Demo skill',
          '---',
          '# Demo',
          '',
          '```bash',
          '# CI fake heading inside fenced code',
          '```',
          '',
          '## Setup',
          '',
          '```bash',
          'node plugins/connectors/sample-plugin/scripts/run.js',
          'node .grc/plugins/personas/engineer/scripts/monitor.js',
          'bash plugins/workflows/loop/hooks/stop-hook.sh',
          'node plugins/<cat>/<plugin>/scripts/foo.js',
          '```',
        ].join('\n')
      );
      fs.mkdirSync(path.join(tree.pluginRoot, 'hooks'), { recursive: true });
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'hooks', 'hooks.json'),
        JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'bash plugins/sample/hooks/stop.sh' }] }] } })
      );
      const violations = checkPluginRootInvocations(tree.pluginRoot);
      assert.equal(violations.length, 5);
    } finally {
      tree.cleanup();
    }
  });

  test('Rule 3: --help isolation catches file writes, network calls, CLI traps, and missing shebangs', async () => {
    const tree = makeTempPluginTree();
    const harness = createHelpSandboxHarness();
    try {
      const goodJs = path.join(tree.pluginRoot, 'scripts', 'good.js');
      const helperJs = path.join(tree.pluginRoot, 'scripts', 'helper.js');
      const orphanNoShebang = path.join(tree.pluginRoot, 'scripts', 'orphan.js');
      const writesCwdJs = path.join(tree.pluginRoot, 'scripts', 'writes-cwd.js');
      const writesHomeJs = path.join(tree.pluginRoot, 'scripts', 'writes-home.js');
      const netSwallowJs = path.join(tree.pluginRoot, 'scripts', 'net-swallow.js');
      const cliTrapSh = path.join(tree.pluginRoot, 'scripts', 'trap-cli.sh');

      fs.writeFileSync(helperJs, 'export const MSG = "Usage: good.js --help\\n";\n');
      fs.writeFileSync(goodJs, '#!/usr/bin/env node\nimport { MSG } from "./helper.js";\nprocess.stdout.write(MSG);\n');
      fs.writeFileSync(orphanNoShebang, 'console.log("missing shebang");\n');
      fs.writeFileSync(
        writesCwdJs,
        '#!/usr/bin/env node\nimport fs from "node:fs";\nfs.writeFileSync("leak.txt", "x");\nconsole.log("Usage");\n'
      );
      fs.writeFileSync(
        writesHomeJs,
        '#!/usr/bin/env node\nimport fs from "node:fs";\nimport path from "node:path";\nfs.mkdirSync(path.join(process.env.HOME, ".cache"), { recursive: true });\nconsole.log("Usage");\n'
      );
      fs.writeFileSync(
        netSwallowJs,
        '#!/usr/bin/env node\nawait fetch("https://example.com").catch(() => {});\nconsole.log("Usage");\n'
      );
      fs.writeFileSync(cliTrapSh, '#!/usr/bin/env bash\naws sts get-caller-identity || true\necho "Usage"\n');

      const imported = checkPluginImports(tree.pluginRoot).importedLocalFiles;
      assert.equal(imported.has(fs.realpathSync(helperJs)), true);
      assert.equal(imported.has(fs.realpathSync(orphanNoShebang)), false);

      assert.equal(assertHelpResultClean(await runScriptHelpIsolated(goodJs, harness), 'good.js'), null);
      assert.match(
        assertHelpResultClean(await runScriptHelpIsolated(writesCwdJs, harness), 'writes-cwd.js'),
        /wrote cwd entries: leak\.txt/
      );
      assert.match(
        assertHelpResultClean(await runScriptHelpIsolated(writesHomeJs, harness), 'writes-home.js'),
        /wrote HOME entries: \.cache/
      );
      assert.match(
        assertHelpResultClean(await runScriptHelpIsolated(netSwallowJs, harness), 'net-swallow.js'),
        /attempted network API\(s\): fetch/
      );
      assert.match(
        assertHelpResultClean(await runScriptHelpIsolated(cliTrapSh, harness), 'trap-cli.sh'),
        /invoked trapped CLI\(s\): aws/
      );
    } finally {
      harness.cleanup();
      tree.cleanup();
    }
  });

  test('Rule 4, 5, 6, 7: commands dir, frontmatter, dollar-digit, and marketplace versions', () => {
    const tree = makeTempPluginTree();
    try {
      assert.deepEqual(checkNoCommandsDir(tree.pluginRoot), []);
      fs.mkdirSync(path.join(tree.pluginRoot, 'commands'));
      assert.deepEqual(checkNoCommandsDir(tree.pluginRoot), ['commands']);

      const skillPath = path.join(tree.pluginRoot, 'skills', 'demo', 'SKILL.md');
      fs.writeFileSync(
        skillPath,
        [
          '---',
          'name: demo',
          'description: >',
          '  Multiline YAML description.',
          '---',
          'Cost is \\$1,000 and use $ARGUMENTS with `awk \'{print \\$1}\'`.',
        ].join('\n')
      );
      assert.deepEqual(checkSkillFrontmatter(tree.pluginRoot), []);
      assert.deepEqual(checkSkillDollarDigit(tree.pluginRoot), []);

      fs.writeFileSync(
        skillPath,
        ['---', 'name: demo # skill name', 'description: "Quoted #1 description" # trailing comment', '---', 'Body'].join('\n')
      );
      assert.deepEqual(checkSkillFrontmatter(tree.pluginRoot), []);
      fs.writeFileSync(
        skillPath,
        ['---', "name: 'demo'", 'description: # empty value with a comment', '---', 'Body'].join('\n')
      );
      assert.equal(checkSkillFrontmatter(tree.pluginRoot).length, 1);

      fs.writeFileSync(
        skillPath,
        ['---', 'name: wrong-name', 'description: ""', '---', 'Bad $0 and \\\\$1 arg'].join('\n')
      );
      const fmViolations = checkSkillFrontmatter(tree.pluginRoot);
      assert.equal(fmViolations.length, 2);
      const ddViolations = checkSkillDollarDigit(tree.pluginRoot);
      assert.equal(ddViolations.length, 1);
      assert.equal(ddViolations[0].line, 5);

      fs.writeFileSync(
        skillPath,
        ['---', 'name: demo', 'description: Demo', '---', 'node x.js $ARGUMENTS', 'node x.js "$ARGUMENTS"'].join('\n')
      );
      assert.deepEqual(checkSkillQuotedArguments(tree.pluginRoot).map((v) => v.line), [6]);

      fs.mkdirSync(path.join(tree.root, '.claude-plugin'), { recursive: true });
      fs.writeFileSync(
        path.join(tree.root, '.claude-plugin', 'marketplace.json'),
        JSON.stringify({
          metadata: { version: '1.2.3' },
          plugins: [{ name: 'sample-plugin', source: './plugins/connectors/sample-plugin' }],
        })
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, '.claude-plugin', 'plugin.json'),
        JSON.stringify({ name: 'sample-plugin', version: '1.2.3' })
      );
      assert.deepEqual(checkMarketplaceVersions(tree.root), []);

      fs.writeFileSync(
        path.join(tree.root, '.claude-plugin', 'marketplace.json'),
        JSON.stringify({
          metadata: { version: '1.2.3' },
          plugins: [{ name: 'sample-plugin', source: './plugins/connectors/sample-plugin', version: '1.2.3' }],
        })
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, '.claude-plugin', 'plugin.json'),
        JSON.stringify({ name: 'sample-plugin', version: '0.1.0' })
      );
      assert.equal(checkMarketplaceVersions(tree.root).length, 2);
    } finally {
      tree.cleanup();
    }
  });

  test('Rule 8: static taint tracking across JS, Python, and Shell allows reads and catches writes', () => {
    const tree = makeTempPluginTree();
    try {
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'safe.js'),
        [
          'import fs from "node:fs";',
          'import path from "node:path";',
          'import { fileURLToPath } from "node:url";',
          'const __filename = fileURLToPath(import.meta.url);',
          'const __dirname = path.dirname(__filename);',
          'const cfg = path.join(__dirname, "../config.yaml");',
          'const data = fs.readFileSync(cfg, "utf8");',
          'fs.copyFileSync(cfg, path.join(process.cwd(), "config.yaml"));',
          'function writeShadowed(cfg) { fs.writeFileSync(cfg, "safe-param"); }',
          'function saveCwd() { const target = path.join(process.cwd(), "out.json"); fs.writeFileSync(target, data); }',
        ].join('\n')
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'safe.py'),
        [
          'from pathlib import Path',
          'cfg = Path(__file__).resolve().parent / "data.json"',
          'with open(cfg, "r") as f:',
          '    _ = f.read()',
          'def write_param(cfg):',
          '    Path(cfg).write_text("safe-param")',
          'Path("out.txt").write_text("ok")',
        ].join('\n')
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'safe.sh'),
        [
          '#!/usr/bin/env bash',
          'SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"',
          'cat "$SCRIPT_DIR/template.txt" > ./output.txt',
          'cp "${CLAUDE_PLUGIN_ROOT}/examples/demo.yaml" ./demo.yaml',
        ].join('\n')
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'skills', 'demo', 'SKILL.md'),
        [
          '---',
          'name: demo',
          'description: Safe copy',
          '---',
          '```bash',
          'cp "${CLAUDE_PLUGIN_ROOT}/examples/demo.yaml" ./demo.yaml',
          '```',
        ].join('\n')
      );
      assert.deepEqual(checkNoPluginLocationWrites(tree.pluginRoot), []);

      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'bad.js'),
        [
          'import fs from "node:fs";',
          'import path from "node:path";',
          'const outDir = path.join(__dirname, "../cache");',
          'const outFile = path.join(outDir, "result.json");',
          'fs.mkdirSync(outDir, { recursive: true });',
          'fs.writeFileSync(outFile, "{}");',
          'fs.copyFileSync("./local.json", path.join(import.meta.dirname, "copied.json"));',
          'fs.writeFileSync(path.join(process.env.CLAUDE_PLUGIN_ROOT, "out.json"), "{}");',
        ].join('\n')
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'bad.py'),
        [
          'from pathlib import Path',
          'import os, zipfile, shutil',
          'base = Path(__file__).parent / "out"',
          'if True:',
          '    os.makedirs(base, exist_ok=True)',
          '(base / "a.txt").write_text("bad")',
          'with open(str(base / "b.txt"), "w") as fh: fh.write("bad")',
          'with zipfile.ZipFile(base / "z.zip", "w") as zf: pass',
          'shutil.copy("./x.txt", base / "x.txt")',
        ].join('\n')
      );
      fs.writeFileSync(
        path.join(tree.pluginRoot, 'scripts', 'bad.sh'),
        [
          '#!/usr/bin/env bash',
          'PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"',
          'echo "x" > "$PLUGIN_DIR/state.txt"',
          'mkdir -p "${CLAUDE_PLUGIN_ROOT}/cache"',
          'cp ./a.txt "$PLUGIN_DIR/a.txt"',
        ].join('\n')
      );
      const writeViolations = checkNoPluginLocationWrites(tree.pluginRoot);
      assert.equal(writeViolations.length, 12);
    } finally {
      tree.cleanup();
    }
  });
});

describe('Repository-wide plugin rules enforcement', () => {
  const plugins = discoverPlugins();
  let helpHarness;

  before(() => {
    helpHarness = createHelpSandboxHarness();
  });

  after(() => {
    helpHarness?.cleanup();
  });

  test('Rule 1: every plugin has self-contained imports', () => {
    const failures = [];
    for (const plugin of plugins) {
      const { violations } = checkPluginImports(plugin.root);
      for (const v of violations) {
        failures.push(`${plugin.relRoot}/${v.file}:${v.line} — ${v.message}`);
      }
    }
    assert.equal(failures.length, 0, `Rule 1 import violations (${failures.length}):\n${failures.join('\n')}`);
  });

  test('Rule 2: skills and hooks invoke scripts via ${CLAUDE_PLUGIN_ROOT} outside CI sections', () => {
    const failures = [];
    for (const plugin of plugins) {
      for (const v of checkPluginRootInvocations(plugin.root)) {
        failures.push(`${plugin.relRoot}/${v.file}:${v.line} — ${v.match} (${v.snippet})`);
      }
    }
    assert.equal(failures.length, 0, `Rule 2 invocation violations (${failures.length}):\n${failures.join('\n')}`);
  });

  test('Rule 3: every CLI script handles --help cleanly and non-shebang scripts are imported helpers', async () => {
    const cliScripts = [];
    const missingShebangUnimported = [];

    for (const plugin of plugins) {
      const scriptsDir = path.join(plugin.root, 'scripts');
      if (!fs.existsSync(scriptsDir)) continue;
      const { importedLocalFiles } = checkPluginImports(plugin.root);
      const scriptFiles = walkFiles(scriptsDir, (full) => SCRIPT_EXTENSIONS.has(path.extname(full)));

      for (const scriptPath of scriptFiles) {
        if (hasShebang(scriptPath)) {
          cliScripts.push({ plugin, scriptPath, relPath: path.relative(REPO_ROOT, scriptPath) });
        } else {
          const realScript = fs.realpathSync(scriptPath);
          if (!importedLocalFiles.has(realScript)) {
            missingShebangUnimported.push(path.relative(REPO_ROOT, scriptPath));
          }
        }
      }
    }

    const helpFailures = [];
    const results = await runPool(cliScripts, 8, async (item) => {
      const res = await runScriptHelpIsolated(item.scriptPath, helpHarness);
      return assertHelpResultClean(res, item.relPath);
    });
    for (const failure of results) {
      if (failure) helpFailures.push(failure);
    }

    const allFailures = [
      ...missingShebangUnimported.map((p) => `${p}: missing #! shebang on line 1 and not imported by any script in the same plugin`),
      ...helpFailures,
    ];
    assert.equal(allFailures.length, 0, `Rule 3 --help violations (${allFailures.length}):\n${allFailures.join('\n')}`);
  });

  test('Rule 4: no commands/ directory exists anywhere under plugins/', () => {
    const dirs = checkNoCommandsDir(PLUGINS_DIR);
    assert.equal(dirs.length, 0, `Rule 4 commands/ directories found:\n${dirs.join('\n')}`);
  });

  test('Rule 5: every skill has SKILL.md with valid name and description frontmatter', () => {
    const failures = [];
    for (const plugin of plugins) {
      for (const v of checkSkillFrontmatter(plugin.root)) {
        failures.push(`${plugin.relRoot}/${v.file} — ${v.message}`);
      }
    }
    assert.equal(failures.length, 0, `Rule 5 frontmatter violations (${failures.length}):\n${failures.join('\n')}`);
  });

  test('Rule 6: no unescaped literal $<digit> in SKILL.md', () => {
    const failures = [];
    for (const plugin of plugins) {
      for (const v of checkSkillDollarDigit(plugin.root)) {
        failures.push(`${plugin.relRoot}/${v.file}:${v.line} — ${v.snippet}`);
      }
    }
    assert.equal(failures.length, 0, `Rule 6 dollar-digit violations (${failures.length}):\n${failures.join('\n')}`);
  });

  test('Rule 6: SKILL.md passes $ARGUMENTS without quotes', () => {
    const failures = plugins.flatMap((plugin) =>
      checkSkillQuotedArguments(plugin.root).map((v) => `${plugin.relRoot}/${v.file}:${v.line} — ${v.snippet}`)
    );
    assert.equal(failures.length, 0, `Rule 6 quoted $ARGUMENTS (${failures.length}):\n${failures.join('\n')}`);
  });

  test('Rule 7: plugin.json versions match marketplace metadata.version', () => {
    const violations = checkMarketplaceVersions(REPO_ROOT);
    const messages = violations.map((v) => `${v.file} — ${v.message}`);
    assert.equal(messages.length, 0, `Rule 7 version violations (${messages.length}):\n${messages.join('\n')}`);
  });

  test('Rule 8: no plugin output written to plugin-location-derived paths', () => {
    const failures = [];
    for (const plugin of plugins) {
      for (const v of checkNoPluginLocationWrites(plugin.root)) {
        failures.push(`${plugin.relRoot}/${v.file}:${v.line} — ${v.message}`);
      }
    }
    assert.equal(failures.length, 0, `Rule 8 plugin-write violations (${failures.length}):\n${failures.join('\n')}`);
  });
});
