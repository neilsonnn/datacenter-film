import { useEffect, useState } from "react";
import type { AspectRatio, GenerationStatus, ShotState, TimelineClip } from "@server/types";
import { Carousel } from "./Carousel";
import { hoverableMedia } from "../lightbox";
import { buildShotNav, registerShot } from "../shotRegistry";
import { useSeenGenerationsStore } from "../seenGenerationsStore";

// Longest side of the input/output preview boxes; the other side is derived from the
// film's aspect ratio so these mirror what export.ts actually renders.
const MEDIA_BOX = 400;
const MEDIA_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  landscape: { width: MEDIA_BOX, height: Math.round((MEDIA_BOX * 9) / 16) },
  square: { width: MEDIA_BOX, height: MEDIA_BOX },
  portrait: { width: Math.round((MEDIA_BOX * 9) / 16), height: MEDIA_BOX },
};
const PROMPT_COL_WIDTH = 260;

const TAKE_STATUS: Record<GenerationStatus, string> = {
  queued: "Queued",
  in_progress: "Rendering",
  completed: "Ready",
  error: "Failed",
};

export function ShotCard({
  film,
  shot,
  modelCount,
  modelNames,
  timeline,
  aspectRatio,
  onUpdateShot,
  onGenerate,
  onDeleteGeneration,
  onTrimGeneration,
  onAddToTimeline,
  onRemoveFromTimeline,
  onReveal,
}: {
  film: string;
  shot: ShotState;
  modelCount: number;
  modelNames: ReadonlyMap<string, string>;
  timeline: TimelineClip[];
  aspectRatio: AspectRatio;
  onUpdateShot: (filename: string, patch: { customText?: string }) => void;
  onGenerate: (filename: string, takesPerModel: 1 | 4, customText: string) => Promise<string>;
  onDeleteGeneration: (filename: string, generationId: string) => void;
  onTrimGeneration: (filename: string, generationId: string, inSec: number, outSec: number) => void;
  onAddToTimeline: (shotFilename: string, generationId: string) => void;
  onRemoveFromTimeline: (clipId: string) => void;
  onReveal: (filename: string) => void;
}) {
  const [customText, setCustomText] = useState(shot.customText);
  const [submitting, setSubmitting] = useState<1 | 4 | null>(null);
  const [submitError, setSubmitError] = useState<string>();
  const [selectedId, setSelectedId] = useState(shot.generations.at(-1)?.id);
  const [showJson, setShowJson] = useState(false);

  useEffect(() => {
    registerShot({
      film,
      filename: shot.filename,
      generations: shot.generations,
      setIndex: (i) => setSelectedId(shot.generations[i]?.id),
    });
  }, [film, shot.filename, shot.generations]);

  const { width: MEDIA_WIDTH, height: MEDIA_HEIGHT } = MEDIA_DIMENSIONS[aspectRatio];

  const selectedIndex = shot.generations.findIndex((g) => g.id === selectedId);
  const index = selectedIndex < 0 ? shot.generations.length - 1 : selectedIndex;
  const gen = shot.generations[index] ?? null;
  const canGenerate = modelCount > 0 && submitting === null;
  const takesByRequest = new Map<string, { id: string; label: string }[]>();
  shot.generations.forEach((take, i) => {
    const batch = take.batchId ?? "";
    const takes = takesByRequest.get(batch) ?? [];
    const model = take.model ? modelNames.get(take.model) ?? take.model : "MiniMax H3 Max";
    takes.push({ id: take.id, label: `${i + 1}. ${model} · ${TAKE_STATUS[take.status]}` });
    takesByRequest.set(batch, takes);
  });
  const isUnwatched = useSeenGenerationsStore((s) =>
    gen != null && gen.status === "completed" ? !s.seen[gen.id] : false,
  );
  const timelineClip = gen ? timeline.find((c) => c.shotFilename === shot.filename && c.generationId === gen.id) : undefined;
  const isOnTimeline = timelineClip != null;

  async function handleSubmit(takesPerModel: 1 | 4) {
    setSubmitting(takesPerModel);
    setSubmitError(undefined);
    try {
      setSelectedId(await onGenerate(shot.filename, takesPerModel, customText));
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      setSubmitting(null);
    }
  }

  function handleToggleTimeline() {
    if (!gen) return;
    if (timelineClip) onRemoveFromTimeline(timelineClip.id);
    else onAddToTimeline(shot.filename, gen.id);
  }

  return (
    <div
      id={`shot-${encodeURIComponent(shot.filename)}`}
      style={{ border: "1px solid #000", borderRadius: 0, padding: "0.75rem", marginBottom: "1rem" }}
    >
      <div style={{ display: "flex", gap: "1rem", alignItems: "stretch", justifyContent: "space-between" }}>
        <div
          style={{
            width: PROMPT_COL_WIDTH,
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            gap: "0.5rem",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem" }}>
              <h3
                style={{
                  margin: 0,
                  minWidth: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                }}
              >
                {isUnwatched && (
                  <span
                    title="finished render — not watched yet"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: "#0a0",
                      flexShrink: 0,
                      display: "inline-block",
                    }}
                  />
                )}
                <span
                  style={{
                    minWidth: 0,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {shot.filename}
                </span>
              </h3>
              <button
                onClick={() => onReveal(shot.filename)}
                title="reveal in file manager"
                style={{ flexShrink: 0, padding: "0 0.3rem" }}
              >
                &#8599;
              </button>
            </div>

            <textarea
              placeholder="custom action for this shot"
              rows={4}
              style={{ width: "100%", boxSizing: "border-box" }}
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              onBlur={() => onUpdateShot(shot.filename, { customText })}
            />
          </div>

          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}>
              <button onClick={() => handleSubmit(1)} disabled={!canGenerate} title="Generate one take per selected model">
                {submitting === 1 ? "Submitting…" : `Gen ${modelCount || 1}`}
              </button>
              <button onClick={() => handleSubmit(4)} disabled={!canGenerate} title="Generate four takes per selected model">
                {submitting === 4 ? "Submitting…" : `Gen ${4 * (modelCount || 1)}`}
              </button>
            </div>
            {submitError && <p role="alert" style={{ color: "#a00" }}>{submitError}</p>}

            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", marginBottom: "0.5rem" }}>
              <button
                aria-label="Previous take"
                disabled={index <= 0}
                onClick={() => setSelectedId(shot.generations[index - 1]?.id)}
              >
                &larr;
              </button>
              <select
                aria-label={`Take for ${shot.filename}`}
                value={gen?.id ?? ""}
                disabled={!gen}
                onChange={(e) => setSelectedId(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              >
                {!gen && <option value="">No takes yet</option>}
                {Array.from(takesByRequest, ([batch, takes], i) => (
                  <optgroup key={batch} label={batch ? `Request ${i + 1}` : "Earlier takes"}>
                    {takes.map((take) => <option key={take.id} value={take.id}>{take.label}</option>)}
                  </optgroup>
                ))}
              </select>
              <button
                aria-label="Next take"
                disabled={index >= shot.generations.length - 1}
                onClick={() => setSelectedId(shot.generations[index + 1]?.id)}
              >
                &rarr;
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <button
                onClick={handleToggleTimeline}
                disabled={!isOnTimeline && (gen?.status !== "completed" || !gen.videoFilename)}
                title={isOnTimeline ? "remove from timeline" : "add to timeline"}
                style={{
                  borderColor: isOnTimeline ? "#0a0" : undefined,
                  background: isOnTimeline ? "#e6ffe6" : undefined,
                  color: isOnTimeline ? "#070" : undefined,
                }}
              >
                {isOnTimeline ? "Remove from timeline" : "Add to timeline"}
              </button>
              <button disabled={!gen} onClick={() => setShowJson((v) => !v)} title="view output JSON">
                {"{}"}
              </button>
              <button
                disabled={!gen}
                onClick={() => gen && onDeleteGeneration(shot.filename, gen.id)}
                title="delete this generation"
              >
                x
              </button>
            </div>
          </div>
        </div>

        {showJson && gen && (
          <pre
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              zIndex: 1000,
              margin: 0,
              background: "#fff",
              border: "1px solid #000",
              borderRadius: 0,
              padding: "0.75rem",
              maxWidth: "40vw",
              maxHeight: "60vh",
              overflow: "auto",
              fontSize: "0.8rem",
              whiteSpace: "pre-wrap",
            }}
          >
            {JSON.stringify(gen, null, 2)}
          </pre>
        )}

        <div style={{ display: "flex", gap: "0.5rem", flexShrink: 0 }}>
          <img
            src={`/films/${film}/${shot.filename}`}
            alt={shot.filename}
            {...hoverableMedia({ kind: "image", src: `/films/${film}/${shot.filename}` })}
            style={{
              width: MEDIA_WIDTH,
              height: MEDIA_HEIGHT,
              objectFit: "cover",
              flexShrink: 0,
              border: "1px solid #000",
              boxSizing: "border-box",
            }}
          />

          <Carousel
            key={gen?.id}
            film={film}
            generation={gen}
            width={MEDIA_WIDTH}
            height={MEDIA_HEIGHT}
            onTrimChange={(inSec, outSec) => gen && onTrimGeneration(shot.filename, gen.id, inSec, outSec)}
            nav={buildShotNav(shot.filename, index)}
          />
        </div>
      </div>
    </div>
  );
}
