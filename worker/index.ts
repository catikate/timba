// Router for /api/*. Static files are served by Workers Static Assets before reaching this code.
// No routes exist yet: rooms arrive in phase 2.
export default {
  fetch(): Response {
    return Response.json({ error: "not_found" }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
