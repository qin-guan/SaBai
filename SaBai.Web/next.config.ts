import { execSync } from "node:child_process";
import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.dirname(fileURLToPath(import.meta.url));

// Server-side URL of SaBai.API. Read when the server starts (dev) or at build
// time (production build), so set it in both places.
const apiUrl = (process.env.API_URL ?? "http://localhost:5250").replace(
  /\/+$/,
  "",
);

function git(command: string): string | undefined {
  try {
    return (
      execSync(`git ${command}`, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim() || undefined
    );
  } catch {
    return undefined;
  }
}

/**
 * Build-time identity shown under "Sign out" in the sidebar. Explicit
 * APP_VERSION / APP_GIT_SHA / APP_GIT_REF win (the Dockerfile build has no
 * .git, so pass them as build args there), then CI variables, then git. Values
 * that cannot be resolved are left out, and the sidebar falls back to "dev".
 */
function resolveAppGitInfo(): Record<string, string> {
  const fullSha =
    process.env.APP_GIT_SHA || process.env.SOURCE_COMMIT ||
    process.env.GITHUB_SHA || git("rev-parse HEAD");
  const shortSha = fullSha?.slice(0, 7);
  // Prefer an exact tag (release build), then the nearest describe, then the sha.
  const exactTag = git("describe --tags --exact-match");
  const version =
    process.env.APP_VERSION ||
    exactTag ||
    git("describe --tags --always") ||
    shortSha;
  const ref =
    process.env.APP_GIT_REF ||
    exactTag ||
    process.env.COOLIFY_BRANCH ||
    process.env.GITHUB_REF_NAME ||
    git("rev-parse --abbrev-ref HEAD");

  const info: Record<string, string | undefined> = {
    NEXT_PUBLIC_APP_VERSION: version,
    NEXT_PUBLIC_APP_GIT_SHA: shortSha,
    NEXT_PUBLIC_APP_GIT_REF: ref,
  };
  return Object.fromEntries(
    Object.entries(info).filter(
      (entry): entry is [string, string] => !!entry[1],
    ),
  );
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: resolveAppGitInfo(),
  output: "standalone",
  outputFileTracingRoot: path.join(appDir, ".."),
  // The browser calls the API on this origin under /api, so the API's HttpOnly
  // session cookie is first-party (no CORS, no third-party cookies).
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }];
  },
};

export default nextConfig;
