/** Checks a deployed site and returns the problems found. Rooms and headers are added with those features. */
export async function smoke(baseUrl: string, fetch: (url: URL) => Promise<Response>): Promise<string[]> {
  try {
    const { status } = await fetch(new URL("/", baseUrl));
    return status === 200 ? [] : [`GET / answered ${status}, expected 200`];
  } catch (error) {
    return [`GET / failed: ${error instanceof Error ? error.message : String(error)}`];
  }
}
