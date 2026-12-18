#!/usr/bin/env node
/**
 * Build the static landing site for GitHub Pages.
 *
 * 1. Resolve the latest VALID stable release independently for Chrome and Android.
 * 2. Verify digest, size, and archive structure of the selected assets.
 * 3. Check the detected release facts against .github/site-claims.json.
 * 4. Copy SITE_SRC (default: site) to OUT_DIR (default: _site), mirror the
 *    validated downloads, inject release metadata tokens, and write latest.json.
 *
 * Dependency-free ESM, Node 22+.
 */

import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const DEFAULT_REPO = 'morkxdddd/e-schools-by-fix';
const DEFAULT_SITE_URL = 'https://morkxdddd.github.io/e-schools-by-fix/';
const DEFAULT_API_BASE = 'https://api.github.com';
const DEFAULT_SITE_SRC = 'site';
const DEFAULT_OUT_DIR = '_site';
const DEFAULT_CLAIMS_PATH = '.github/site-claims.json';
const RELEASES_PER_PAGE = 100;
const MAX_BUFFER = 128 * 1024 * 1024;

const TEXT_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.xml',
  '.txt',
  '.json',
  '.webmanifest',
  '.svg',
  '.md',
]);

const CHROME_REQUIRED_FILES = [
  'manifest.json',
  'content.js',
  'popup.html',
  'popup.js',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
];
const CHROME_OPTIONAL_FILES = ['login.js'];
const CHROME_ALLOWED_FILES = new Set([...CHROME_REQUIRED_FILES, ...CHROME_OPTIONAL_FILES]);

class BuildError extends Error {}

function envValue(name) {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed === '' ? undefined : trimmed;
}

function truncate(value, max = 200) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function displayPath(target, cwd) {
  const rel = path.relative(cwd, target);
  if (!rel) return '.';
  return rel.startsWith('..') || path.isAbsolute(rel) ? target : rel;
}

function shortError(err) {
  const detail = err && typeof err === 'object' ? err.stderr || err.message || err : err;
  return truncate(detail, 200);
}

function summarizeList(items, max = 4) {
  const shown = items.slice(0, max).map((item) => truncate(item, 80));
  const more = items.length > max ? ` (+${items.length - max} more)` : '';
  return `${shown.join(', ')}${more}`;
}

/* -------------------------------------------------------------------------- */
/* URLs and tokens                                                            */
/* -------------------------------------------------------------------------- */

function normalizeSiteUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new BuildError(`Invalid SITE_URL: ${JSON.stringify(truncate(raw, 120))}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BuildError(`SITE_URL must use http or https: ${JSON.stringify(truncate(raw, 120))}`);
  }
  url.search = '';
  url.hash = '';
  let pathname = url.pathname.replace(/\/{2,}/g, '/');
  if (!pathname.startsWith('/')) pathname = `/${pathname}`;
  if (!pathname.endsWith('/')) pathname += '/';
  url.pathname = pathname;
  return url.toString();
}

function normalizeBasePath(raw) {
  let value = String(raw).trim().replace(/\/{2,}/g, '/');
  if (!value.startsWith('/')) value = `/${value}`;
  if (!value.endsWith('/')) value += '/';
  return value;
}

function formatDateDDMMYYYY(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${date.getUTCFullYear()}`;
}

function humanSize(bytes) {
  return `${Math.round(bytes / 1024)} КБ`;
}

function shortSha(sha256) {
  return `${sha256.slice(0, 12)}…`;
}

/* -------------------------------------------------------------------------- */
/* GitHub releases                                                            */
/* -------------------------------------------------------------------------- */

