const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function handleGroundOwnerDelete() {
  return reply(410, { error: "Permanent deletion is unavailable. Use role-scoped archiving." });
}

export function groundOwnerDeleteDependencies() {
  return { enabled: false };
}
