"use client";

import { useEffect, useMemo, useState } from "react";
import { parseOverpass, type OsmData } from "@/lib/site/osm";
import { PLACES } from "@/lib/project/places";
import type { Derived, ProjectState } from "@/lib/project/project";
import { TwinCanvas } from "../project/TwinCanvas";

/**
 * The dashboard's picture of the project: the same live 3D twin as step 5, on its
 * real street (satellite ground, neighbours, traffic), circling the house slowly.
 */
export function LiveTwin({ state, d, className = "" }: { state: ProjectState; d: Derived; className?: string }) {
  const [osm, setOsm] = useState<OsmData | null>(null);
  const place = PLACES.find((p) => p.id === state.placeId);
  useEffect(() => {
    let dead = false;
    (async () => {
      const file = place?.osm ? await fetch(place.osm).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
      const raw = file ?? (await fetch(`/api/osm?lat=${state.pin.lat.toFixed(6)}&lng=${state.pin.lng.toFixed(6)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
      if (!dead && raw) setOsm(parseOverpass(raw));
    })();
    return () => {
      dead = true;
    };
  }, [state.pin.lat, state.pin.lng, place?.osm]);
  const origin = useMemo(() => (d.plan.source === "suggested" ? { u: state.proposal.setbacks.side1, v: state.proposal.setbacks.front } : { u: state.placement.left, v: state.placement.front }), [d.plan.source, state.proposal.setbacks, state.placement]);
  return (
    <div className={className}>
      <TwinCanvas
        measure={d.measure}
        osm={osm}
        proposal={state.proposal}
        pin={state.pin}
        street={place?.street}
        plan={d.plan}
        origin={origin}
        focus="all"
        labels={false}
        envelope={null}
        setbacks={null}
        existing={false}
        pins={[]}
        hour={16.5}
        progress={null}
        layer="photo"
        initialView="orbit"
        interactive={false}
      />
      {!osm && <div className="absolute inset-0 grid place-items-center font-mono text-[11px] uppercase tracking-[0.16em] text-white/50">Loading your street…</div>}
      <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/45 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-white/80 backdrop-blur">Live 3D · on your real street</span>
    </div>
  );
}
