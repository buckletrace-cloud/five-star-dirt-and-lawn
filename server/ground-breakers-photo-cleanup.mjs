// Retain cleanup records and repeat sweeps: an upload may finish after an earlier delete.
async function reconcilePhotos(client, bucketName, now, company) {
  const bucketInfo = await client.storage.getBucket(bucketName);
  if (bucketInfo.error || !bucketInfo.data || bucketInfo.data.public !== false) {
    throw new Error("Private photo storage unavailable.");
  }
  const before = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const candidates = await client.rpc(company.candidates, { p_before: before });
  if (candidates.error || !Array.isArray(candidates.data)) throw new Error("Photo cleanup journal unavailable.");
  const bucket = client.storage.from(bucketName);
  let processed = 0;
  for (const candidate of candidates.data) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate.id) ||
        !Number.isInteger(candidate.photo_count) || candidate.photo_count < 0 || candidate.photo_count > company.maxPhotos ||
        !["pending", "cleanup"].includes(candidate.state)) throw new Error("Invalid photo cleanup record.");
    if (candidate.state === "pending") {
      const abandoned = await client.rpc(company.abandon, { p_attempt: candidate.id });
      if (abandoned.error) throw new Error("Could not claim abandoned upload.");
      if (abandoned.data !== true) continue;
    }
    const keys = Array.from({ length: candidate.photo_count }, (_, index) => `${company.prefix}/${candidate.id}/${index}`);
    if (keys.length) {
      const removed = await bucket.remove(keys);
      if (removed.error) throw new Error("Photo cleanup failed.");
    }
    const noted = await client.rpc(company.completed, { p_attempt: candidate.id });
    if (noted.error) throw new Error("Photo cleanup status unavailable.");
    processed++;
  }

  return processed;
}

export function reconcileGroundPhotos(client, bucketName, now = new Date()) {
  return reconcilePhotos(client, bucketName, now, {
    candidates: "ground_breakers_cleanup_candidates", abandon: "ground_breakers_abandon_attempt",
    completed: "ground_breakers_cleanup_completed", prefix: "ground-breakers", maxPhotos: 5
  });
}

export function reconcileFiveStarPhotos(client, bucketName, now = new Date()) {
  if (bucketName !== "Quote Photos") throw new Error("Unexpected Five Star photo bucket.");
  return reconcilePhotos(client, bucketName, now, {
    candidates: "five_star_quote_cleanup_candidates", abandon: "five_star_quote_abandon_attempt",
    completed: "five_star_quote_cleanup_completed", prefix: "five-star", maxPhotos: 3
  });
}
