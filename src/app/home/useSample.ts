"use client";

import { useEffect, useState } from "react";
import { parseOverpass, readSite, type OsmData } from "@/lib/site/osm";
import { PLACES } from "@/lib/project/places";
import { derive, initialProject, type Derived, type ProjectState } from "@/lib/project/project";

export interface Sample {
  state: ProjectState;
  d: Derived;
  osm: OsmData;
}

/** A ready-made sample project (real street, sample plot) for the homepage. */
export function useSample(id = "velachery"): Sample | null {
  const [s, setS] = useState<Sample | null>(null);
  useEffect(() => {
    let live = true;
    const place = PLACES.find((p) => p.id === id) ?? PLACES[0];
    fetch(place.osm)
      .then((r) => r.json())
      .then((j) => {
        if (!live) return;
        const osm = parseOverpass(j);
        const site = readSite(place.at, osm, place.plot);
        const state = initialProject({ place, address: place.address, pin: place.at, site });
        setS({ state, d: derive(state), osm });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id]);
  return s;
}
