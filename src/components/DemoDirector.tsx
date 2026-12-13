"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { AiMark } from "./AiMark";

/**
 * Self-running demo. Start with ?demo=1 on the homepage (or the "Watch the demo"
 * link). It walks the whole product: the name, the film, the data, the live 3D,
 * then a real project where the AI checks the frame on the satellite photo,
 * reads the site, redraws plans from plain requests, fixes every rule, reads the
 * documents and files with the officer. Narrated with Chirp 3 HD when voice is
 * on, captioned always. Esc stops it.
 */
type Beat = { page: "/" | "/project" | "/authority"; say: string; ai?: boolean; run?: () => Promise<void> | void; hold?: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const scrollTo = (y: number, ms: number) =>
  new Promise<void>((res) => {
    const y0 = window.scrollY,
      t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const k = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      window.scrollTo(0, y0 + (y - y0) * k);
      if (t < 1) requestAnimationFrame(step);
      else res();
    };
    requestAnimationFrame(step);
  });
const top = (sel: string) => {
  const el = document.querySelector(sel);
  return el ? el.getBoundingClientRect().top + window.scrollY : 0;
};
const fire = (name: string, detail?: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
const clickText = (re: RegExp) => {
  const b = [...document.querySelectorAll<HTMLElement>("button, a")].find((e) => re.test(e.innerText || ""));
  b?.click();
  return !!b;
};
const waitFor = async (fn: () => boolean, ms = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (fn()) return true;
    await sleep(300);
  }
  return false;
};

/** E-sign and file in step 7: name, declaration, then the file button. */
async function signAndFile() {
  const name = document.querySelector<HTMLInputElement>('input[placeholder="Full name of the applicant"]');
  if (name && name.value.trim().length < 3) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "S. Ramesh Kumar (sample)");
    name.dispatchEvent(new Event("input", { bubbles: true }));
  }
  await sleep(400);
  const box = [...document.querySelectorAll("label")].find((l) => /I declare/.test(l.innerText))?.querySelector<HTMLInputElement>("input[type=checkbox]");
  if (box && !box.checked) box.click();
  await sleep(600);
  await waitFor(() => {
    const b = [...document.querySelectorAll<HTMLButtonElement>("button")].find((x) => /Sign and file/.test(x.innerText));
    if (b && !b.disabled) {
      b.click();
      return true;
    }
    return false;
  }, 6000);
}

const PIN = { lat: 12.979398, lng: 80.217452, address: "Sample Nagar 2nd Street, Velachery, Chennai 600042" };

