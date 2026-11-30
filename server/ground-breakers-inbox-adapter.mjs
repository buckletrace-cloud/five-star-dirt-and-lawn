export function groundInboxDependencies({ enabled, projectUrl, anonKey, serviceKey, privateBucket, createClient } = {}) {
  if (enabled !== true || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl || "") ||
      typeof anonKey !== "string" || !anonKey.trim() || typeof serviceKey !== "string" || !serviceKey.trim() ||
      typeof privateBucket !== "string" || !/^[a-z0-9][a-z0-9-]{2,62}$/.test(privateBucket) ||
      typeof createClient !== "function") return { enabled: false };
  const userClient = token => createClient(projectUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const serviceClient = () => createClient(projectUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  return {
    enabled: true,
    async verifyIdentity(token) {
      const client = userClient(token);
      const user = await client.auth.getUser(token);
      if (user.error) {
        if (user.error.status === 401 || user.error.status === 403) return null;
        throw new Error("Identity provider unavailable.");
      }
      if (!user.data?.user?.id) return null;
      const membership = await client.rpc("ground_breakers_inbox_identity");
      if (membership.error) throw new Error("Membership lookup unavailable.");
      if (!Array.isArray(membership.data) || membership.data.length !== 1 ||
          membership.data[0].user_id !== user.data.user.id ||
          !["owner", "foreman", "admin"].includes(membership.data[0].role)) return null;
      return { verified: true, company: "ground-breakers", id: user.data.user.id, role: membership.data[0].role };
    },
    inbox: {
      async list(token, kind) {
        const client = userClient(token);
        const result = await client.from("ground_breakers_requests")
          .select("id,name,phone,email,address,body,created_at,is_read,ground_breakers_request_photos(position),ground_breakers_customers(id)")
          .eq("kind", kind).order("created_at", { ascending: false }).limit(200);
        if (result.error || !Array.isArray(result.data)) throw new Error("Inbox unavailable.");
        const count = await client.from("ground_breakers_requests").select("id", { count: "exact", head: true })
          .eq("kind", kind).eq("is_read", false);
        if (count.error || !Number.isSafeInteger(count.count)) throw new Error("Inbox count unavailable.");
        // A message or quote that has become a customer carries that customer's id.
        const customerId = link => (Array.isArray(link) ? link[0]?.id : link?.id) || null;
        return { entries: result.data.map(({ ground_breakers_request_photos, ground_breakers_customers, ...row }) =>
          ({ ...row, photo_count: ground_breakers_request_photos.length, customer_id: customerId(ground_breakers_customers) })),
          unread: count.count };
      },
      async setRead(token, id, read) {
        const result = await userClient(token).from("ground_breakers_requests")
          .update({ is_read: read }).eq("id", id).select("id");
        if (result.error || !Array.isArray(result.data)) throw new Error("Read status unavailable.");
        return result.data.length === 1;
      },
      async photo(token, id, position) {
        const result = await userClient(token).from("ground_breakers_request_photos")
          .select("object_key,mime_type").eq("request_id", id).eq("position", position).maybeSingle();
        if (result.error) throw new Error("Photo lookup unavailable.");
        if (!result.data) return null;
        const service = serviceClient();
        const bucket = await service.storage.getBucket(privateBucket);
        if (bucket.error || !bucket.data || bucket.data.public !== false) throw new Error("Photo storage is not private.");
        const file = await service.storage.from(privateBucket).download(result.data.object_key);
        if (file.error || !file.data) throw new Error("Photo download unavailable.");
        if (file.data.size > 2097152) throw new Error("Invalid photo size.");
        return { type: result.data.mime_type, bytes: new Uint8Array(await file.data.arrayBuffer()) };
      }
    }
  };
}
