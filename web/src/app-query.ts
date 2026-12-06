/** Whether the page runs inside the Funtown app: its address has `app` in the query. The page never calls the app; it only reads its own address. */
export const inApp = (): boolean => new URLSearchParams(location.search).has("app");

/** `href` for a link to the other page: keeps this page's query when it runs inside the app, so it stays inside; plain `href` otherwise. */
export function keepApp(href: string): string {
  if (!inApp()) return href;
  const at = href.indexOf("#");
  return at === -1 ? href + location.search : href.slice(0, at) + location.search + href.slice(at);
}
