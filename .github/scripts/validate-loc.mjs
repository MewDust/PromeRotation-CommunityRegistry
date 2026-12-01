#!/usr/bin/env node
// Validation script for PromeRotation-CommunityRegistry/Loc/*.json
// Runs locally (`node .github/scripts/validate-loc.mjs`) and in GitHub Actions (read-only check).

import fs from 'node:fs';
import path from 'node:path';

const MAX_CATALOG_BYTES = 1024 * 1024; // 1 MiB
const SOURCE_FILE = 'zh-CN.json';
const COMMON_PAGE = '通用';
const BCP47_JSON_RE = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?\.json$/;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const URL_RE = /(?:https?:\/\/|discord\.gg\/|www\.)[^\s"'<>）)\]]+/gi;

const COMMON_FILENAME_HINTS = new Map([
  ['jp.json', 'ja.json'],
  ['kr.json', 'ko.json'],
  ['cn.json', 'zh-CN.json'],
  ['zh.json', 'zh-CN.json'],
  ['zh-cn.json', 'zh-CN.json'],
  ['zh_cn.json', 'zh-CN.json'],
  ['tw.json', 'zh-TW.json'],
  ['zh-tw.json', 'zh-TW.json'],
  ['zh_tw.json', 'zh-TW.json'],
  ['hk.json', 'zh-HK.json'],
  ['zh-hk.json', 'zh-HK.json'],
  ['zh_hk.json', 'zh-HK.json'],
  ['en-us.json', 'en.json'],
  ['en_us.json', 'en.json'],
]);

const MAINTAINER_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

function parseArgs(argv) {
  let locDir = path.resolve(process.cwd(), 'Loc');
  let changedFilesPath = process.env.CHANGED_FILES_FILE || '';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--loc-dir' && argv[i + 1]) {
      locDir = path.resolve(argv[++i]);
    } else if (argv[i] === '--changed-files' && argv[i + 1]) {
      changedFilesPath = argv[++i];
    } else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('Usage: node .github/scripts/validate-loc.mjs [--loc-dir <dir>] [--changed-files <file>]');
      process.exit(0);
    }
  }
  return { locDir, changedFilesPath };
}

function loadChangedFiles(changedFilesPath) {
  let raw = '';
  if (changedFilesPath && fs.existsSync(changedFilesPath)) {
    raw = fs.readFileSync(changedFilesPath, 'utf8');
  } else if (process.env.CHANGED_FILES) {
    raw = process.env.CHANGED_FILES;
  } else {
    return null;
  }
  const files = raw
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\\/g, '/'))
    .filter(Boolean);
  return new Set(files);
}

function loadPrLabels() {
  const raw = (process.env.PR_LABELS || '').trim();
  if (!raw) return new Set();
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.map((x) => String(x).toLowerCase()));
      }
    } catch {
      // fall through to comma split
    }
  }
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

