export const BRANDING_PATHS = {
  icon: "/api/v1/app-settings/icon",
  loginBackground: "/api/v1/app-settings/login-background",
  loginBranch: "/api/v1/app-settings/login-branch",
  loginLeaf: "/api/v1/app-settings/login-leaf",
} as const;

const BRANDING_PATH_LIST: readonly string[] = Object.values(BRANDING_PATHS);

export function isBrandingAsset(pathname: string): boolean {
  return BRANDING_PATH_LIST.includes(pathname);
}
