import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

// Dev-only: saves exported twin plates into public/media/plates so they can be
// uploaded to an image model. Disabled in production builds.
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not available", { status: 404 });
  const { name, dataUrl, json } = (await request.json()) as { name: string; dataUrl?: string; json?: unknown };
  if (!/^[a-z0-9-]+\.(png|json)$/.test(name)) return new Response("Bad name", { status: 400 });
  const dir = path.join(process.cwd(), "public", "media", "plates");
  await mkdir(dir, { recursive: true });
  const body = name.endsWith(".png") ? Buffer.from(String(dataUrl).split(",")[1] ?? "", "base64") : JSON.stringify(json, null, 2);
  await writeFile(path.join(dir, name), body);
  return Response.json({ saved: `public/media/plates/${name}` });
}

// Dev-only: serve a saved plate with CORS so an image tool open in another tab can fetch it.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Private-Network": "true", "Access-Control-Allow-Headers": "*" };
export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not available", { status: 404 });
  const name = new URL(request.url).searchParams.get("name") ?? "";
  if (!/^[a-z0-9-]+\.png$/.test(name)) return new Response("Bad name", { status: 400 });
  const { readFile } = await import("node:fs/promises");
  const buf = await readFile(path.join(process.cwd(), "public", "media", "plates", name));
  return new Response(new Uint8Array(buf), { headers: { ...CORS, "content-type": "image/png" } });
}
