import { cleanName, isColor, isIcon, NAME_MAX } from "./.vercel/generated/workspace-look.mjs";
import { WebError } from "./upstream.mjs";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha = /^[a-f0-9]{64}$/;
const fence = /^(0|[1-9][0-9]{0,18})$/;
const failed = () => new WebError("SPACE_CREATION_UNAVAILABLE", 503);

export async function createSpace(upstream, session, input, now) {
  const { requestId, name, color, icon, createdAt } = input;
  if (
    typeof requestId !== "string" ||
    !uuid.test(requestId) ||
    typeof name !== "string" ||
    !cleanName(name) ||
    name.trim().replace(/\s+/g, " ").length > NAME_MAX ||
    !isColor(color) ||
    !isIcon(icon) ||
    !Number.isSafeInteger(createdAt) ||
    createdAt < 0 ||
    createdAt > now() + 300000
  )
    throw new WebError("INVALID_REQUEST", 400);

  const { derivedId, prepareEmpty } = (await import("./.vercel/generated/empty-space.cjs")).default;
  const jobId = derivedId(session.accountId, "web-empty:" + requestId);
  const operationId = derivedId(jobId, "web-publication");
  const look = { name: cleanName(name), color, icon };
  const copy = await prepareEmpty(jobId, look, () => new Date(createdAt));
  if (copy.assets.length !== 0) throw failed();
  const call = (action, params = {}) => upstream.spaceCreation(session, jobId, action, params);
  let job = await call("upload_status").catch((error) => {
    if (error.message === "SPACE_CREATION_NOT_STARTED") return null;
    throw error;
  });
  if (job?.started !== true) {
    const upload = await call("upload_begin", {
      header: copy.header,
      pages: copy.pages.length,
      records: copy.recordsTotal,
    });
    if (upload.uploadId !== jobId || !Array.isArray(upload.received)) throw failed();
    const received = new Set(upload.received);
    for (const [index, records] of copy.pages.entries()) {
      if (!received.has(index)) await call("upload_page", { index, records });
    }
    job = await call("start_upload");
  }
  if (job.workspaceId !== copy.workspaceId || !sha.test(job.manifestHash)) throw failed();
  if (job.sourceManifestHash !== copy.header.sourceManifestHash)
    throw new WebError("SPACE_REQUEST_CHANGED", 409);
  if (!["staging", "connected"].includes(job.state)) throw new WebError("SPACE_CREATION_CLOSED", 409);

  const { manifestHash } = job;
  const identity = { manifestHash, operationId };
  let receipt = await call("publication", identity);
  if (receipt.state === "pending") throw new WebError("SPACE_CREATION_PENDING", 409);
  if (
    receipt.state === "absent" &&
    typeof receipt.serverFence === "string" &&
    fence.test(receipt.serverFence)
  ) {
    const prepared = await call("prepare_publish", { ...identity, expectedFence: receipt.serverFence });
    if (prepared.operationId !== operationId || !uuid.test(prepared.token) || !fence.test(prepared.fence))
      throw failed();
    receipt = await call("publish", { ...identity, token: prepared.token, fence: prepared.fence });
  }
  const published = receipt.receipt ?? receipt;
  if (
    published.status !== "poc-verified" ||
    published.workspaceId !== copy.workspaceId ||
    published.publicationId !== operationId ||
    published.manifestHash !== manifestHash
  )
    throw failed();
  return { id: copy.workspaceId, ...look };
}
