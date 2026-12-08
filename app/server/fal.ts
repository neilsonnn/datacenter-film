import { fal } from "@fal-ai/client";

fal.config({ credentials: process.env.FAL_KEY });

export async function uploadImage(filePath: string): Promise<string> {
  const file = Bun.file(filePath);
  const blob = new Blob([await file.arrayBuffer()], { type: file.type || "image/jpeg" });
  return fal.storage.upload(blob);
}

export async function submitFalVideo(endpoint: string, input: Record<string, unknown>): Promise<string> {
  const { request_id } = await fal.queue.submit(endpoint, { input });
  return request_id;
}

export type FalQueueStatus = "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED";

export async function checkFalStatus(endpoint: string, requestId: string): Promise<FalQueueStatus> {
  const result = await fal.queue.status(endpoint, { requestId, logs: false });
  return result.status;
}

export async function fetchFalResult(endpoint: string, requestId: string): Promise<{ videoUrl: string }> {
  const result = await fal.queue.result(endpoint, { requestId });
  const data = result.data as { video?: { url?: string } };
  if (!data?.video?.url) throw new Error("Fal returned no video URL");
  return { videoUrl: data.video.url };
}

export async function downloadVideo(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download video: ${res.status}`);
  return res.arrayBuffer();
}
