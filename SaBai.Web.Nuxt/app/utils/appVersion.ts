export interface AppVersionConfig {
  appVersion?: string | null
  appGitSha?: string | null
  appGitRef?: string | null
}

/** Build-time version for the sidebar; "dev" when the build had no git metadata. */
export function appVersionLabel(config: AppVersionConfig | null | undefined): string {
  return config?.appVersion?.trim() || 'dev'
}

/** Tooltip: ref and commit, or the label when neither is known. */
export function appVersionTitle(config: AppVersionConfig | null | undefined): string {
  const parts = [config?.appGitRef?.trim(), config?.appGitSha?.trim()].filter(Boolean)
  return parts.length ? parts.join(' · ') : appVersionLabel(config)
}