function escapeGitHubAnnotation(msg) {
  return msg.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

class Reporter {
  constructor() {
    this.errors = [];
    this.warnings = [];
    this.isActions = process.env.GITHUB_ACTIONS === 'true';
  }

  error(file, message, line = null) {
    this.errors.push({ file, message, line });
    const loc = line ? `${file}:${line}` : file;
    if (this.isActions) {
      const props = line ? `file=${file},line=${line}` : `file=${file}`;
      console.error(`::error ${props}::${escapeGitHubAnnotation(message)}`);
    } else {
      console.error(`[ERROR] ${loc} - ${message}`);
    }
  }

  warn(file, message, line = null) {
    this.warnings.push({ file, message, line });
    const loc = line ? `${file}:${line}` : file;
    if (this.isActions) {
      const props = line ? `file=${file},line=${line}` : `file=${file}`;
      console.warn(`::warning ${props}::${escapeGitHubAnnotation(message)}`);
    } else {
      console.warn(`[WARN] ${loc} - ${message}`);
    }
  }
}

// Strict RFC 8259 JSON parser that tracks line numbers and detects duplicate keys at every object level.
function parseJsonWithLocations(text) {
  let i = 0;
  let line = 1;
  let col = 1;
  const len = text.length;
  const duplicates = [];

  function fail(msg) {
    const err = new SyntaxError(`${msg} (line ${line}, col ${col})`);
    err.line = line;
    err.col = col;
    throw err;
  }

  function advance() {
    const ch = text[i++];
    if (ch === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  }

  function skipWs() {
    while (i < len) {
      const ch = text[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        advance();
      } else {
        break;
      }
    }
  }

  function parseString() {
    const startLine = line;
    if (advance() !== '"') fail('Expected string');
    let out = '';
    while (i < len) {
      const ch = advance();
      if (ch === '"') return { value: out, line: startLine };
      if (ch === '\\') {
        if (i >= len) fail('Unterminated escape sequence');
        const esc = advance();
        switch (esc) {
          case '"': out += '"'; break;
          case '\\': out += '\\'; break;
          case '/': out += '/'; break;
          case 'b': out += '\b'; break;
          case 'f': out += '\f'; break;
          case 'n': out += '\n'; break;
          case 'r': out += '\r'; break;
          case 't': out += '\t'; break;
          case 'u': {
            const hex = text.slice(i, i + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('Invalid Unicode escape');
            for (let k = 0; k < 4; k++) advance();
            out += String.fromCharCode(Number.parseInt(hex, 16));
            break;
          }
          default:
            fail(`Invalid escape sequence \\${esc}`);
        }
      } else if (ch.charCodeAt(0) < 0x20) {
        fail('Unescaped control character in string');
      } else {
        out += ch;
      }
    }
    fail('Unterminated string');
  }

  function parseNumber() {
    const start = i;
    if (text[i] === '-') advance();
    if (text[i] === '0') {
      advance();
    } else if (text[i] >= '1' && text[i] <= '9') {
      while (i < len && text[i] >= '0' && text[i] <= '9') advance();
    } else {
      fail('Invalid number');
    }
    if (text[i] === '.') {
      advance();
      if (!(text[i] >= '0' && text[i] <= '9')) fail('Invalid fractional number');
      while (i < len && text[i] >= '0' && text[i] <= '9') advance();
    }
    if (text[i] === 'e' || text[i] === 'E') {
      advance();
      if (text[i] === '+' || text[i] === '-') advance();
      if (!(text[i] >= '0' && text[i] <= '9')) fail('Invalid exponent');
      while (i < len && text[i] >= '0' && text[i] <= '9') advance();
    }
    return Number(text.slice(start, i));
  }

  function parseLiteral(word, val) {
    for (let k = 0; k < word.length; k++) {
      if (text[i] !== word[k]) fail(`Unexpected token while reading ${word}`);
      advance();
    }
    return val;
  }

  function parseArray(pathParts) {
    advance(); // '['
    skipWs();
    const arr = [];
    if (text[i] === ']') {
      advance();
      return arr;
    }
    while (true) {
      skipWs();
      arr.push(parseValue(pathParts));
      skipWs();
      if (text[i] === ',') {
        advance();
      } else if (text[i] === ']') {
        advance();
        return arr;
      } else {
        fail('Expected , or ] in array');
      }
    }
  }

  function parseObject(pathParts, keyLines) {
    advance(); // '{'
    skipWs();
    const obj = Object.create(null);
    const seen = new Map();
    if (text[i] === '}') {
      advance();
      return obj;
    }
    while (true) {
      skipWs();
      if (text[i] !== '"') fail('Expected string key in object');
      const keyToken = parseString();
      const key = keyToken.value;
      if (seen.has(key)) {
        duplicates.push({
          path: [...pathParts, key].join(' / '),
          firstLine: seen.get(key),
          line: keyToken.line,
        });
      } else {
        seen.set(key, keyToken.line);
      }
      if (keyLines) {
        const keyId = pathParts.length === 0 ? key : `${pathParts[0]}\u0000${key}`;
        keyLines.set(keyId, keyToken.line);
      }
      skipWs();
      if (text[i] !== ':') fail('Expected : after object key');
      advance();
      skipWs();
      obj[key] = parseValue([...pathParts, key], keyLines);
      skipWs();
      if (text[i] === ',') {
        advance();
      } else if (text[i] === '}') {
        advance();
        return obj;
      } else {
        fail('Expected , or } in object');
      }
    }
  }

  function parseValue(pathParts, keyLines) {
    skipWs();
    if (i >= len) fail('Unexpected end of JSON');
    const ch = text[i];
    if (ch === '{') return parseObject(pathParts, keyLines);
    if (ch === '[') return parseArray(pathParts);
    if (ch === '"') return parseString().value;
    if (ch === 't') return parseLiteral('true', true);
    if (ch === 'f') return parseLiteral('false', false);
    if (ch === 'n') return parseLiteral('null', null);
    if (ch === '-' || (ch >= '0' && ch <= '9')) return parseNumber();
    fail(`Unexpected character '${ch}'`);
  }

  const keyLines = new Map();
  const value = parseValue([], keyLines);
  skipWs();
  if (i < len) fail('Unexpected trailing content after JSON root');
  // Sanity-check against native JSON.parse.
  JSON.parse(text);
  return { value, keyLines, duplicates };
}

// Replicates .NET CompositeFormat.Parse + HostCatalog.UsesAllArguments
function parseCompositeFormat(text) {
  const hasBraces = text.includes('{') || text.includes('}');
  if (!hasBraces) {
    return {
      hasBraces: false,
      valid: true,
      minCount: 0,
      usesAll: true,
      specsByIndex: new Map(),
      reason: null,
    };
  }

  const indices = new Set();
  const specsByIndex = new Map();
  let maxIndex = -1;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];
    if (ch === '{') {
      if (i + 1 < text.length && text[i + 1] === '{') {
        i += 2;
        continue;
      }
      i++;
      const idxStart = i;
      while (i < text.length && text[i] >= '0' && text[i] <= '9') i++;
      if (i === idxStart) {
        return { hasBraces: true, valid: false, minCount: 0, usesAll: false, specsByIndex, reason: 'missing index after {' };
      }
      const index = Number.parseInt(text.slice(idxStart, i), 10);
      if (index > 1_000_000) {
        return { hasBraces: true, valid: false, minCount: 0, usesAll: false, specsByIndex, reason: 'placeholder index out of range' };
      }

      let alignment = '';
      if (i < text.length && text[i] === ',') {
        i++;
        while (i < text.length && text[i] === ' ') i++;
        const aStart = i;
        if (i < text.length && text[i] === '-') i++;
        const digitsStart = i;
        while (i < text.length && text[i] >= '0' && text[i] <= '9') i++;
        if (i === digitsStart) {
          return { hasBraces: true, valid: false, minCount: 0, usesAll: false, specsByIndex, reason: 'invalid alignment specifier' };
        }
        alignment = ',' + text.slice(aStart, i);
        while (i < text.length && text[i] === ' ') i++;
      }

      let format = '';
      if (i < text.length && text[i] === ':') {
        i++;
        const fStart = i;
        while (i < text.length && text[i] !== '}') {
          if (text[i] === '{') {
            return { hasBraces: true, valid: false, minCount: 0, usesAll: false, specsByIndex, reason: 'unescaped { inside format specifier' };
          }
          i++;
        }
        format = ':' + text.slice(fStart, i);
      }

      if (i >= text.length || text[i] !== '}') {
        return { hasBraces: true, valid: false, minCount: 0, usesAll: false, specsByIndex, reason: 'unclosed {' };
      }
      i++;

      indices.add(index);
      if (index > maxIndex) maxIndex = index;
      const spec = alignment + format;
      if (!specsByIndex.has(index)) specsByIndex.set(index, new Set());
      specsByIndex.get(index).add(spec);
    } else if (ch === '}') {
      if (i + 1 < text.length && text[i + 1] === '}') {
        i += 2;
        continue;
      }
      return { hasBraces: true, valid: false, minCount: 0, usesAll: false, specsByIndex, reason: 'unescaped }' };
    } else {
      i++;
    }
  }

  const minCount = maxIndex + 1;
  const usesAll = indices.size === minCount;
  return {
    hasBraces: true,
    valid: true,
    minCount,
    usesAll,
    specsByIndex,
    reason: usesAll ? null : 'skipped placeholder index',
  };
}

function extractUrls(text) {
  const matches = text.match(URL_RE);
  if (!matches) return new Set();
  return new Set(matches.map((u) => u.toLowerCase()));
}

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function walkFiles(dir, baseDir = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      results.push({ type: 'dir', rel, full });
      results.push(...walkFiles(full, baseDir));
    } else {
      results.push({ type: 'file', rel, full });
    }
  }
  return results;
}

