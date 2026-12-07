import type { GenerationParams, VideoModelInfo } from "@server/types";

export interface VideoModelSettings {
  selected: boolean;
  params: GenerationParams;
}

export function GenerationSettings({
  models,
  settings,
  onChange,
}: {
  models: VideoModelInfo[];
  settings: Record<string, VideoModelSettings>;
  onChange: (id: string, settings: VideoModelSettings) => void;
}) {
  return (
    <div style={{ display: "grid", gap: "0.75rem" }}>
      {models.map((model) => {
        const entry = settings[model.id];
        if (!entry) return null;
        const { selected, params } = entry;
        const updateParams = (patch: Partial<GenerationParams>) =>
          onChange(model.id, { ...entry, params: { ...params, ...patch } });

        return (
          <div key={model.id}>
            <label style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <input
                type="checkbox"
                checked={selected}
                onChange={(e) => onChange(model.id, { ...entry, selected: e.target.checked })}
              />
              {model.name}
            </label>
            {selected && (
              <fieldset aria-label={`${model.name} settings`} style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", padding: "0.35rem 0 0 1.25rem" }}>
                <label>
                  Seconds{" "}
                  <input
                    type="number"
                    min={model.minDuration}
                    max={model.maxDuration}
                    step={model.wholeSeconds ? 1 : "any"}
                    value={Number.isFinite(params.duration) ? params.duration : ""}
                    onChange={(e) => updateParams({ duration: e.target.valueAsNumber })}
                    style={{ width: 52 }}
                  />
                </label>
                <label>
                  Resolution{" "}
                  <select value={params.resolution} onChange={(e) => updateParams({ resolution: e.target.value })}>
                    {model.resolutions.map((resolution) => <option key={resolution}>{resolution}</option>)}
                  </select>
                </label>
                {model.supportsSeed && (
                  <label>
                    Seed{" "}
                    <input
                      type="number"
                      value={params.seed ?? ""}
                      onChange={(e) => updateParams({ seed: e.target.value === "" ? undefined : e.target.valueAsNumber })}
                      style={{ width: 74 }}
                    />
                  </label>
                )}
              </fieldset>
            )}
          </div>
        );
      })}
    </div>
  );
}
