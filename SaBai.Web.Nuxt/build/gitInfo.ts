import { execSync } from 'node:child_process'

export interface AppGitInfo {
  /** Exact tag, else `git describe`, else the short commit; empty when unknown. */
  version: string
  /** Short commit hash; empty when unknown. */
  sha: string
  /** Tag, branch or ref name; empty when unknown. */
  ref: string
}

type Run = (command: string) => string | undefined

const runGit: Run = (command) => {
  try {
    return execSync(`git ${command}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined
  }
  catch {
    // No git binary or no repository (a Docker build copies no .git): fall through.
    return undefined
  }
}

/**
 * Build-time identity for the sidebar label. Environment values win (a CI or
 * Docker build passes `APP_VERSION`, `APP_GIT_SHA`, `APP_GIT_REF`), then git
 * when it is available. Never throws: with no metadata every field is empty and
 * the app shows "dev".
 */
export function resolveAppGitInfo(env: Record<string, string | undefined> = process.env, git: Run = runGit): AppGitInfo {
  const fullSha = env.APP_GIT_SHA || env.SOURCE_COMMIT || env.GITHUB_SHA || env.VERCEL_GIT_COMMIT_SHA || git('rev-parse HEAD')
  const sha = fullSha?.trim().slice(0, 7) ?? ''
  const exactTag = git('describe --tags --exact-match')
  const describe = git('describe --tags --always')
  const ref = exactTag || env.APP_GIT_REF || env.COOLIFY_BRANCH || env.GITHUB_REF_NAME || env.VERCEL_GIT_COMMIT_REF || git('rev-parse --abbrev-ref HEAD') || ''
  const version = env.APP_VERSION?.trim() || exactTag || describe || sha
  return { version, sha, ref }
}
