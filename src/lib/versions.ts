export type OS = "android" | "ios";
export type Mode = "release" | "debug";
export type Service = {
  serviceId: string;
  name: string;
  androidBundleId: string | null;
  iosBundleId: string | null;
  managementUrl: string | null;
  memo: string;
  apiKey: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};
export type AppVersion = {
  versionId: string;
  serviceId: string;
  platform: OS;
  mode: Mode;
  version: string;
  forceUpdate: boolean;
  optionalUpdate: boolean;
  showContent: boolean;
  storeDeploy: boolean;
  installUrl: string | null;
  fileId: string | null;
  fileName: string | null;
  updateContent: string;
  createdAt: string;
};

export const versionPattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
export function compareVersion(a: string, b: string) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}