const BEATS: Beat[] = [
  { page: "/", say: "Prach. Pramana means proof, and check means check. Proof, checked: from an address to a building permit.", hold: 1200 },
  { page: "/", say: "This is a miniature Chennai street at golden hour. Prach turns an address into a plan that passes every rule, files it, and proves it was built that way.", hold: 1500 },
  { page: "/", say: "Now the live 3D model of the client's real street, built from OpenStreetMap. Watch it go up stage by stage, lift its roof, and pin every rule.", run: async () => { const s = top("#street"); const h = (document.querySelector("#street") as HTMLElement)?.offsetHeight ?? 3000; await scrollTo(s, 2500); await scrollTo(s + h * 0.8, 14000); }, hold: 800 },
  { page: "/", say: "Why it matters. In Madhya Pradesh, half the buildings auditors checked had broken their permit, and just two of thirty-three thousand were ever inspected.", run: () => scrollTo(top("section:nth-of-type(3)") - 40, 4500), hold: 1500 },
  { page: "/", say: "Seven steps take a client from a pin to an approved permit.", run: async () => { const s = top("#story"); const h = (document.querySelector("#story") as HTMLElement)?.offsetHeight ?? 4000; await scrollTo(s, 2000); await scrollTo(s + h * 0.85, 16000); }, hold: 600 },
  { page: "/", say: "Let's run a real project.", run: async () => { window.location.assign("/project?new=1&demo=1"); await sleep(4000); } },
  { page: "/project", ai: true, say: "First, the pin. Prach reads the street and neighbours around it in seconds, and frames the plot right where you pinned.", run: async () => { await sleep(1500); fire("prach-demo", { op: "pin", ...PIN }); await waitFor(() => !!document.querySelector('[data-coach="framecheck"]'), 30000); }, hold: 1500 },
  { page: "/project", ai: true, say: "Now I'll misplace the frame on purpose, nine metres to the east. The AI looks at the satellite photo and catches it.", run: async () => { fire("prach-demo", { op: "shift", north: 0, east: 9 }); await sleep(800); clickText(/^Check (now|again)$/); await waitFor(() => /Needs a nudge|Sits on one plot/.test(document.body.innerText), 40000); }, hold: 3500 },
  { page: "/project", ai: true, say: "It explains what is wrong, and offers a nudge. One tap and the frame moves back onto the plot.", run: async () => { if (!clickText(/Apply the AI/)) fire("prach-demo", { op: "shift", north: 0, east: -9 }); await sleep(1500); }, hold: 1500 },
  { page: "/project", ai: true, say: "Next, the site. The AI reads what the rules allow here, the road, the height, the airport, and says it out loud.", run: async () => { fire("prach-agent", [{ type: "go", step: "site" }]); await sleep(9000); }, hold: 1000 },
  { page: "/project", say: "Here is the same plot in Google's photorealistic 3D. The house standing there today is flattened away, and the proposed building rises on the real street. Air quality, weather, rooftop solar and the street view of the frontage come live from Google Maps Platform.", run: async () => { await waitFor(() => clickText(/^Google 3D$/), 6000); await sleep(9000); clickText(/^Model$/); }, hold: 800 },
  { page: "/project", ai: true, say: "Now the plan. I'll just ask: make it two flats per floor with stilt parking.", run: async () => { fire("prach-agent", [{ type: "go", step: "plan" }]); await sleep(1500); fire("prach-ask-text", "Make it two 2 BHK flats per floor with stilt parking"); await sleep(9000); }, hold: 1500 },
  { page: "/project", ai: true, say: "The plot is too narrow for two flats side by side, so the agent says so, and keeps the earlier proposal to compare. Let's ask for a three bedroom home on each of two floors instead.", run: async () => { fire("prach-ask-text", "Make it 3 BHK, one home per floor, two floors, home on the ground"); await sleep(9000); }, hold: 1500 },
  { page: "/project", say: "Here it is in 3D, on its real street. The roof lifts off and every room shows its size.", run: async () => { fire("prach-agent", [{ type: "go", step: "twin" }]); await sleep(7000); }, hold: 800 },
  { page: "/project", ai: true, say: "Then every rule. I'll ask the agent to fix everything it safely can.", run: async () => { fire("prach-ask-text", "Fix everything you can"); await sleep(9000); }, hold: 1500 },
  { page: "/project", ai: true, say: "Finally, filing. Sample documents go in, and the AI reads the deed, patta and survey sketch to check the owner, survey number and size before the officer ever sees them.", run: async () => { fire("prach-agent", [{ type: "go", step: "submit" }]); await sleep(2500); await waitFor(() => clickText(/Fill with sample documents/), 8000); await waitFor(() => clickText(/Check the documents with AI/), 10000); await waitFor(() => /read the documents|Check the documents again/.test(document.body.innerText), 40000); }, hold: 3000 },
  { page: "/project", say: "The applicant e-signs the declaration, and Prach files the same form, drawings and fees with the right office.", run: async () => { await signAndFile(); await sleep(2500); }, hold: 1200 },
  { page: "/project", say: "The officer reviews the same file live, with every check and clause.", run: async () => { window.location.assign("/authority?demo=1"); await sleep(4000); } },
  { page: "/authority", say: "This is the officer's desk. The file arrives with auto-scrutiny, every clause, a site inspection checklist, and approve, query or reject. Prach: proof, checked.", run: async () => { await sleep(1500); if (/No applications yet/.test(document.body.innerText)) { clickText(/Sample files/); await sleep(2500); } const first = document.querySelector<HTMLElement>("aside button.w-full, [class*='rounded-2xl p-3 text-left']"); first?.click(); await sleep(6000); }, hold: 3000 },
];

