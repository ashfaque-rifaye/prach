"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Golden-hour cream everywhere, except the City 3D studio, which is built around a dark globe. */
export function ThemeRoute() {
  const path = usePathname();
  useEffect(() => {
    document.documentElement.dataset.theme = path.startsWith("/studio") ? "dark" : "cream";
  }, [path]);
  return null;
}