async function fetchReleases({ apiBase, repo, token }) {
  const base = apiBase.replace(/\/+$/, '');
  const url = `${base}/repos/${repo}/releases?per_page=${RELEASES_PER_PAGE}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'esplus-site-build',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(url, { headers });
  } catch (err) {
    throw new BuildError(`Failed to fetch releases from GitHub API: ${shortError(err)}`);
  }
  if (!response.ok) {
    let body = '';
    try {
      body = truncate(await response.text(), 300);
    } catch {
      // Ignore body read failures.
    }
    throw new BuildError(
      `GitHub API request failed (${response.status} ${response.statusText})${body ? `: ${body}` : ''}`,
    );
  }
  let releases;
  try {
    releases = await response.json();
  } catch (err) {
    throw new BuildError(`GitHub releases response was not valid JSON: ${shortError(err)}`);
  }
  if (!Array.isArray(releases)) {
    throw new BuildError('GitHub releases response was not an array');
  }
  return releases;
}

function parseStableRelease(release) {
  if (!release || typeof release !== 'object') return null;
  if (release.draft || release.prerelease) return null;
  const tag = typeof release.tag_name === 'string' ? release.tag_name.trim() : '';
  if (!tag) return null;
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  if (!match) return null;
  const version = `${match[1]}.${match[2]}.${match[3]}`;
  return {
    release,
    tag,
    version,
    parts: [Number(match[1]), Number(match[2]), Number(match[3])],
  };
}

function stableReleasesNewestFirst(releases) {
  const parsed = [];
  for (const release of releases) {
    const entry = parseStableRelease(release);
    if (entry) parsed.push(entry);
  }
  parsed.sort(
    (a, b) =>
      b.parts[0] - a.parts[0] ||
      b.parts[1] - a.parts[1] ||
      b.parts[2] - a.parts[2],
  );
  return parsed;
}

function isSafeAssetFilename(name) {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    name === path.basename(name) &&
    !name.includes('/') &&
    !name.includes('\\') &&
    !/[\x00-\x1f\x7f]/.test(name) &&
    name !== '.' &&
    name !== '..'
  );
}

async function downloadAsset({ asset, token }) {
  const headersBase = { 'User-Agent': 'esplus-site-build', Accept: 'application/octet-stream' };

  async function attempt(url, includeAuth) {
    const headers = { ...headersBase };
    if (includeAuth && token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(url, { headers, redirect: 'follow' });
    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // Ignore body cancel errors.
      }
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer;
  }

  const errors = [];
  if (typeof asset.url === 'string' && asset.url) {
    try {
      return await attempt(asset.url, true);
    } catch (err) {
      errors.push(`API asset URL failed: ${shortError(err)}`);
    }
  }
  if (typeof asset.browser_download_url === 'string' && asset.browser_download_url) {
    if (errors.length) {
      console.warn(
        `[warn] ${asset.name}: API asset download failed (${errors[0]}); retrying via browser_download_url`,
      );
    }
    try {
      return await attempt(asset.browser_download_url, false);
    } catch (err) {
      errors.push(`browser_download_url failed: ${shortError(err)}`);
    }
  }
  throw new Error(errors.join('; ') || 'asset has no download URL');
}

function checkDigest(asset, sha256, label) {
  const digest = typeof asset.digest === 'string' ? asset.digest.trim() : '';
  if (!digest) {
    console.warn(
      `[warn] ${label}: GitHub API provided no digest for ${asset.name}; continuing with computed SHA-256 ${shortSha(sha256)}`,
    );
    return { ok: true };
  }
  const match = /^sha256:([0-9a-fA-F]{64})$/.exec(digest);
  if (!match) {
    return { ok: false, reason: 'asset digest has malformed format (expected sha256:<64 hex>)' };
  }
  const expected = match[1].toLowerCase();
  if (expected !== sha256) {
    return {
      ok: false,
      reason: `digest mismatch (API ${expected.slice(0, 12)}…, computed ${sha256.slice(0, 12)}…)`,
    };
  }
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Archive inspection                                                         */
/* -------------------------------------------------------------------------- */

async function runUnzip(args) {
  try {
    const { stdout } = await execFileAsync('unzip', args, {
      encoding: 'utf8',
      maxBuffer: MAX_BUFFER,
      timeout: 60_000,
    });
    return stdout;
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw new Error('`unzip` is not installed or not on PATH');
    }
    if (err && err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
      throw new Error('archive output is too large to inspect');
    }
    throw new Error(`unzip failed: ${shortError(err)}`);
  }
}

function classifyZipEntry(entry) {
  if (!entry) return { unsafe: true };
  if (entry.includes('\0') || entry.includes('\\')) return { unsafe: true };
  if (entry.startsWith('/')) return { unsafe: true };
  if (/^[A-Za-z]:/.test(entry)) return { unsafe: true };
  if (/[\x00-\x1f\x7f]/.test(entry)) return { unsafe: true };
  const isDir = entry.endsWith('/');
  const body = isDir ? entry.slice(0, -1) : entry;
  if (!body) return { unsafe: true };
  const parts = body.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    return { unsafe: true };
  }
  return { unsafe: false, isDir };
}

async function listZipFileEntries(archivePath) {
  const listing = await runUnzip(['-Z1', archivePath]);
  const lines = listing.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

  const files = [];
  const seen = new Set();
  for (const entry of lines) {
    const info = classifyZipEntry(entry);
    if (info.unsafe) {
      throw new Error(`unsafe archive entry path ${JSON.stringify(truncate(entry, 120))}`);
    }
    if (seen.has(entry)) {
      throw new Error(`duplicate archive entry ${JSON.stringify(truncate(entry, 120))}`);
    }
    seen.add(entry);
    if (info.isDir) continue; // Directories are ignored.
    files.push(entry);
  }
  return files;
}

async function unzipReadText(archivePath, entryName) {
  const text = await runUnzip(['-p', archivePath, entryName]);
  return text;
}

async function withTempArchive(buffer, filename, fn) {
  if (!isSafeAssetFilename(filename)) {
    throw new Error('refusing to write archive with unsafe filename');
  }
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'esplus-site-build-'));
  const archivePath = path.join(tmpDir, filename);
  try {
    await fs.writeFile(archivePath, buffer);
    return await fn(archivePath);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/* -------------------------------------------------------------------------- */
/* Platform validators                                                        */
/* -------------------------------------------------------------------------- */

async function validateChromeArchive(archivePath, { version }) {
  const files = await listZipFileEntries(archivePath);
  const fileSet = new Set(files);

  const missing = CHROME_REQUIRED_FILES.filter((name) => !fileSet.has(name));
  if (missing.length > 0) {
    throw new Error(`missing required file(s): ${summarizeList(missing)}`);
  }
  const unexpected = files.filter((name) => !CHROME_ALLOWED_FILES.has(name));
  if (unexpected.length > 0) {
    throw new Error(`unexpected file(s): ${summarizeList(unexpected)}`);
  }

  let manifest;
  try {
    manifest = JSON.parse(stripBom(await unzipReadText(archivePath, 'manifest.json')));
  } catch (err) {
    throw new Error(`manifest.json is not valid JSON (${shortError(err)})`);
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('manifest.json is not a JSON object');
  }
  if (manifest.version !== version) {
    throw new Error(`manifest.json version does not match release version ${version}`);
  }

  const contentScripts = Array.isArray(manifest.content_scripts) ? manifest.content_scripts : [];
  const loginReferenced = contentScripts.some(
    (entry) => entry && Array.isArray(entry.js) && entry.js.includes('login.js'),
  );
  if (fileSet.has('login.js') && !loginReferenced) {
    throw new Error('login.js is present but not referenced by manifest.content_scripts[*].js');
  }

  const hasAutologin =
    fileSet.has('login.js') && JSON.stringify(manifest.content_scripts || []).includes('login.js');
  const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
  const hostPermissions = Array.isArray(manifest.host_permissions)
    ? manifest.host_permissions
    : [];
  const requiresOauthHost = hostPermissions.some(
    (value) => typeof value === 'string' && value.includes('oauth.rios.unibel.by'),
  );

  return {
    facts: { hasAutologin, requiresOauthHost },
    permissions,
    hostPermissions,
  };
}

async function validateAndroidArchive(archivePath) {
  const files = await listZipFileEntries(archivePath);
  const fileSet = new Set(files);

  const missing = [];
  if (!fileSet.has('AndroidManifest.xml')) missing.push('AndroidManifest.xml');
  if (!fileSet.has('assets/content.js')) missing.push('assets/content.js');
  if (missing.length > 0) {
    throw new Error(`missing required file(s): ${summarizeList(missing)}`);
  }

  const content = await unzipReadText(archivePath, 'assets/content.js');
  const hasAutologin = /AUTOLOGIN_KEY|autologin\.v1|oauth\.rios\.unibel\.by/i.test(content);

  return { facts: { hasAutologin } };
}

/* -------------------------------------------------------------------------- */
/* Release selection                                                          */
/* -------------------------------------------------------------------------- */

async function selectPlatformRelease({
  platform,
  suffix,
  stableReleases,
  validateArchive,
  token,
  repo,
  buildDateLabel,
}) {
  for (const entry of stableReleases) {
    const { release, version, tag } = entry;
    const expectedName = `ESPlus-${version}${suffix}`;
    const skip = (reason) => {
      console.warn(`[warn] ${platform}: skipping ${tag} (${expectedName}): ${reason}`);
    };

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const asset = assets.find((candidate) => candidate && candidate.name === expectedName);
    if (!asset) {
      skip('asset with exact expected name not found in release');
      continue;
    }
    if (!isSafeAssetFilename(asset.name)) {
      skip('asset name is unsafe');
      continue;
    }
    if (!Number.isFinite(asset.size) || asset.size <= 0) {
      skip('asset size is not positive');
      continue;
    }

    let buffer;
    try {
      buffer = await downloadAsset({ asset, token });
    } catch (err) {
      skip(`download failed: ${shortError(err)}`);
      continue;
    }
    if (buffer.length === 0) {
      skip('downloaded file is empty');
      continue;
    }
    if (buffer.length !== asset.size) {
      skip(`downloaded size ${buffer.length} does not match API size ${asset.size}`);
      continue;
    }

    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const digestCheck = checkDigest(asset, sha256, `${platform} ${tag}`);
    if (!digestCheck.ok) {
      skip(digestCheck.reason);
      continue;
    }

    let validation;
    try {
      validation = await withTempArchive(buffer, expectedName, (archivePath) =>
        validateArchive(archivePath, { version, release, asset }),
      );
    } catch (err) {
      skip(`invalid archive: ${shortError(err)}`);
      continue;
    }

    const publishedAt = release.published_at || release.created_at || null;
    const assetUpdatedAt = asset.updated_at || release.updated_at || publishedAt;
    const dateSource =
      asset.updated_at || release.published_at || release.created_at || release.updated_at;
    let dateLabel = formatDateDDMMYYYY(dateSource);
    if (!dateLabel) {
      console.warn(
        `[warn] ${platform}: ${tag} has no parseable timestamp; using build date for display`,
      );
      dateLabel = buildDateLabel;
    }

    return {
      platform,
      version,
      tag,
      filename: expectedName,
      buffer,
      size: buffer.length,
      sizeLabel: humanSize(buffer.length),
      sha256,
      publishedAt,
      assetUpdatedAt,
      dateLabel,
      href: `downloads/${encodeURIComponent(expectedName)}`,
      releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}`,
      facts: validation.facts,
      permissions: validation.permissions,
      hostPermissions: validation.hostPermissions,
    };
  }

  throw new BuildError(
    `No valid ${platform} release asset found (looked for ESPlus-<version>${suffix} in ${stableReleases.length} stable release(s)). Review the skipped-candidate warnings above.`,
  );
}

