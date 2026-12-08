import { useId } from "react";
import type { GenerationParams, VideoModelInfo } from "@server/types";
import { matchVideoResolution, supportsVideoDuration } from "@server/videoSettings";

function resolutionHeight(resolution: string): number {
  return Number.parseInt(resolution, 10) * (resolution.endsWith("k") ? 1000 : 1);
}

export function GenerationSettings({
  models,
  params,
  selectedIds,
  onParamsChange,
  onModelToggle,
}: {
  models: VideoModelInfo[];
  params: GenerationParams;
  selectedIds: ReadonlySet<string>;
  onParamsChange: (params: GenerationParams) => void;
  onModelToggle: (id: string, selected: boolean) => void;
}) {
  const warningId = useId();
  const resolutions = [...new Set(models.flatMap((model) => model.resolutions.map((option) => option.toLowerCase())))];
  resolutions.sort((a, b) => resolutionHeight(a) - resolutionHeight(b));
  if (models.length === 0) return null;

  return (
    <div style={{ display: "grid", gap: "0.75rem" }}>
      <fieldset aria-label="Shared settings" style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
        <label>
          Seconds{" "}
          <input
            type="number"
            step="any"
            value={Number.isFinite(params.duration) ? params.duration : ""}
            onChange={(e) => onParamsChange({ ...params, duration: e.target.valueAsNumber })}
            style={{ width: 52 }}
          />
        </label>
        <label>
          Resolution{" "}
          <select value={params.resolution} onChange={(e) => onParamsChange({ ...params, resolution: e.target.value })}>
            {resolutions.map((resolution) => <option key={resolution}>{resolution}</option>)}
          </select>
        </label>
        {models.some((model) => model.supportsSeed) && (
          <label>
            Seed (where supported){" "}
            <input
              type="number"
              value={params.seed ?? ""}
              onChange={(e) => onParamsChange({ ...params, seed: e.target.value === "" ? undefined : e.target.valueAsNumber })}
              style={{ width: 74 }}
            />
          </label>
        )}
      </fieldset>

      <fieldset style={{ display: "grid", gap: "0.4rem", borderTop: "1px solid #ddd", paddingTop: "0.35rem" }}>
        <legend>Models</legend>
        {models.map((model, i) => {
          const supportsDuration = supportsVideoDuration(model, params.duration);
          const supportsResolution = Boolean(matchVideoResolution(model, params.resolution));
          const disabled = !supportsDuration || !supportsResolution;
          const id = `${warningId}-${i}`;
          return (
            <div key={model.id}>
              <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: disabled ? "#666" : undefined }}>
                <input
                  type="checkbox"
                  checked={selectedIds.has(model.id) && !disabled}
                  disabled={disabled}
                  aria-describedby={disabled ? id : undefined}
                  onChange={(e) => onModelToggle(model.id, e.target.checked)}
                />
                {model.name}
              </label>
              {disabled && (
                <p id={id} style={{ marginLeft: "1.25rem", color: "#8a4210", fontSize: "0.875rem" }}>
                  {!supportsDuration && `Requires ${model.wholeSeconds ? "whole seconds" : "a duration"} from ${model.minDuration} to ${model.maxDuration}. `}
                  {!supportsResolution && `Supported resolutions are ${model.resolutions.map((option) => option.toLowerCase()).join(", ")}.`}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
    </div>
  );
}
