import { useEffect, useState, type CSSProperties } from "react";
import type { FilmStateResponse, GenerationParams, VideoModelInfo } from "@server/types";
import { matchVideoResolution, supportsVideoDuration } from "@server/videoSettings";
import { api } from "./api";
import { GenerationSettings } from "./components/GenerationSettings";
import { PromptEditor } from "./components/PromptEditor";
import { ShotCard } from "./components/ShotCard";
import { ShotNav } from "./components/ShotNav";
import { Timeline, TIMELINE_HEIGHT } from "./components/Timeline";
import { TOP_BAR_HEIGHT } from "./components/TopBar";
import { setShotOrder } from "./shotRegistry";
import { useSelectedFilmStore } from "./selectedFilmStore";

const POLL_MS = 2000;
const CONTENT_PADDING = 24; // px, matches main's "1.5rem" padding — kept as a shared constant so the
// sticky aside's threshold lines up exactly with where it naturally sits, with zero pre-scroll slack.

const sectionStyle: CSSProperties = {
  border: "1px solid #000",
  borderRadius: 0,
  padding: "1rem",
};

export function DatacenterFilmApp() {
  const [films, setFilms] = useState<string[]>([]);
  const selectedFilm = useSelectedFilmStore((s) => s.film);
  const setSelectedFilm = useSelectedFilmStore((s) => s.setFilm);
  const [state, setState] = useState<FilmStateResponse | null>(null);
  const [models, setModels] = useState<VideoModelInfo[]>([]);
  const [params, setParams] = useState<GenerationParams>({ duration: 6, resolution: "480p" });
  const [selectedModelIds, setSelectedModelIds] = useState<ReadonlySet<string>>(new Set());
  const [modelError, setModelError] = useState<string>();
  const compatibleModels = models.flatMap((model) => {
    const resolution = matchVideoResolution(model, params.resolution);
    if (!resolution || !supportsVideoDuration(model, params.duration)) return [];
    return [{ model: model.id, params: { duration: params.duration, resolution, seed: model.supportsSeed ? params.seed : undefined } }];
  });
  const selectedModels = compatibleModels.filter(({ model }) => selectedModelIds.has(model));
  const modelNames = new Map(models.map(({ id, name }) => [id, name]));
  const sortedShots = state
    ? Object.values(state.shots)
        .filter((s) => !s.deletedAt)
        .sort((a, b) => a.filename.localeCompare(b.filename))
    : [];

  useEffect(() => {
    let cancelled = false;
    api.getVideoModels().then(({ defaultModel, models }) => {
      if (cancelled) return;
      setModels(models);
      setSelectedModelIds(new Set([defaultModel]));
      const preferred = models.find(({ id }) => id === defaultModel);
      if (preferred) {
        const duration = preferred.defaults.duration;
        const common = preferred.resolutions.find((option) => models.every((model) =>
          supportsVideoDuration(model, duration) && matchVideoResolution(model, option),
        ));
        setParams({ duration, resolution: (common ?? preferred.defaults.resolution).toLowerCase() });
      }
    }).catch((error: Error) => {
      if (!cancelled) setModelError(error.message);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    setShotOrder(sortedShots.map((s) => s.filename));
  }, [sortedShots]);

  useEffect(() => {
    const tick = () =>
      api.listFilms().then((r) => {
        setFilms(r.films);
        const current = useSelectedFilmStore.getState().film;
        if (r.films.length > 0 && (!current || !r.films.includes(current))) setSelectedFilm(r.films[0]);
      });
    tick();
    const id = setInterval(tick, POLL_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setState(null);
    if (!selectedFilm) return;
    let cancelled = false;
    const tick = () => api.getState(selectedFilm).then((s) => !cancelled && setState(s));
    tick();
    const id = setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [selectedFilm]);

  if (films.length === 0) {
    return (
      <main style={{ padding: "2rem", fontFamily: "serif" }}>
        <p>
          No films yet. Create a folder under <code>films/</code> (e.g. <code>films/my-first-film/</code>) and drag
          some images into it.
        </p>
      </main>
    );
  }

  return (
    <main
      style={{
        padding: CONTENT_PADDING,
        paddingBottom: TIMELINE_HEIGHT + 24,
        fontFamily: "serif",
        width: "100%",
        boxSizing: "border-box",
      }}
    >
      {selectedFilm && state && (
        <div style={{ display: "flex", alignItems: "flex-start", gap: "1.5rem" }}>
          <aside
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "1.5rem",
              position: "sticky",
              top: TOP_BAR_HEIGHT + CONTENT_PADDING,
              maxHeight: `calc(100vh - ${TOP_BAR_HEIGHT + CONTENT_PADDING}px - ${TIMELINE_HEIGHT}px)`,
              overflowY: "auto",
            }}
          >
            <section style={sectionStyle}>
              <h2>Video request settings</h2>
              {modelError && <p role="alert">{modelError}</p>}
              <GenerationSettings
                models={models}
                params={params}
                selectedIds={selectedModelIds}
                onParamsChange={setParams}
                onModelToggle={(id, selected) => setSelectedModelIds((current) => {
                  const next = new Set(current);
                  if (selected) next.add(id);
                  else next.delete(id);
                  return next;
                })}
              />
              {models.length > 0 && selectedModels.length === 0 && (
                <p role="status">
                  {compatibleModels.length > 0 ? "Select an available model to generate takes." : "Adjust the request settings to enable a model."}
                </p>
              )}
            </section>

            <section style={sectionStyle}>
              <PromptEditor
                prompts={state.prompts}
                otherFilms={films.filter((f) => f !== selectedFilm)}
                onAdd={(text, enabled) => api.addPrompt(selectedFilm, text, enabled).then(setState)}
                onUpdate={(id, patch) => api.updatePrompt(selectedFilm, id, patch).then(setState)}
                onDelete={(id) => api.deletePrompt(selectedFilm, id).then(setState)}
                onReorder={(promptIds) => api.reorderPrompts(selectedFilm, promptIds).then(setState)}
                onImport={(sourceFilm) => api.importPrompts(selectedFilm, sourceFilm).then(setState)}
              />
            </section>
          </aside>

          <section style={{ flexShrink: 0 }}>
            {sortedShots.length === 0 && (
              <p style={{ color: "#666" }}>
                No shots yet. Drag images into <code>films/{selectedFilm}/</code>.
              </p>
            )}
            {sortedShots.map((shot) => (
              <ShotCard
                key={`${selectedFilm}/${shot.filename}`}
                film={selectedFilm}
                shot={shot}
                modelCount={selectedModels.length}
                modelNames={modelNames}
                timeline={state.timeline}
                aspectRatio={state.aspectRatio}
                onUpdateShot={(filename, patch) => api.updateShot(selectedFilm, filename, patch).then(setState)}
                onGenerate={async (filename, takesPerModel, customText) => {
                  const { generations } = await api.generate(selectedFilm, filename, { models: selectedModels, takesPerModel, customText });
                  setState((current) => {
                    if (useSelectedFilmStore.getState().film !== selectedFilm || !current?.shots[filename]) return current;
                    const shot = current.shots[filename];
                    const existing = new Set(shot.generations.map(({ id }) => id));
                    return {
                      ...current,
                      shots: {
                        ...current.shots,
                        [filename]: { ...shot, generations: [...shot.generations, ...generations.filter(({ id }) => !existing.has(id))] },
                      },
                    };
                  });
                  return generations[0].id;
                }}
                onDeleteGeneration={(filename, generationId) =>
                  api.deleteGeneration(selectedFilm, filename, generationId).then(setState)
                }
                onTrimGeneration={(filename, generationId, inSec, outSec) =>
                  api.trimGeneration(selectedFilm, filename, generationId, { inSec, outSec }).then(setState)
                }
                onAddToTimeline={(shotFilename, generationId) =>
                  api.addToTimeline(selectedFilm, shotFilename, generationId).then(setState)
                }
                onRemoveFromTimeline={(clipId) => api.removeFromTimeline(selectedFilm, clipId).then(setState)}
                onReveal={(filename) => api.revealShot(selectedFilm, filename)}
              />
            ))}
          </section>

          <div
            style={{
              flexShrink: 0,
              marginLeft: "auto",
              position: "sticky",
              top: TOP_BAR_HEIGHT + CONTENT_PADDING,
              maxHeight: `calc(100vh - ${TOP_BAR_HEIGHT + CONTENT_PADDING}px - ${TIMELINE_HEIGHT}px)`,
              overflowY: "auto",
            }}
          >
            <ShotNav film={selectedFilm} shots={sortedShots} />
          </div>
        </div>
      )}

      {selectedFilm && state && (
        <Timeline
          film={selectedFilm}
          state={state}
          onReorder={(clipIds) => api.reorderTimeline(selectedFilm, clipIds).then(setState)}
          onRemoveClip={(clipId) => api.removeFromTimeline(selectedFilm, clipId).then(setState)}
          onToggleClipMute={(clipId, muted) => api.updateTimelineClip(selectedFilm, clipId, { muted }).then(setState)}
          onSelectSoundtrack={(filename) => api.updateSoundtrack(selectedFilm, { filename }).then(setState)}
          onUpdateSoundtrackIn={(inSec) => api.updateSoundtrack(selectedFilm, { inSec }).then(setState)}
          onUpdateAudioFx={(patch) => api.updateAudioFx(selectedFilm, patch).then(setState)}
          onUpdateAspectRatio={(aspectRatio) => api.updateAspectRatio(selectedFilm, aspectRatio).then(setState)}
          onExport={() => api.exportFilm(selectedFilm)}
          onPreview={() => api.previewFilm(selectedFilm)}
          onRevealExport={(filename) => api.revealExport(selectedFilm, filename)}
        />
      )}
    </main>
  );
}
