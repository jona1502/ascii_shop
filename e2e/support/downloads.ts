// The one place that knows what a download link looks like: today a presigned
// storage address, with the download route a shop address that redirects there.
import { expect, type APIRequestContext } from "@playwright/test";
import { baseURL } from "../env.ts";
import { readStorage, storageHost } from "./standins";

export async function download(request: APIRequestContext, link: string) {
  let url = new URL(link);
  if (url.origin === new URL(baseURL).origin) {
    const response = await request.get(link, { maxRedirects: 0 });
    expect(response.status(), `redirect of ${url.pathname}`).toBe(302);
    url = new URL(response.headers().location);
  }
  expect(storageHost(url), `storage address ${url.hostname}`).toBe(true);
  const file = await readStorage(url);
  expect(file.status, `file ${url.pathname}`).toBe(200);
  return file.text();
}

/** The download links of a mail, without the links to shop pages. */
export function downloadLinks(links: string[]) {
  return links.filter((link) => {
    const url = new URL(link);
    return (
      storageHost(url) ||
      (url.origin === new URL(baseURL).origin &&
        url.pathname.startsWith("/download/"))
    );
  });
}