function readAndParseCatalog(fullPath, relRepoPath, reporter) {
  const buf = fs.readFileSync(fullPath);
  if (buf.length > MAX_CATALOG_BYTES) {
    reporter.error(
      relRepoPath,
      `词库文件超过大小限制 (${buf.length} bytes > ${MAX_CATALOG_BYTES} bytes)。 / Catalog file exceeds maximum size (${buf.length} > ${MAX_CATALOG_BYTES} bytes).`,
    );
    return null;
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    reporter.error(
      relRepoPath,
      '文件包含 UTF-8 BOM，请保存为 UTF-8（无 BOM）编码。 / File has a UTF-8 BOM; please save as UTF-8 without BOM.',
      1,
    );
    return null;
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    reporter.error(relRepoPath, '文件不是合法的 UTF-8 编码。 / File is not valid UTF-8.');
    return null;
  }

  let parsed;
  try {
    parsed = parseJsonWithLocations(text);
  } catch (err) {
    reporter.error(relRepoPath, `JSON 语法错误：${err.message} / Invalid JSON: ${err.message}`, err.line || 1);
    return null;
  }

  for (const dup of parsed.duplicates) {
    reporter.error(
      relRepoPath,
      `存在重复键 "${dup.path}"（首次出现在第 ${dup.firstLine} 行）。 / Duplicate key "${dup.path}" (first defined on line ${dup.firstLine}).`,
      dup.line,
    );
  }

  if (!isPlainObject(parsed.value)) {
    reporter.error(relRepoPath, '词库根节点必须是 JSON 对象。 / Root JSON value must be an object.', 1);
    return null;
  }

  return parsed;
}

