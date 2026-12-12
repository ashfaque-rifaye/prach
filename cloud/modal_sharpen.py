"""Prach · cloud HD sharpening on Modal (free Starter credits).

The heavy 4x-UltraSharpV2 model (DAT2 transformer, CC BY-NC-SA 4.0 by Kim2091), its
weights pulled from Hugging Face, runs on a cloud GPU and sharpens the z19 satellite
photo around a plot. The browser cuts the result into z20/z21 map tiles.

Deploy:   py -3.13 -m modal deploy cloud/modal_sharpen.py
Secret:   modal secret "prach-hd" with PRACH_HD_KEY (the Next.js route sends it).
"""

import io
import os

import modal

try:  # only needed inside the container
    from fastapi import Request
except ImportError:  # pragma: no cover
    Request = object

MODEL_REPO = "Eric111/huggingworld_onnx-image-models"
MODEL_FILE = "4x-UltraSharpV2_fp32_op17.onnx"
TILE_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/19/{y}/{x}"


def _fetch_model():
    from huggingface_hub import hf_hub_download

    hf_hub_download(MODEL_REPO, MODEL_FILE, local_dir="/model")


image = (
    modal.Image.from_registry("nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04", add_python="3.11")
    .pip_install("onnxruntime-gpu==1.20.2", "numpy<2.3", "pillow", "requests", "huggingface_hub", "fastapi[standard]")
    .run_function(_fetch_model)
)

app = modal.App("prach-hd-sharpen", image=image)

WIN, PAD, UP = 256, 16, 4
CORE = WIN - 2 * PAD


@app.cls(gpu="T4", scaledown_window=240, timeout=180, secrets=[modal.Secret.from_name("prach-hd")])
@modal.concurrent(max_inputs=2)
class Sharpen:
    @modal.enter()
    def load(self):
        import onnxruntime as ort

        self.sess = ort.InferenceSession(f"/model/{MODEL_FILE}", providers=["CUDAExecutionProvider", "CPUExecutionProvider"])
        self.inp = self.sess.get_inputs()[0].name
        self.provider = self.sess.get_providers()[0]

    def _mosaic(self, x0: int, y0: int, n: int):
        import numpy as np
        import requests
        from PIL import Image

        W = n * 256
        out = np.zeros((W, W, 3), np.uint8)
        s = requests.Session()
        s.headers["User-Agent"] = "prach-hd/1.0"
        for j in range(n):
            for i in range(n):
                r = s.get(TILE_URL.format(x=x0 + i, y=y0 + j), timeout=20)
                r.raise_for_status()
                out[j * 256 : (j + 1) * 256, i * 256 : (i + 1) * 256] = np.asarray(Image.open(io.BytesIO(r.content)).convert("RGB"))
        return out

    def _upscale(self, img):
        import numpy as np

        H, W, _ = img.shape
        x = img.astype(np.float32) / 255.0
        # edge-repeat padding so every window is a full 256 px with context all round
        padded = np.pad(x, ((PAD, PAD + WIN), (PAD, PAD + WIN), (0, 0)), mode="edge")
        out = np.zeros((H * UP, W * UP, 3), np.float32)
        for cy in range(0, H, CORE):
            for cx in range(0, W, CORE):
                win = padded[cy : cy + WIN, cx : cx + WIN].transpose(2, 0, 1)[None]
                y = self.sess.run(None, {self.inp: np.ascontiguousarray(win)})[0][0].transpose(1, 2, 0)
                ch, cw = min(CORE, H - cy) * UP, min(CORE, W - cx) * UP
                out[cy * UP : cy * UP + ch, cx * UP : cx * UP + cw] = y[PAD * UP : PAD * UP + ch, PAD * UP : PAD * UP + cw]
        return np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8)

    @modal.fastapi_endpoint(method="POST")
    def run(self, body: dict, request: Request):
        import time

        from fastapi import HTTPException, Response
        from PIL import Image

        if request.headers.get("x-prach-key") != os.environ["PRACH_HD_KEY"]:
            raise HTTPException(status_code=401, detail="bad key")
        try:
            x0, y0, n = int(body["x0"]), int(body["y0"]), int(body.get("n", 3))
        except Exception:
            raise HTTPException(status_code=400, detail="x0, y0, n")
        if not 1 <= n <= 3:
            raise HTTPException(status_code=400, detail="n must be 1..3")
        t0 = time.time()
        src = self._mosaic(x0, y0, n)
        up = self._upscale(src)
        # keep 10% of a plain bicubic enlargement: holds colours true where the model invents texture
        base = Image.fromarray(src).resize((up.shape[1], up.shape[0]), Image.BICUBIC)
        img = Image.blend(base, Image.fromarray(up), 0.9)
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=86, optimize=True)
        gpu_s = round(time.time() - t0, 2)
        return Response(
            content=buf.getvalue(),
            media_type="image/jpeg",
            headers={"x-gpu-seconds": str(gpu_s), "x-provider": self.provider, "x-model": "4x-UltraSharpV2", "cache-control": "public, max-age=604800"},
        )
