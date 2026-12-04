// Codes are random, so a collision is retried with a new one.
export async function createWithFreeCode(
  generate: () => string,
  init: (code: string) => Promise<boolean>,
): Promise<string | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generate();
    if (await init(code)) return code;
  }
  return null;
}
