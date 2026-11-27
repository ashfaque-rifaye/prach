# Prach × Higgsfield: shot list

The airliner-booking recipe, applied to a street of permits. The 3D twin is the
source of truth; image and video models only dress it up. Every generated asset
is labelled **AI illustration** in the app, and the evidence in a memo is always
the sealed photos, never these.

## Status (27 Nov)

Made with **Google Flow** instead (Nano Banana 2.1 images, Veo 3.1 Quality video, 200 of the
included Flow credits) and saved in `public/media/`:

| File | What it is |
|---|---|
| `prach-flyin.mp4` | 8 s drone rise from a 3/4 aerial to a roofs-off top-down view (home street) |
| `prach-house-sanctioned.jpg` | the demo house as permitted: G+1, door, open terrace, forecourt |
| `prach-house-built.jpg` | the same house as built: shop shutter, extra floor, terrace room, wall pushed out |
| `prach-reveal.mp4` | 8 s locked-off transformation from sanctioned to built (demo memo) |

Still open: shot A (photoreal edit of the exported plan plate). Only an edit of our own plate keeps
the houses aligned with the hover hotspots, so the Photoreal tab stays hidden until it exists.

## Why this runs in Claude chat, not Claude Code

Higgsfield's free-trial unlimited generations work only in **Claude chat, Claude
Cowork and ChatGPT**. From Claude Code the same request is refused ("unlimited
generations are not available"), and the account has 0 credits, so nothing is
generated or charged from here. Generate in Claude chat; Claude Code can then
read the results from your Higgsfield library and wire them in.

## Step 1: plates (done)

Exported from the twin (`/?plates=1` → Export plates on the dev server):

- `public/media/plates/prach-street-plan.png` (3840×2160, top-down, roofs off, flat blue)
- `public/media/plates/prach-street-three-quarter.png` (3840×2160, 3/4 view)
- matching `*-boxes.json` with every house's screen box (already copied to `public/media/`)

## Step 2: paste this into a new Claude chat (Higgsfield connector on)

Attach the two plate PNGs, then send:

```text
Use Higgsfield with my unlimited trial generations (use_unlim true). Never spend credits.
Model for images: gpt_image_2_6, quality high, resolution 2k unless stated. Video: seedance_2_5, 1080p, no audio.

A) Edit the attached TOP-DOWN plate (prach-street-plan.png), aspect 16:9:
"Make this 3D render a photoreal aerial cutaway of a residential street in Chennai, India at golden hour. Keep every building EXACTLY where it is, same footprint, same walls, room for room. Roofs stay off so we look into the top floor: terracotta and polished stone floors, beds, sofas, kitchen counters. Replace the flat blue background with neighbouring rooftops, coconut trees and dusty lanes. The road becomes tarmac with two-wheelers and an auto-rickshaw. Soft long shadows. No text, no logos, no people visible."

B) Same edit on the attached 3/4 plate (prach-street-three-quarter.png), aspect 16:9, same wording but "three-quarter aerial view".

C) New image, aspect 4:3:
"Photoreal street-level photograph of a narrow concrete G+2 residential house in Velachery, Chennai. Ground floor: small shop with a grey rolling metal shutter and a plain red signboard with no readable text. Two residential floors above, cream paint, simple windows. On the terrace, a small roofed room and a black water tank. The house almost touches the low compound wall. Neighbours partly visible, overhead wires, a coconut tree, overcast daylight, slightly wet road. Eye level from across the street, 35mm, straight verticals. No people, no readable text."

D) Edit image C, aspect 4:3:
"Same house, same street, same camera and light, but as its permit allowed: only ground + 1 floor, no shop shutter (a front door and a window instead), an open terrace with just a parapet and the water tank, and the front wall set back further behind a small paved forecourt."

E) Video from B (start frame) to A (end frame), 6 s:
"One smooth continuous camera move, no cuts: rising from the three-quarter aerial until the camera looks straight down on the street. Steady, cinematic, slight ease-out."

F) Video from D (start frame) to C (end frame), 5 s:
"Locked-off camera, no cuts. The permitted house transforms into the built one: a shop shutter appears on the ground floor, a third floor rises, the terrace room gets a roof. Realistic, slow."

When each finishes, show me the result and its job id.
```

## Step 3: tell Claude Code "pull the Higgsfield results"

Claude Code reads your Higgsfield library (no cost), shows you each file and its
size, and on your OK saves them as:

| Shot | File in `public/media/` | Where it appears |
|---|---|---|
| A | `prach-street-plan.jpg` | Home → street → **Photoreal** tab, with hover hotspots |
| B | (reference) | Start frame for E |
| C | `prach-house-built.jpg` | Demo memo → sanctioned vs built slider |
| D | `prach-house-sanctioned.jpg` | Demo memo → slider |
| E | `prach-flyin.mp4` | Home → plays once, then hands over to the live 3D twin |
| F | `prach-reveal.mp4` | Demo memo, under the slider |

Every slot is optional: without a file the app shows the live 3D twin instead.
