import { z } from "zod";

/**
 * Cloud HD sharpening: asks our Hugging Face ZeroGPU Space (free GPU minutes) to run the heavy
 * 4x-UltraSharpV2 model over the z19 photo around a plot, and returns one JPEG 4× the size.
 * The browser cuts it into map tiles. Keys stay on the server.
 */
export const maxDuration = 120;

const SPACE = process.env.PRACH_HD_SPACE ?? "https://ashfaque94-prach-hd-sharpen.hf.space";
const Body = z.object({ x0: z.number().int(), y0: z.number().int(), n: z.number().int().min(1).max(3) });

export async function GET() {
  return Response.json({ hd: !!(process.env.HF_TOKEN && process.env.PRACH_HD_KEY) });
}

export async function POST(req: Request) {
  const token = process.env.HF_TOKEN,
    key = process.env.PRACH_HD_KEY;
  if (!token || !key) return Response.json({ error: "cloud HD is off" }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "x0, y0, n" }, { status: 400 });
  const { x0, y0, n } = parsed.data;
  const auth = { Authorization: `Bearer ${token}` };
  const t0 = Date.now();
  try {
    // Gradio's two-step API: queue the call, then read its event stream until it completes
    const q = await fetch(`${SPACE}/gradio_api/call/sharpen`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ data: [x0, y0, n, key] }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!q.ok) return Response.json({ error: `space ${q.status}` }, { status: 502 });
    const { event_id } = (await q.json()) as { event_id: string };
    // a free GPU can queue; give up after 75 s and let the browser fall back to its own GPU
    const ev = await fetch(`${SPACE}/gradio_api/call/sharpen/${event_id}`, { headers: auth, signal: AbortSignal.timeout(75_000) });
    const text = await ev.text();
    const done = text.split("\n\n").find((b) => b.startsWith("event: complete"));
    if (!done) {
      const err = text.split("\n\n").find((b) => b.startsWith("event: error"));
      return Response.json({ error: "space failed", detail: err?.slice(0, 300) ?? text.slice(0, 300) }, { status: 502 });
    }
    const data = JSON.parse(done.slice(done.indexOf("data:") + 5)) as [{ url?: string; path?: string }, number];
    const url = data[0]?.url ?? `${SPACE}/gradio_api/file=${data[0]?.path}`;
    const img = await fetch(url, { headers: auth, signal: AbortSignal.timeout(20_000) });
    if (!img.ok) return Response.json({ error: `file ${img.status}` }, { status: 502 });
    return new Response(await img.arrayBuffer(), {
      headers: {
        "content-type": "image/jpeg",
        "cache-control": "private, max-age=86400",
        "x-gpu-seconds": String(data[1] ?? ""),
        "x-total-ms": String(Date.now() - t0),
        "x-model": "4x-UltraSharpV2 (HF ZeroGPU)",
      },
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
