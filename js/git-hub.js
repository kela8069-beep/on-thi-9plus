// The user's own private repository on GitHub, used as the place two devices share. Only what the sync needs: read files, and write several files in one commit.
const API = 'https://api.github.com';
const TIMEOUT = 90000;
const INLINE = 100000;      // longer texts are sent on their own
const BATCH = 1500000;      // characters in one request

// code: offline, token (wrong or expired), denied (no access, or read only), missing, busy (GitHub asks to wait), moved (the other device wrote first), server
export class SyncError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

// The name git gives to a file with this text, so unchanged files are not sent or read again.
export async function blobSha(text) {
  const body = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  return hex(await crypto.subtle.digest('SHA-1', all));
}

async function call(token, path, { method = 'GET', body, raw = false } = {}) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT);
  try {
    let response;
    try {
      response = await fetch(API + path, {
        method, cache: 'no-store', signal: stop.signal, body: body && JSON.stringify(body),
        headers: { Authorization: `Bearer ${token}`, Accept: `application/vnd.github.${raw ? 'raw+json' : 'json'}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      });
      if (response.ok) return raw ? await response.text() : await response.json();
    } catch (error) { throw new SyncError('offline', error.message); }
    const { status, headers } = response;
    const { message = '' } = await response.json().catch(() => ({}));
    const waits = status === 429 || (status === 403 && (headers.get('x-ratelimit-remaining') === '0' || headers.has('retry-after') || /rate limit/i.test(message)));
    const code = status === 401 ? 'token' : waits ? 'busy' : status === 403 ? 'denied' : status === 404 ? 'missing' : status === 409 ? 'conflict' : status === 422 ? 'refused' : 'server';
    throw new SyncError(code, `${method} ${path.split('?')[0]}: ${status} ${message}`);
  } finally { clearTimeout(timer); }
}

// Finds the repository of the person the token belongs to. Refuses one that others can read.
export async function findRepo(token, name) {
  const { login } = await call(token, '/user');
  const repo = await call(token, `/repos/${login}/${encodeURIComponent(name)}`);
  if (repo.private !== true) throw new SyncError('public');
  return { owner: repo.owner.login, repo: repo.name, branch: repo.default_branch || 'main' };
}

// Whether the token may write. Only trying tells: this file belongs to no commit, so nothing changes.
export const checkWriting = ({ token, owner, repo }) => call(token, `/repos/${owner}/${repo}/git/blobs`, { method: 'POST', body: { content: 'on-thi-9plus', encoding: 'utf-8' } });

export function gitHub({ token, owner, repo, branch }) {
  const base = `/repos/${owner}/${repo}`;
  const git = (path, options) => call(token, `${base}/git/${path}`, options);
  return {
    // The newest commit. A repository without any gets its first one, because the calls below need it.
    async head() {
      try { return (await git(`ref/heads/${branch}`)).object.sha; } catch (error) {
        if (error.code !== 'conflict' && error.code !== 'missing') throw error;
        if (error.code === 'missing') await call(token, base);       // no such repository: let that error through
      }
      const note = 'Du lieu dong bo cua app On thi 9+. App tu ghi, dung sua bang tay.\n';
      return (await call(token, `${base}/contents/README.md`, { method: 'PUT', body: { message: 'Start', content: btoa(note) } })).commit.sha;
    },
    // Gives { tree, files: { path: sha } } of a commit.
    async files(head) {
      const { sha } = (await git(`commits/${head}`)).tree;
      const list = await git(`trees/${sha}?recursive=1`);
      if (list.truncated) throw new SyncError('server', 'too many files');
      return { tree: list.sha, files: Object.fromEntries(list.tree.filter((e) => e.type === 'blob').map((e) => [e.path, e.sha])) };
    },
    read: (path, head) => call(token, `${base}/contents/${path}?ref=${head}`, { raw: true }),

    // One file for the next commit; text null deletes it.
    async entry(path, text) {
      const blob = { path, mode: '100644', type: 'blob' };
      if (text === null) return { ...blob, sha: null };
      return text.length > INLINE ? { ...blob, sha: (await git('blobs', { method: 'POST', body: { content: text, encoding: 'utf-8' } })).sha } : { ...blob, content: text };
    },
    // Writes all entries as one commit on top of head. Fails with "moved" when the other device was faster, and then nothing is changed.
    async write(head, tree, entries, message = 'Dong bo') {
      let next = tree;
      for (let i = 0; i < entries.length;) {
        const part = [];
        for (let size = 0; i < entries.length && (!part.length || size + (entries[i].content?.length || 0) < BATCH); i += 1) { size += entries[i].content?.length || 100; part.push(entries[i]); }
        next = (await git('trees', { method: 'POST', body: { base_tree: next, tree: part } })).sha;
      }
      const { sha } = await git('commits', { method: 'POST', body: { message, tree: next, parents: [head] } });
      try { await git(`refs/heads/${branch}`, { method: 'PATCH', body: { sha, force: false } }); } catch (error) {
        if (error.code === 'refused' || error.code === 'conflict') throw new SyncError('moved', error.message);
        throw error;
      }
      return { head: sha, tree: next };
    },
  };
}
