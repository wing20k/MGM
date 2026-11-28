import React, { useState } from "react";
import { type Stat, statsEnd } from "../../src/mgm/stats";
import { inTurn as shownInTurn, turnTimes } from "../../src/mgm/beats";
import { areaStart } from "../../src/mgm/layouts";
import { colourById } from "../../src/mgm/shared";
import { MarkerTimes } from "../ResolveMarkers";
import { ItemCard, Sections, Segmented, Slider } from "../controls";
import { ITEMS, removeItem } from "../pictureLists";
import { type FormProps, secs, LayoutPicker, layoutMore, layoutSummary, Animation, frameLabel, VISUALS, STAT_MODES, STAT_ONE_MODES, STAT_WARN, ColoursField, forInk } from "./common";

export const StatsForm: React.FC<FormProps> = ({ props, set }) => {
  const stats: Stat[] = props.stats ?? [];
  const bg = colourById(props.colour).hex;
  const anyVisual = stats.some((s) => s.visual && s.visual !== "none");
  // Colours picked by hand are kept by stat, so they go with it when one is removed.
  const remove = (i: number) => set(removeItem(props, ITEMS.stats, i));
  const update = (i: number, patch: Partial<Stat>) => set({ stats: stats.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const box = (props.layout ?? "full") === "box";
  const full = (props.layout ?? "full") === "full";
  // One stat open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  // One after another: when each one's turn starts, to say if one goes before it's done counting.
  const inTurn = shownInTurn(props, Math.min(3, stats.length));
  const end = statsEnd(props, props.durationInSeconds);
  const turns = inTurn ? turnTimes(props.itemTimes, (i) => `stat:${i}`, Math.min(3, stats.length), areaStart(props.layout ?? "full", props.animation), end) : [];
  const counts = (props.count ?? "up") === "pop" ? 0.6 : (props.countSeconds ?? 2) + 0.2;
  const short = turns.map((t, i) => ((turns[i + 1] ?? end) - t < counts + 0.5 ? i : -1)).filter((i) => i >= 0);
  const summary = (s: Stat) => `${typeof s.from === "number" ? `${s.from} → ` : ""}${s.prefix ?? ""}${Number.isFinite(s.value) ? s.value : 0}${s.suffix ?? ""} · ${s.label}`;
  return (
    <Sections
      content={
        <>
          {stats.map((s, i) => (
            <ItemCard
              key={i}
              title={`Stat ${i + 1}`}
              summary={summary(s)}
              open={openAt === i}
              onToggle={() => setOpenAt(openAt === i ? -1 : i)}
              actions={
                stats.length > 1 && (
                  <button className="remove" title="Remove this stat" onClick={() => remove(i)}>
                    ×
                  </button>
                )
              }
            >
              <div className="row stat-number">
                <div>
                  <label>Before</label>
                  <input value={s.prefix ?? ""} placeholder="£" onChange={(e) => update(i, { prefix: e.target.value })} />
                </div>
                <div className="grow">
                  <label>Number</label>
                  <input type="number" step="any" value={Number.isFinite(s.value) ? s.value : ""} placeholder="0" onChange={(e) => update(i, { value: e.target.value === "" ? (undefined as unknown as number) : Number(e.target.value) || 0 })} />
                </div>
                <div>
                  <label>After</label>
                  <input value={s.suffix ?? ""} placeholder="%" onChange={(e) => update(i, { suffix: e.target.value })} />
                </div>
                <div>
                  <label>Decimals</label>
                  <select value={s.decimals ?? 0} onChange={(e) => update(i, { decimals: Number(e.target.value) })}>
                    {[0, 1, 2].map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label title="1,500 or 1500. Turn off for years.">Comma</label>
                  <select value={s.commas ?? true ? "yes" : "no"} title="1,500 or 1500. Turn off for years." onChange={(e) => update(i, { commas: e.target.value === "yes" ? undefined : false })}>
                    <option value="yes">1,000</option>
                    <option value="no">1000</option>
                  </select>
                </div>
              </div>
              <div className="row">
                <div className="grow">
                  <label>
                    From <span className="muted">(optional: counts from this old value to the new)</span>
                  </label>
                  <input type="number" step="any" value={typeof s.from === "number" ? s.from : ""} placeholder="None" onChange={(e) => update(i, { from: e.target.value === "" ? null : Number(e.target.value) || 0 })} />
                </div>
                {typeof s.from === "number" && (
                  <label className="check" title="An arrow beside the figure, up or down, once the count lands">
                    <input type="checkbox" checked={s.arrow !== false} onChange={(e) => update(i, { arrow: e.target.checked ? undefined : false })} /> Arrow
                  </label>
                )}
              </div>
              <label>Label</label>
              <input value={s.label} placeholder="What the number means" onChange={(e) => update(i, { label: e.target.value })} />
              <label>Visual</label>
              <select value={s.visual ?? "none"} onChange={(e) => update(i, { visual: e.target.value as Stat["visual"] })}>
                {VISUALS.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
              {(s.visual === "ring" || s.visual === "tiles" || s.visual === "people") && (
                <>
                  <label>
                    {s.visual === "people" ? (
                      <>Out of <span className="muted">(people drawn, up to 100: 3 out of 10 colours in 3)</span></>
                    ) : (
                      <>Full {s.visual === "ring" ? "ring" : "grid"} means <span className="muted">(the number fills this much of it)</span></>
                    )}
                  </label>
                  <input type="number" step="any" min={0} value={s.outOf ?? 100} onChange={(e) => update(i, { outOf: Number(e.target.value) || 100 })} />
                </>
              )}
              {box && s.visual && s.visual !== "none" && s.visual !== "ring" && <p className="hint">The pop-up box only has room for a ring.</p>}
            </ItemCard>
          ))}
          {stats.length < 3 && (
            <button
              onClick={() => {
                set({ stats: [...stats, { label: "", visual: "none" } as unknown as Stat] });
                setOpenAt(stats.length);
              }}
            >
              Add a stat
            </button>
          )}
          {stats.length > 1 && (
            <>
              <label>Show them</label>
              <Segmented
                value={inTurn ? "inTurn" : props.arrange === "stacked" && full ? "stacked" : "together"}
                options={
                  full
                    ? [["together", "Side by side"], ["stacked", "Stacked"], ["inTurn", "One after another"]]
                    : [["together", box ? "In a row" : "One above another"], ["inTurn", "One after another"]]
                }
                onChange={(v) => set({ arrange: v })}
              />
              <p className="hint">
                {inTurn
                  ? "Each takes the whole space in turn, as big as one stat on its own, and goes as the next comes in. They share the time evenly: to change that, drag a stat's start on the timeline, or use Resolve markers."
                  : props.arrange === "stacked" && full
                    ? "One above another, each with its visual beside the figure, as a block in the middle. Each comes in after the one before, and they all stay."
                    : "All on screen together, each coming in after the one before."}
              </p>
              {short.map((i) => (
                <p key={i} className="hint warn">
                  Stat {i + 1} goes {((turns[i + 1] ?? end) - turns[i]).toFixed(1)}s after it comes in, before it's done counting. Make the graphic longer, or give it more of the time on the timeline.
                </p>
              ))}
            </>
          )}
          {anyVisual && (
            <ColoursField
              spec={props}
              update={set}
              labels={stats.map((s, i) => s.label || `Stat ${i + 1}`)}
              bg={bg}
              modes={forInk(stats.length > 1 ? STAT_MODES : STAT_ONE_MODES, props.colour === "white")}
              warn={STAT_WARN}
            />
          )}
        </>
      }
      stage={<LayoutPicker props={props} set={set} footage />}
      stageMore={layoutMore({ props, set, footage: true })}
      moreSummary={layoutSummary(props, true)}
      timing={
        <>
          <MarkerTimes type="stats" props={props} set={set} />
          <Animation props={props} set={set} label={frameLabel(props)} />
          <label>The numbers</label>
          <Segmented value={props.count ?? "up"} options={[["up", "Count up"], ["roll", "Rolling digits"], ["pop", "Pop in"]]} onChange={(v) => set({ count: v })} />
          {(props.count ?? "up") !== "pop" && (
            <Slider label="Count time" value={props.countSeconds ?? 2} min={0.5} max={6} step={0.1} fmt={secs} onChange={(v) => set({ countSeconds: v })} />
          )}
          {stats.length > 1 && !inTurn && <Slider label="Time between stats" value={props.stagger ?? 0.8} min={0} max={3} step={0.1} fmt={secs} onChange={(v) => set({ stagger: v })} />}
        </>
      }
    />
  );
};
