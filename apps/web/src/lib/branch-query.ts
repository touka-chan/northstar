/**
 * Adds the selected branch to an API path as the shared `branch` query
 * parameter (the API narrows, never widens). "all" or no selection omits it.
 */
export function withBranch(path: string, branch: string | undefined): string {
  if (!branch || branch === "all") return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}branch=${encodeURIComponent(branch)}`;
}