/* -------------------------------------------------------------------------- */
/* Claims gate                                                               */
/* -------------------------------------------------------------------------- */

async function loadClaims(claimsPath, cwd) {
  const shownPath = displayPath(claimsPath, cwd);
  let raw;
  try {
    raw = await fs.readFile(claimsPath, 'utf8');
  } catch (err) {
    throw new BuildError(
      `Claims file ${shownPath} is missing or unreadable (${err && err.code ? err.code : shortError(err)})`,
    );
  }
  let claims;
  try {
    claims = JSON.parse(stripBom(raw));
  } catch (err) {
    throw new BuildError(`Claims file ${shownPath} is not valid JSON: ${shortError(err)}`);
  }
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) {
    throw new BuildError(`Claims file ${shownPath} must contain a JSON object`);
  }
  if (claims.schema !== 1) {
    throw new BuildError(
      `Claims file ${shownPath} has unsupported schema ${JSON.stringify(truncate(claims.schema, 40))} (expected 1)`,
    );
  }
  for (const platform of ['chrome', 'android']) {
    const platformClaims = claims[platform];
    if (!platformClaims || typeof platformClaims !== 'object' || Array.isArray(platformClaims)) {
      throw new BuildError(`Claims file ${shownPath} is missing a valid "${platform}" object`);
    }
    const entries = Object.entries(platformClaims);
    if (entries.length === 0) {
      throw new BuildError(`Claims file ${shownPath} has no claims for "${platform}"`);
    }
    for (const [flag, expected] of entries) {
      if (typeof expected !== 'boolean') {
        throw new BuildError(
          `Claims file ${shownPath} is invalid: ${platform}.${flag} must be a boolean`,
        );
      }
    }
  }
  return { claims, shownPath };
}

