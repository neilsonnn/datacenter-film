import type { VideoModelInfo } from "./types";

export function supportsVideoDuration(model: VideoModelInfo, duration: number): boolean {
  return Number.isFinite(duration) && duration >= model.minDuration && duration <= model.maxDuration &&
    (!model.wholeSeconds || Number.isInteger(duration));
}

export function matchVideoResolution(model: VideoModelInfo, resolution: string): string | undefined {
  return model.resolutions.find((option) => option.toLowerCase() === resolution.toLowerCase());
}
