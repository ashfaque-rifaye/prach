import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

// Dev-only: lets a generation tool open in another tab hand finished media to
// public/media/_incoming. Disabled in production builds.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Private-Network": "true", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, OPTIONS" };

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not available", { status: 404 });
  const { name, dataUrl } = (await request.json()) as { name: string; dataUrl: string };
  if (!/^[a-z0-9-]+\.(webp|png|jpg|jpeg|mp4)$/.test(name)) return new Response("Bad name", { status: 400, headers: CORS });
  const dir = path.join(process.cwd(), "public", "media", "_incoming");
  await mkdir(dir, { recursive: true });
  const buf = Buffer.from(String(dataUrl).split(",")[1] ?? "", "base64");
  await writeFile(path.join(dir, name), buf);
  return Response.json({ saved: name, bytes: buf.length }, { headers: CORS });
}