function verifyClaims(claims, selections, shownPath) {
  const mismatches = [];
  for (const platform of ['chrome', 'android']) {
    const platformClaims = claims[platform] || {};
    const selected = selections[platform];
    for (const [flag, expected] of Object.entries(platformClaims)) {
      const actual = selected.facts[flag];
      if (actual !== expected) {
        mismatches.push(
          `${platform}.${flag}: claims expect ${expected}, but selected ${selected.version} (${selected.filename}) has ${flag}=${String(actual)}`,
        );
      }
    }
  }
  if (mismatches.length > 0) {
    throw new BuildError(
      `Release feature claims mismatch (${shownPath}):\n  - ${mismatches.join('\n  - ')}\nThe site copy was written against the old claims. Update the site copy and .github/site-claims.json to match the new release facts before deploying.`,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* File copying and token injection                                           */
/* -------------------------------------------------------------------------- */

async function collectFiles(root) {
  const result = [];
  async function walk(dir, rel) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(abs, childRel);
      } else if (entry.isFile()) {
        result.push({ abs, rel: childRel });
      }
    }
  }
  await walk(root, '');
  return result;
}

async function copyDir(src, dest, rel = '') {
  const entries = await fs.readdir(src, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  await fs.mkdir(dest, { recursive: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath, childRel);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, destPath);
    } else if (entry.isSymbolicLink()) {
      throw new BuildError(`Unsupported symlink in site source: ${childRel}`);
    } else {
      throw new BuildError(`Unsupported file type in site source: ${childRel}`);
    }
  }
}

