import { appVersionLabel, appVersionTitle } from "~/utils/appVersion";

/**
 * Build-time git identity (nuxt.config.ts runtimeConfig.public).
 * Falls back to "dev" when the values were not available at build.
 */
export function getAppVersionLabel(): string {
  return appVersionLabel(useRuntimeConfig().public);
}

export function getAppVersionTitle(): string {
  return appVersionTitle(useRuntimeConfig().public);
}