function main() {
  const { locDir, changedFilesPath } = parseArgs(process.argv.slice(2));
  const reporter = new Reporter();
  const changedFiles = loadChangedFiles(changedFilesPath);
  const eventName = process.env.GITHUB_EVENT_NAME || '';
  const authorAssoc = (process.env.PR_AUTHOR_ASSOCIATION || '').toUpperCase();
  const prLabels = loadPrLabels();

  if (!fs.existsSync(locDir)) {
    reporter.error('Loc', '未找到 Loc 目录。 / Loc directory not found.');
    process.exit(1);
  }

  // 1. Check whether a translation PR modified Loc/zh-CN.json without maintainer permission.
  const zhChanged = changedFiles !== null && changedFiles.has(`Loc/${SOURCE_FILE}`);
  if (eventName === 'pull_request' && zhChanged) {
    const canEditSource =
      MAINTAINER_ASSOCIATIONS.has(authorAssoc) || prLabels.has('allow-zh-source-update');
    if (!canEditSource) {
      reporter.error(
        `Loc/${SOURCE_FILE}`,
        '翻译 PR 请勿修改 Loc/zh-CN.json（中文模板由宿主源码同步维护）；请改为编辑 Loc/en.json 或新增目标语言文件（如 Loc/ja.json）。 / Do not modify Loc/zh-CN.json in translation PRs; edit Loc/en.json or add a target language file such as Loc/ja.json instead.',
      );
    }
  }

  // 2. Inspect all entries under Loc/ for invalid files, subdirectories, or filenames.
  const entries = walkFiles(locDir);
  const catalogFiles = [];
  for (const item of entries) {
    const relRepoPath = `Loc/${item.rel}`;
    if (item.type === 'dir') {
      reporter.error(
        relRepoPath,
        'Loc 目录下不应包含子目录，语言文件请直接放在 Loc/ 根目录。 / Subdirectories are not allowed under Loc/; place language files directly in Loc/.',
      );
      continue;
    }
    if (item.rel === 'README.md') continue;
    if (item.rel.includes('/')) continue; // already reported parent dir

    const lower = item.rel.toLowerCase();
    if (lower === 'custom.json') {
      reporter.error(
        relRepoPath,
        'Loc/custom.json 仅供本地预览，请勿提交到仓库；请重命名为标准 BCP-47 语言代码（如 en.json、ja.json）。 / Loc/custom.json is for local preview only; rename to a standard BCP-47 tag (e.g., en.json, ja.json).',
      );
      continue;
    }
    if (!item.rel.endsWith('.json')) {
      reporter.error(
        relRepoPath,
        `Loc 目录下仅允许 README.md 与语言词库 .json 文件（发现 ${item.rel}）。 / Only README.md and <lang>.json catalogs are allowed under Loc/ (found ${item.rel}).`,
      );
      continue;
    }
    if (COMMON_FILENAME_HINTS.has(lower) && item.rel !== COMMON_FILENAME_HINTS.get(lower)) {
      const suggested = COMMON_FILENAME_HINTS.get(lower);
      reporter.error(
        relRepoPath,
        `文件名不符合标准 BCP-47 语言代码：请将 ${item.rel} 重命名为 ${suggested}。 / Non-standard BCP-47 filename: rename ${item.rel} to ${suggested}.`,
      );
      continue;
    }
    if (!BCP47_JSON_RE.test(item.rel)) {
      reporter.error(
        relRepoPath,
        `文件名 "${item.rel}" 不符合 BCP-47 语言代码格式（示例：en.json、ja.json、zh-TW.json）。 / Filename "${item.rel}" is not a valid BCP-47 language tag (e.g., en.json, ja.json, zh-TW.json).`,
      );
      continue;
    }
    catalogFiles.push({ name: item.rel, relRepoPath, fullPath: item.full });
  }

  catalogFiles.sort((a, b) => a.name.localeCompare(b.name));

  // 3. Load and validate source template Loc/zh-CN.json and ensure official Loc/en.json exists.
  const sourcePath = path.join(locDir, SOURCE_FILE);
  if (!fs.existsSync(sourcePath)) {
    reporter.error(`Loc/${SOURCE_FILE}`, '缺少中文模板文件 Loc/zh-CN.json。 / Missing source template Loc/zh-CN.json.');
    process.exit(1);
  }
  if (!fs.existsSync(path.join(locDir, 'en.json'))) {
    reporter.error('Loc/en.json', '缺少官方英文词库 Loc/en.json，请勿删除。 / Official English catalog Loc/en.json is missing and must not be deleted.');
  }

  const zhParsed = readAndParseCatalog(sourcePath, `Loc/${SOURCE_FILE}`, reporter);
  if (!zhParsed) {
    process.exit(1);
  }

  const zhData = zhParsed.value;
  if (!isPlainObject(zhData[COMMON_PAGE])) {
    reporter.error(
      `Loc/${SOURCE_FILE}`,
      `模板缺少必需的 "${COMMON_PAGE}" 公共回退页。 / Source template is missing the required "${COMMON_PAGE}" fallback page.`,
      1,
    );
  }

  const sourceContract = new Map(); // `${page}\0${key}` -> { text, fmt, urls }
  let totalSourceEntries = 0;

  for (const [page, pageVal] of Object.entries(zhData)) {
    const pageLine = zhParsed.keyLines.get(page) || 1;
    if (!isPlainObject(pageVal)) {
      reporter.error(
        `Loc/${SOURCE_FILE}`,
        `页面 "${page}" 的值必须是 JSON 对象。 / Page "${page}" must be a JSON object.`,
        pageLine,
      );
      continue;
    }
    for (const [key, val] of Object.entries(pageVal)) {
      const entryLine = zhParsed.keyLines.get(`${page}\u0000${key}`) || pageLine;
      if (typeof val !== 'string' || val.trim().length === 0) {
        reporter.error(
          `Loc/${SOURCE_FILE}`,
          `条目 "${page}/${key}" 的值必须是非空字符串。 / Entry "${page}/${key}" must be a non-empty string.`,
          entryLine,
        );
        continue;
      }
      if (CONTROL_CHAR_RE.test(val)) {
        reporter.error(
          `Loc/${SOURCE_FILE}`,
          `条目 "${page}/${key}" 包含非法控制字符。 / Entry "${page}/${key}" contains invalid control characters.`,
          entryLine,
        );
      }
      const fmt = parseCompositeFormat(val);
      if (fmt.hasBraces && (!fmt.valid || !fmt.usesAll)) {
        reporter.error(
          `Loc/${SOURCE_FILE}`,
          `模板条目 "${page}/${key}" 占位符语法异常 (${fmt.reason})。 / Source entry "${page}/${key}" has invalid placeholder syntax (${fmt.reason}).`,
          entryLine,
        );
      }
      sourceContract.set(`${page}\u0000${key}`, {
        text: val,
        fmt,
        urls: extractUrls(val),
      });
      totalSourceEntries++;
    }
  }

  // 4. Validate each target language catalog against Loc/zh-CN.json.
  const summaryRows = [];
  summaryRows.push({
    file: SOURCE_FILE,
    status: 'Source template',
    translated: totalSourceEntries,
    total: totalSourceEntries,
    unknown: 0,
    changed: zhChanged,
  });

  for (const catalog of catalogFiles) {
    if (catalog.name === SOURCE_FILE) continue;

    const isChanged = changedFiles === null || changedFiles.has(catalog.relRepoPath);
    const reportStrict = (msg, line) => {
      if (isChanged) reporter.error(catalog.relRepoPath, msg, line);
      else reporter.warn(catalog.relRepoPath, `[untouched] ${msg}`, line);
    };

    const errorsBefore = reporter.errors.length;
    const parsed = readAndParseCatalog(catalog.fullPath, catalog.relRepoPath, reporter);
    if (!parsed) {
      summaryRows.push({
        file: catalog.name,
        status: 'Invalid JSON',
        translated: 0,
        total: totalSourceEntries,
        unknown: 0,
        changed: isChanged,
      });
      continue;
    }

    let translatedCount = 0;
    let unknownCount = 0;

    for (const [page, pageVal] of Object.entries(parsed.value)) {
      const pageLine = parsed.keyLines.get(page) || 1;
      if (!isPlainObject(pageVal)) {
        reportStrict(`页面 "${page}" 的值必须是 JSON 对象。 / Page "${page}" must be a JSON object.`, pageLine);
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(zhData, page)) {
        unknownCount++;
        reportStrict(
          `未知页面 "${page}"（不在 Loc/zh-CN.json 中）。 / Unknown page "${page}" (not present in Loc/zh-CN.json).`,
          pageLine,
        );
        continue;
      }

      for (const [key, val] of Object.entries(pageVal)) {
        const entryLine = parsed.keyLines.get(`${page}\u0000${key}`) || pageLine;
        const id = `${page}\u0000${key}`;
        const source = sourceContract.get(id);
        if (!source) {
          unknownCount++;
          reportStrict(
            `未知或已废弃的键 "${page}/${key}"（不在 Loc/zh-CN.json 中）。 / Unknown or retired key "${page}/${key}" (not in Loc/zh-CN.json).`,
            entryLine,
          );
          continue;
        }

        if (typeof val !== 'string' || val.trim().length === 0) {
          reportStrict(
            `条目 "${page}/${key}" 必须是非空字符串（未翻译条目请直接省略，不要留空）。 / Entry "${page}/${key}" must be a non-empty string (omit untranslated keys instead of leaving them blank).`,
            entryLine,
          );
          continue;
        }

        if (CONTROL_CHAR_RE.test(val)) {
          reportStrict(
            `条目 "${page}/${key}" 包含非法控制字符。 / Entry "${page}/${key}" contains invalid control characters.`,
            entryLine,
          );
          continue;
        }

        const trFmt = parseCompositeFormat(val);
        if (source.fmt.valid && source.fmt.minCount > 0) {
          if (!trFmt.valid) {
            reportStrict(
              `条目 "${page}/${key}" 占位符语法错误 (${trFmt.reason})。 / Entry "${page}/${key}" has invalid placeholder syntax (${trFmt.reason}).`,
              entryLine,
            );
          } else if (trFmt.minCount !== source.fmt.minCount || !trFmt.usesAll) {
            reportStrict(
              `条目 "${page}/${key}" 占位符参数数量或编号不匹配（期望使用 0..${source.fmt.minCount - 1} 共 ${source.fmt.minCount} 个参数）。 / Entry "${page}/${key}" placeholder mismatch (expected all indices 0..${source.fmt.minCount - 1}).`,
              entryLine,
            );
          } else {
            // Verify per-argument format specifiers match source.
            for (const [idx, expectedSpecs] of source.fmt.specsByIndex.entries()) {
              const actualSpecs = trFmt.specsByIndex.get(idx) || new Set();
              const expectedStr = [...expectedSpecs].sort().join('|');
              const actualStr = [...actualSpecs].sort().join('|');
              if (expectedStr !== actualStr) {
                reportStrict(
                  `条目 "${page}/${key}" 的占位符 {${idx}} 格式说明符与原文不一致（期望 "${expectedStr || '(none)'}"，实际 "${actualStr || '(none)'}"）。 / Entry "${page}/${key}" changed format specifier for {${idx}} (expected "${expectedStr || '(none)'}", got "${actualStr || '(none)'}").`,
                  entryLine,
                );
              }
            }
          }
        } else if (!source.fmt.hasBraces && trFmt.hasBraces) {
          if (!trFmt.valid || trFmt.minCount > 0) {
            reportStrict(
              `条目 "${page}/${key}" 原文不含占位符，译文不能包含未转义的花括号或 {0} 占位符（字面花括号请用 {{ / }}）。 / Entry "${page}/${key}" has no placeholders in source; do not include unescaped braces or {0} in translation (use {{ / }} for literal braces).`,
              entryLine,
            );
          }
        } else if (trFmt.minCount > 0) {
          reportStrict(
            `条目 "${page}/${key}" 原文无参数占位符，译文不应引入参数占位符。 / Entry "${page}/${key}" introduces placeholders not present in source.`,
            entryLine,
          );
        }

        const trUrls = extractUrls(val);
        for (const url of trUrls) {
          if (!source.urls.has(url)) {
            reportStrict(
              `条目 "${page}/${key}" 新增了原文不存在的链接 "${url}"。 / Entry "${page}/${key}" adds a URL not present in zh-CN.json: "${url}".`,
              entryLine,
            );
          }
        }

        translatedCount++;
      }
    }

    const fileFailed = reporter.errors.length > errorsBefore;
    summaryRows.push({
      file: catalog.name,
      status: fileFailed ? 'Failed' : isChanged ? 'PASS' : 'Checked (untouched)',
      translated: translatedCount,
      total: totalSourceEntries,
      unknown: unknownCount,
      changed: isChanged,
    });
  }

  // 5. Print summary and write GitHub Step Summary when running in Actions.
  const lines = [
    '### Localization Validation Summary',
    '',
    '| File | Status | Coverage | Unknown Keys |',
    '| --- | --- | --- | --- |',
  ];
  for (const row of summaryRows) {
    const pct = row.total > 0 ? ((row.translated / row.total) * 100).toFixed(1) : '0.0';
    lines.push(`| \`Loc/${row.file}\` | ${row.status} | ${row.translated} / ${row.total} (${pct}%) | ${row.unknown} |`);
  }
  lines.push('');
  lines.push(
    `Result: **${reporter.errors.length} error(s)**, **${reporter.warnings.length} warning(s)**.`,
  );
  lines.push('');
  lines.push(
    '> Note: This check is read-only and never auto-merges or closes PRs. All translation PRs require manual maintainer review.',
  );

  const summaryMarkdown = lines.join('\n') + '\n';
  console.log('\n' + summaryMarkdown);

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summaryMarkdown, 'utf8');
  }

  if (reporter.errors.length > 0) {
    process.exit(1);
  }
}

main();