function buildTokens({ siteUrl, basePath, repo, selections, now }) {
  const repoUrl = `https://github.com/${repo}`;
  const tokens = {
    BASE: basePath,
    SITE_URL: siteUrl,
    REPO_URL: repoUrl,
    RELEASES_URL: `${repoUrl}/releases`,
    ISSUES_URL: `${repoUrl}/issues`,
    LICENSE_URL: `${repoUrl}/blob/main/LICENSE`,
    UPDATED_AT: formatDateDDMMYYYY(now),
    YEAR: String(now.getUTCFullYear()),
  };

  for (const [platform, prefix] of [
    ['chrome', 'CHROME'],
    ['android', 'ANDROID'],
  ]) {
    const selected = selections[platform];
    tokens[`${prefix}_VERSION`] = selected.version;
    tokens[`${prefix}_FILENAME`] = selected.filename;
    tokens[`${prefix}_SIZE`] = selected.sizeLabel;
    tokens[`${prefix}_DATE`] = selected.dateLabel;
    tokens[`${prefix}_SHA256`] = selected.sha256;
    tokens[`${prefix}_SHA_SHORT`] = shortSha(selected.sha256);
    tokens[`${prefix}_HREF`] = `${basePath}downloads/${encodeURIComponent(selected.filename)}`;
  }
  return tokens;
}

