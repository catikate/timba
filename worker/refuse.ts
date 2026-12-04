// Browsers cannot read why an upgrade failed, so refusals accept the socket and close it with a code.
export function refuse(code: number): Response {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.close(code);
  return new Response(null, { status: 101, webSocket: client });
}
