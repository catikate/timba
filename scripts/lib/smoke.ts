// Rooms (create, join over WebSocket, chat) are added to this check in phase 2.
const PAGES = ["/", "/reglas"];
const HEADERS = {
  "content-security-policy": "default-src 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

/** Checks a deployed site and returns the problems found. */
export async function smoke(baseUrl: string, fetch: (url: URL) => Promise<Response>): Promise<string[]> {
  const results = await Promise.all(
    PAGES.map(async (page) => {
      try {
        const response = await fetch(new URL(page, baseUrl));
        if (response.status !== 200) return [`GET ${page} answered ${response.status}, expected 200`];
        return Object.entries(HEADERS)
          .filter(([name, expected]) => !response.headers.get(name)?.includes(expected))
          .map(([name, expected]) => `GET ${page} ${name} lacks "${expected}"`);
      } catch (error) {
        return [`GET ${page} failed: ${error instanceof Error ? error.message : String(error)}`];
      }
    }),
  );
  return results.flat();
}