export function DemoDirector() {
  const path = usePathname();
  const router = useRouter();
  const [beat, setBeat] = useState<number | null>(null);
  const [caption, setCaption] = useState<{ text: string; ai?: boolean } | null>(null);
  const stop = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  const end = () => {
    stop.current = true;
    audio.current?.pause();
    try {
      sessionStorage.removeItem("prach-demo");
    } catch {}
    setBeat(null);
    setCaption(null);
  };

  const speak = async (text: string) => {
    const est = Math.max(2500, text.split(" ").length * 380);
    try {
      const r = await fetch("/api/voice?op=tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob());
      const a = new Audio(url);
      audio.current = a;
      await new Promise<void>((res) => {
        a.onended = () => res();
        a.onerror = () => res();
        a.play().catch(() => sleep(est).then(() => res()));
      });
    } catch {
      await sleep(est);
    }
  };

  // start or resume
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    let at: number | null = null;
    try {
      const saved = sessionStorage.getItem("prach-demo");
      if (q.get("demo") === "1" && path === "/" && !saved) at = 0;
      else if (saved) at = Number(saved);
    } catch {}
    if (q.get("demo") === "1" && path === "/") {
      try {
        sessionStorage.removeItem("prach-welcome");
        sessionStorage.setItem("prach-demo", "0");
      } catch {}
      at = 0;
    }
    if (at === null || !Number.isFinite(at)) return;
    const t = window.setTimeout(() => setBeat(at), path === "/" && at === 0 ? 5200 : 2500);
    return () => window.clearTimeout(t);
  }, [path]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
    };
    const go = () => {
      try {
        sessionStorage.removeItem("prach-welcome");
        sessionStorage.setItem("prach-demo", "0");
      } catch {}
      window.scrollTo(0, 0);
      setBeat(0);
    };
    window.addEventListener("keydown", k);
    window.addEventListener("prach-demo-start", go);
    return () => {
      window.removeEventListener("keydown", k);
      window.removeEventListener("prach-demo-start", go);
    };
  });

  useEffect(() => {
    if (beat === null) return;
    const b = BEATS[beat];
    if (!b) {
      const t = window.setTimeout(end, 0);
      return () => window.clearTimeout(t);
    }
    if (b.page !== path) {
      if (b.page === "/" || b.page === "/authority") router.push(b.page);
      return;
    }
    stop.current = false;
    let dead = false;
    (async () => {
      try {
        sessionStorage.setItem("prach-demo", String(beat));
      } catch {}
      setCaption({ text: b.say, ai: b.ai });
      // beats that leave the page: remember where to resume
      if (beat + 1 < BEATS.length && BEATS[beat + 1].page !== b.page) {
        try {
          sessionStorage.setItem("prach-demo", String(beat + 1));
        } catch {}
      }
      await Promise.all([speak(b.say), b.run ? Promise.resolve(b.run()) : Promise.resolve()]);
      if (dead || stop.current) return;
      await sleep(b.hold ?? 600);
      if (dead || stop.current) return;
      const next = beat + 1;
      try {
        sessionStorage.setItem("prach-demo", String(next));
      } catch {}
      if (next >= BEATS.length) {
        await sleep(2000);
        end();
      } else if (BEATS[next].page === path) setBeat(next);
    })();
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat, path]);

  return (
    <AnimatePresence>
      {beat !== null && caption && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="pointer-events-none fixed inset-x-0 bottom-6 z-[150] flex justify-center px-4">
          <div className="pointer-events-auto flex max-w-[760px] items-start gap-3 rounded-[22px] bg-[#1f160e]/92 px-5 py-3.5 text-[#fbf3e6] shadow-[0_20px_60px_-20px_rgba(0,0,0,.7)] backdrop-blur">
            <span className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#ffb27a]">
              Demo {beat + 1}/{BEATS.length}
            </span>
            <AnimatePresence mode="wait">
              <motion.p key={caption.text} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-[14.5px] leading-snug">
                {caption.ai && <AiMark size="xs" className="mr-2" />}
                {caption.text}
              </motion.p>
            </AnimatePresence>
            <button onClick={end} className="ml-2 rounded-full p-1 text-white/60 hover:text-white" aria-label="Stop the demo">
              <X size={15} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