async function injectTokens(outDir, tokens) {
  const files = await collectFiles(outDir);
  const unresolved = [];
  let processedCount = 0;

  for (const file of files) {
    if (file.rel === 'downloads' || file.rel.startsWith('downloads/')) continue;
    if (file.rel === 'latest.json') continue;
    const ext = path.extname(file.rel).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext)) continue;

    let text = await fs.readFile(file.abs, 'utf8');
    let changed = false;
    for (const [name, value] of Object.entries(tokens)) {
      const token = `{{${name}}}`;
      if (text.includes(token)) {
        text = text.split(token).join(value);
        changed = true;
      }
    }
    if (changed) {
      await fs.writeFile(file.abs, text, 'utf8');
    }
    processedCount += 1;

    const leftovers = [...new Set(text.match(/\{\{[A-Z0-9_]+\}\}/g) || [])];
    if (leftovers.length > 0) {
      unresolved.push({ rel: file.rel, tokens: leftovers });
    }
  }

  if (unresolved.length > 0) {
    const details = unresolved.map((item) => `  - ${item.rel}: ${item.tokens.join(', ')}`);
    throw new BuildError(
      `Unresolved template tokens remain in built output:\n${details.join('\n')}`,
    );
  }
  return processedCount;
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

async function main() {
  const cwd = process.cwd();
  const now = new Date();
  const buildDateLabel = formatDateDDMMYYYY(now);

  const repo = envValue('GITHUB_REPOSITORY') || DEFAULT_REPO;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new BuildError(`Invalid GITHUB_REPOSITORY: ${JSON.stringify(truncate(repo, 120))}`);
  }
  const token = envValue('GITHUB_TOKEN');
  const apiBase = envValue('GITHUB_API_URL') || DEFAULT_API_BASE;

  const siteUrl = normalizeSiteUrl(envValue('SITE_URL') || DEFAULT_SITE_URL);
  const basePathOverride = envValue('BASE_PATH');
  const basePath = normalizeBasePath(basePathOverride ?? new URL(siteUrl).pathname);

  const srcDir = path.resolve(cwd, envValue('SITE_SRC') || DEFAULT_SITE_SRC);
  const outDir = path.resolve(cwd, envValue('OUT_DIR') || DEFAULT_OUT_DIR);
  const claimsPath = path.resolve(cwd, envValue('SITE_CLAIMS_PATH') || DEFAULT_CLAIMS_PATH);

  // Safety checks before we ever delete OUT_DIR.
  const rootDir = path.parse(outDir).root;
  if (
    outDir === rootDir ||
    outDir === cwd ||
    outDir === srcDir ||
    outDir.startsWith(`${srcDir}${path.sep}`) ||
    srcDir.startsWith(`${outDir}${path.sep}`)
  ) {
    throw new BuildError(
      `Refusing unsafe OUT_DIR (${outDir}): it must be a separate directory, not the repo root, SITE_SRC, or an ancestor/descendant of SITE_SRC`,
    );
  }

  let srcStat;
  try {
    srcStat = await fs.stat(srcDir);
  } catch {
    throw new BuildError(`Site source directory not found: ${displayPath(srcDir, cwd)}`);
  }
  if (!srcStat.isDirectory()) {
    throw new BuildError(`Site source path is not a directory: ${displayPath(srcDir, cwd)}`);
  }
  const srcFiles = await collectFiles(srcDir);
  if (srcFiles.length === 0) {
    throw new BuildError(`Site source directory is empty: ${displayPath(srcDir, cwd)}`);
  }

  const releases = await fetchReleases({ apiBase, repo, token });
  const stable = stableReleasesNewestFirst(releases);
  if (stable.length === 0) {
    throw new BuildError('No stable releases with valid semver tags were found');
  }

  const chrome = await selectPlatformRelease({
    platform: 'chrome',
    suffix: '.zip',
    stableReleases: stable,
    validateArchive: validateChromeArchive,
    token,
    repo,
    buildDateLabel,
  });
  const android = await selectPlatformRelease({
    platform: 'android',
    suffix: '.apk',
    stableReleases: stable,
    validateArchive: validateAndroidArchive,
    token,
    repo,
    buildDateLabel,
  });
  const selections = { chrome, android };

  const { claims, shownPath: claimsShownPath } = await loadClaims(claimsPath, cwd);
  verifyClaims(claims, selections, claimsShownPath);

  // Build output from scratch.
  await fs.rm(outDir, { recursive: true, force: true });
  await copyDir(srcDir, outDir);

  const downloadsDir = path.join(outDir, 'downloads');
  await fs.mkdir(downloadsDir, { recursive: true });
  for (const platform of ['chrome', 'android']) {
    const selected = selections[platform];
    if (!isSafeAssetFilename(selected.filename)) {
      throw new BuildError(`Refusing unsafe asset filename for ${platform}`);
    }
    await fs.writeFile(path.join(downloadsDir, selected.filename), selected.buffer);
  }

  const tokens = buildTokens({ siteUrl, basePath, repo, selections, now });
  const processedCount = await injectTokens(outDir, tokens);

  const latest = {
    schema: 1,
    generatedAt: now.toISOString(),
    siteUrl,
    chrome: {
      version: chrome.version,
      tag: chrome.tag,
      filename: chrome.filename,
      href: chrome.href,
      size: chrome.size,
      sizeLabel: chrome.sizeLabel,
      sha256: chrome.sha256,
      publishedAt: chrome.publishedAt,
      assetUpdatedAt: chrome.assetUpdatedAt,
      hasAutologin: chrome.facts.hasAutologin,
      requiresOauthHost: chrome.facts.requiresOauthHost,
      releaseUrl: chrome.releaseUrl,
    },
    android: {
      version: android.version,
      tag: android.tag,
      filename: android.filename,
      href: android.href,
      size: android.size,
      sizeLabel: android.sizeLabel,
      sha256: android.sha256,
      publishedAt: android.publishedAt,
      assetUpdatedAt: android.assetUpdatedAt,
      hasAutologin: android.facts.hasAutologin,
      releaseUrl: android.releaseUrl,
    },
    checks: { chrome: true, android: true },
  };
  await fs.writeFile(
    path.join(outDir, 'latest.json'),
    `${JSON.stringify(latest, null, 2)}\n`,
    'utf8',
  );
  await fs.writeFile(path.join(outDir, '.nojekyll'), '');

  const outShown = displayPath(outDir, cwd);
  console.log(`Built site into ${outShown}`);
  for (const platform of ['chrome', 'android']) {
    const selected = selections[platform];
    const extra =
      platform === 'chrome'
        ? `  oauthHost=${selected.facts.requiresOauthHost}`
        : '';
    console.log(
      `  ${platform.padEnd(7)} v${selected.version}  ${selected.filename}  ${selected.sizeLabel}  sha256 ${shortSha(selected.sha256)}  autologin=${selected.facts.hasAutologin}${extra}`,
    );
  }
  console.log(`  claims  verified (${claimsShownPath})`);
  console.log(`  tokens  replaced/scanned in ${processedCount} text file(s); unresolved tokens: none`);
  console.log(`  output  ${outShown} (latest.json, .nojekyll, downloads/)`);
}

main().catch((err) => {
  const message = err instanceof BuildError ? err.message : shortError(err);
  console.error(`[error] ${message}`);
  if (!(err instanceof BuildError) && envValue('DEBUG')) {
    console.error(err && err.stack ? err.stack : err);
  }
  process.exit(1);
});
