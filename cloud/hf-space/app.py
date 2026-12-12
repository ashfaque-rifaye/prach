"""Prach · HD sharpening on Hugging Face ZeroGPU (free)."""

import io
import os
import time

import gradio as gr
import numpy as np
import requests
import spaces
import torch
from huggingface_hub import hf_hub_download
from PIL import Image
from spandrel import ModelLoader

TILE_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/19/{y}/{x}"
KEY = os.environ.get("PRACH_HD_KEY", "")
WIN, PAD, UP = 256, 16, 4
CORE = WIN - 2 * PAD

model = ModelLoader().load_from_file(hf_hub_download("Kim2091/UltraSharpV2", "4x-UltraSharpV2.safetensors")).model.eval()
model.to("cuda")  # ZeroGPU attaches the GPU inside @spaces.GPU calls


def mosaic(x0: int, y0: int, n: int) -> np.ndarray:
    out = np.zeros((n * 256, n * 256, 3), np.uint8)
    s = requests.Session()
    s.headers["User-Agent"] = "prach-hd/1.0"
    for j in range(n):
        for i in range(n):
            r = s.get(TILE_URL.format(x=x0 + i, y=y0 + j), timeout=20)
            r.raise_for_status()
            out[j * 256 : (j + 1) * 256, i * 256 : (i + 1) * 256] = np.asarray(Image.open(io.BytesIO(r.content)).convert("RGB"))
    return out


@spaces.GPU(duration=40)
def upscale(img: np.ndarray) -> np.ndarray:
    H, W, _ = img.shape
    x = torch.from_numpy(img).float().div(255).permute(2, 0, 1)[None].cuda()
    x = torch.nn.functional.pad(x, (PAD, PAD + WIN, PAD, PAD + WIN), mode="replicate")
    out = torch.zeros((1, 3, H * UP, W * UP), device="cuda")
    with torch.inference_mode():
        for cy in range(0, H, CORE):
            for cx in range(0, W, CORE):
                y = model(x[:, :, cy : cy + WIN, cx : cx + WIN]).float()
                ch, cw = min(CORE, H - cy) * UP, min(CORE, W - cx) * UP
                out[:, :, cy * UP : cy * UP + ch, cx * UP : cx * UP + cw] = y[:, :, PAD * UP : PAD * UP + ch, PAD * UP : PAD * UP + cw]
    return out[0].clamp(0, 1).mul(255).round().byte().permute(1, 2, 0).cpu().numpy()


def sharpen(x0: float, y0: float, n: float, key: str):
    if not KEY or key != KEY:
        raise gr.Error("bad key")
    x0, y0, n = int(x0), int(y0), int(n)
    if not 1 <= n <= 3:
        raise gr.Error("n must be 1..3")
    t0 = time.time()
    src = mosaic(x0, y0, n)
    up = upscale(src)
    base = Image.fromarray(src).resize((up.shape[1], up.shape[0]), Image.BICUBIC)
    img = Image.blend(base, Image.fromarray(up), 0.9)
    path = f"/tmp/hd_{x0}_{y0}_{n}.jpg"
    img.save(path, "JPEG", quality=86, optimize=True)
    return path, round(time.time() - t0, 2)


demo = gr.Interface(
    sharpen,
    [gr.Number(label="x0"), gr.Number(label="y0"), gr.Number(label="n", value=3), gr.Textbox(label="key", type="password")],
    [gr.Image(type="filepath", format="jpeg", label="sharpened"), gr.Number(label="seconds")],
    api_name="sharpen",
    title="Prach HD sharpen",
)
demo.queue(max_size=8).launch()
