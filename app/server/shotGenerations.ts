import path from "node:path";
import { unlink } from "node:fs/promises";
import { nanoid } from "nanoid";
import { downloadVideo, uploadImage } from "./fal";
import { getFilmDir, mutateFilmState } from "./state";
import type { Generation, ModelGenerationRequest, ShotGenerationRequest } from "./types";
import { defaultVideoModel, getVideoModel } from "./videoModels";
import { supportsVideoDuration } from "./videoSettings";

type NewGeneration = Generation & { model: string; batchId: string };

export function batchRequestError(body: Partial<ShotGenerationRequest>): string | undefined {
  if (!Array.isArray(body.models) || body.models.length === 0) return "Select at least one video model";
  if (body.takesPerModel !== 1 && body.takesPerModel !== 4) return "Choose one or four takes per model";
  if (body.customText !== undefined && typeof body.customText !== "string") return "Invalid shot prompt";

  const seen = new Set<string>();
  const shared = body.models[0]?.params;
  for (const request of body.models) {
    const model = getVideoModel(request?.model);
    if (!model) return "Unknown video model";
    const { id, name, minDuration, maxDuration, wholeSeconds, resolutions, supportsSeed } = model.info;
    if (seen.has(id)) return `${name} is selected more than once`;
    seen.add(id);

    const { duration, resolution, seed } = request.params ?? {};
    if (!supportsVideoDuration(model.info, duration)) {
      return `${name} requires ${wholeSeconds ? "whole seconds from" : "a duration between"} ${minDuration} and ${maxDuration}`;
    }
    if (!resolutions.includes(resolution)) return `Unsupported resolution for ${name}`;
    if (seed !== undefined && (!supportsSeed || !Number.isSafeInteger(seed))) return `Invalid seed for ${name}`;
    if (duration !== shared.duration || resolution.toLowerCase() !== shared.resolution.toLowerCase()) {
      return "All models in a request must use the same duration and resolution";
    }
  }
}

export function createShotGenerations(
  requests: ModelGenerationRequest[],
  takesPerModel: 1 | 4,
  finalPrompt: string,
): NewGeneration[] {
  const createdAt = new Date().toISOString();
  const batchId = nanoid(8);
  return requests.flatMap(({ model, params }) => {
    const rollSeed = takesPerModel === 4 && getVideoModel(model)?.info.supportsSeed;
    return Array.from({ length: takesPerModel }, () => ({
      id: nanoid(8),
      model,
      batchId,
      status: "queued",
      finalPrompt,
      params: { ...params, ...(rollSeed ? { seed: Math.floor(Math.random() * 1_000_000) } : {}) },
      createdAt,
      updatedAt: createdAt,
    }));
  });
}

const submitting = new Set<string>();

async function updateGeneration(
  film: string,
  filename: string,
  id: string,
  patch: Partial<Generation>,
): Promise<boolean> {
  let found = false;
  await mutateFilmState(film, (state) => {
    const generation = state.shots[filename]?.generations.find((item) => item.id === id);
    if (generation) {
      Object.assign(generation, patch, { updatedAt: new Date().toISOString() });
      found = true;
    }
  });
  return found;
}

function generationError(error: unknown): string {
  const details = (error as { body?: { detail?: unknown } } | null)?.body?.detail;
  if (typeof details === "string") return details;
  const first = Array.isArray(details) ? details[0] : undefined;
  if (typeof first?.msg === "string") return first.msg;
  return error instanceof Error ? error.message : String(error);
}

export async function enqueueShotGenerations(film: string, filename: string, generations: NewGeneration[]): Promise<void> {
  for (const generation of generations) submitting.add(generation.id);
  try {
    await mutateFilmState(film, (state) => {
      state.shots[filename].generations.push(...generations);
    });
  } catch (error) {
    for (const generation of generations) submitting.delete(generation.id);
    throw error;
  }

  const imageUpload = uploadImage(path.join(getFilmDir(film), filename));
  void Promise.all(generations.map(async (generation) => {
    try {
      const model = getVideoModel(generation.model);
      if (!model) throw new Error(`Video model is unavailable: ${generation.model}`);
      const requestId = await model.submit(generation.finalPrompt, await imageUpload, generation.params);
      await updateGeneration(film, filename, generation.id, { requestId });
    } catch (error) {
      console.error(`Submission failed for ${film}/${filename} (${generation.model}): ${generationError(error)}`);
      await updateGeneration(film, filename, generation.id, { status: "error", error: generationError(error) });
    } finally {
      submitting.delete(generation.id);
    }
  })).catch((error) => console.error("Could not save video submission state:", error));
}

export async function pollShotGeneration(film: string, filename: string, generation: Generation): Promise<void> {
  if (generation.status !== "queued" && generation.status !== "in_progress") return;
  const { id, requestId } = generation;
  if (!requestId) {
    if (!submitting.has(id)) {
      await updateGeneration(film, filename, id, {
        status: "error",
        error: "Submission was interrupted before its request ID was saved",
      });
    }
    return;
  }

  try {
    const model = generation.model ? getVideoModel(generation.model) : defaultVideoModel;
    if (!model) throw new Error(`Video model is unavailable: ${generation.model}`);
    const status = await model.checkStatus(requestId);
    if (status === "IN_QUEUE") return;
    if (status === "IN_PROGRESS") {
      if (generation.status !== "in_progress") await updateGeneration(film, filename, id, { status: "in_progress" });
      return;
    }

    const { videoUrl } = await model.fetchResult(requestId);
    const bytes = await downloadVideo(videoUrl);
    const stem = path.parse(filename).name;
    const videoFilename = `.${stem}.${id}.mp4`;
    const videoPath = path.join(getFilmDir(film), videoFilename);
    const metadataPath = path.join(getFilmDir(film), `.${stem}.${id}.json`);
    const metadata = {
      id,
      requestId,
      model: model.info.id,
      batchId: generation.batchId,
      sourceImage: filename,
      finalPrompt: generation.finalPrompt,
      params: generation.params,
      createdAt: generation.createdAt,
      completedAt: new Date().toISOString(),
    };
    await Bun.write(videoPath, bytes);
    await Bun.write(metadataPath, JSON.stringify(metadata, null, 2));
    const saved = await updateGeneration(film, filename, id, { status: "completed", videoFilename });
    if (!saved) await Promise.allSettled([unlink(videoPath), unlink(metadataPath)]);
  } catch (error) {
    console.error(`Polling failed for ${film}/${filename} (${generation.model ?? defaultVideoModel.info.id}): ${generationError(error)}`);
    await updateGeneration(film, filename, id, { status: "error", error: generationError(error) });
  }
}
