import { describe, expect, it } from 'vitest'
import { resolveAppGitInfo } from '../../build/gitInfo'
import { appVersionLabel, appVersionTitle } from '~/utils/appVersion'

const noGit = () => undefined

describe('appVersionLabel / appVersionTitle', () => {
  it('shows "dev" when the build had no git metadata', () => {
    expect(appVersionLabel(undefined)).toBe('dev')
    expect(appVersionLabel({ appVersion: '  ' })).toBe('dev')
    expect(appVersionTitle({ appVersion: '' })).toBe('dev')
  })

  it('shows the version, with ref and commit as the tooltip', () => {
    const config = { appVersion: 'v1.2.0-3-gabc1234', appGitSha: 'abc1234', appGitRef: 'main' }
    expect(appVersionLabel(config)).toBe('v1.2.0-3-gabc1234')
    expect(appVersionTitle(config)).toBe('main · abc1234')
    expect(appVersionTitle({ appVersion: 'v1', appGitSha: 'abc1234' })).toBe('abc1234')
  })
})

describe('resolveAppGitInfo', () => {
  it('never throws and is empty without git or environment', () => {
    expect(resolveAppGitInfo({}, noGit)).toEqual({ version: '', sha: '', ref: '' })
  })

  it('prefers an exact tag, then describe, then the short commit', () => {
    const git = (answers: Record<string, string>) => (command: string) => answers[command]
    expect(resolveAppGitInfo({}, git({ 'rev-parse HEAD': 'abcdef0123456', 'describe --tags --exact-match': 'v2.0.0', 'describe --tags --always': 'v2.0.0' })))
      .toEqual({ version: 'v2.0.0', sha: 'abcdef0', ref: 'v2.0.0' })
    expect(resolveAppGitInfo({}, git({ 'rev-parse HEAD': 'abcdef0123456', 'describe --tags --always': 'v1.0.0-4-gabcdef0', 'rev-parse --abbrev-ref HEAD': 'main' })))
      .toEqual({ version: 'v1.0.0-4-gabcdef0', sha: 'abcdef0', ref: 'main' })
    expect(resolveAppGitInfo({ GITHUB_SHA: '1234567890' }, noGit)).toEqual({ version: '1234567', sha: '1234567', ref: '' })
  })

  it('lets build environment values win (Docker builds have no .git)', () => {
    expect(resolveAppGitInfo({ APP_VERSION: 'v3', APP_GIT_SHA: 'fedcba9876', APP_GIT_REF: 'release' }, noGit))
      .toEqual({ version: 'v3', sha: 'fedcba9', ref: 'release' })
  })
})
