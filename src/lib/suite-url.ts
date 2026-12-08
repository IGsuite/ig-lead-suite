/** Next Link handles basePath itself; native fetch, images and downloads need it explicitly. */
export function suiteUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_WORKSPACE_BASE || "";
  return base && path.startsWith("/") && !path.startsWith("//") && path !== base && !path.startsWith(base + "/") ? base + path : path;
}

export const suiteFetch: typeof fetch = (input, init) => {
  if (typeof input === "string") return fetch(suiteUrl(input), init);
  return fetch(input, init);
};
