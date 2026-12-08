import { checkFalStatus, fetchFalResult, submitFalVideo, type FalQueueStatus } from "./fal";
import type { GenerationParams, VideoModelInfo } from "./types";

interface VideoModel {
  info: VideoModelInfo;
  submit(prompt: string, imageUrl: string, params: GenerationParams): Promise<string>;
  checkStatus(requestId: string): Promise<FalQueueStatus>;
  fetchResult(requestId: string): Promise<{ videoUrl: string }>;
}

function falVideoModel(
  info: VideoModelInfo,
  buildInput: (prompt: string, imageUrl: string, params: GenerationParams) => Record<string, unknown>,
): VideoModel {
  return {
    info,
    submit: (prompt, imageUrl, params) => submitFalVideo(info.id, buildInput(prompt, imageUrl, params)),
    checkStatus: (requestId) => checkFalStatus(info.id, requestId),
    fetchResult: (requestId) => fetchFalResult(info.id, requestId),
  };
}

export const defaultVideoModel = falVideoModel({
  id: "minimax/h3-max/image-to-video",
  name: "MiniMax H3 Max",
  minDuration: 5,
  maxDuration: 15,
  wholeSeconds: false,
  resolutions: ["480P", "768P", "1080P"],
  supportsSeed: true,
  defaults: { duration: 6, resolution: "768P" },
}, (prompt, imageUrl, params) => ({
  prompt,
  image_url: imageUrl,
  duration: params.duration,
  resolution: params.resolution,
  seed: params.seed,
  prompt_expansion_mode: "balanced",
}));

const models: VideoModel[] = [
  defaultVideoModel,
  falVideoModel({
    id: "bytedance/seedance-2.5/image-to-video",
    name: "Seedance 2.5",
    minDuration: 4,
    maxDuration: 30,
    wholeSeconds: true,
    resolutions: ["480p", "720p", "1080p", "4k"],
    supportsSeed: false,
    defaults: { duration: 6, resolution: "720p" },
  }, (prompt, imageUrl, params) => ({
    prompt,
    image_url: imageUrl,
    duration: String(params.duration),
    resolution: params.resolution,
    codec: "H264",
  })),
  falVideoModel({
    id: "alibaba/happy-wan/image-to-video",
    name: "Happy Wan",
    minDuration: 2,
    maxDuration: 45,
    wholeSeconds: true,
    resolutions: ["480p", "720p", "1080p"],
    supportsSeed: false,
    defaults: { duration: 6, resolution: "720p" },
  }, (prompt, imageUrl, params) => ({
    prompt,
    start_image_url: imageUrl,
    duration: params.duration,
    resolution: params.resolution,
  })),
];

export const videoModelCatalog = {
  defaultModel: defaultVideoModel.info.id,
  models: models.map((model) => model.info),
};

const modelsById = new Map(models.map((model) => [model.info.id, model]));

export function getVideoModel(id: string): VideoModel | undefined {
  return modelsById.get(id);
}
