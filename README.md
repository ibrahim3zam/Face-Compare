# Face Match Tool

Face Match Tool is a desktop app that compares faces in two photos and displays **Match**, **No Match**, or **Uncertain** with a similarity score. Image processing runs locally.

## Run the packaged app

Extract `Face-Match-Tool-win32-x64.zip` and double-click **Face Match Tool.exe** in the extracted folder. The ZIP includes the Node.js runtime and model weights. The app runs directly from the folder and works fully offline.

Windows may show a SmartScreen warning because the app is unsigned. Click **More info**, then **Run anyway**.

## Run from source

Running from source requires Node.js 22 or newer and the model file `models/w600k_r50.onnx`. The model file is not included in this repository. See [Model licence](#model-licence).

Run these commands from the project folder.

```sh
npm install
npm start
```

## Using the app

Choose or drop a JPG, JPEG, PNG, WebP, or BMP image into each slot, then click **Compare** or press **Enter**. Use **Esc** to clear both images and the result.
The `app/` folder can be served in a browser for image previews. Comparison runs in the Electron app.

## How it works

- Human detects faces and their landmarks in the Electron renderer. The app selects the highest-confidence face in each photo by default. Click another face box to change the selection.
- The renderer aligns each selected face to the five standard ArcFace reference points in a 112 × 112 crop.
- `onnxruntime-node` runs the ArcFace model in the main process to produce a 512-number embedding for each face.
- The renderer compares the two embeddings using cosine similarity.
- Scores at or above 0.45 display **Match**. Scores at or below 0.35 display **No Match**. Scores in between display **Uncertain**.

## Model licence

This project uses the ArcFace face-recognition model w600k_r50.onnx from the InsightFace buffalo_l package. InsightFace's code is MIT-licensed, but its pretrained models are released for non-commercial research use only. Commercial use of these weights requires a licence from InsightFace (recognition-oss-pack@insightface.ai). The model files are not distributed in this repository.

## Error handling

- Canceling the file picker preserves the existing selections and result.
- If a selected file cannot be opened, the app displays an error. If the file cannot be decoded as an image, comparison stops with `Could not compare these images: the file is not a readable image`.
- If no face is detected, the message identifies **Face 1**, **Face 2**, or both.
- Model-loading and comparison failures display a readable error. The app disables **Compare** while processing to prevent duplicate comparisons.

## Known limitations

- Sunglasses or other obstructions can lower the similarity score for photos of the same person into the **Uncertain** band.
- Very small or side-on faces may be missed.
- A comparison can take a few seconds without GPU acceleration. Large images are resized for detection to at most 1600 pixels on their longest side.

## Exact versions

| Component | Version |
| --- | --- |
| Face Match Tool | 1.0.0 |
| Electron | 45.6.2 |
| `@vladmandic/human` | 3.3.6 |
| Node.js used for local verification | 26.12.1 |
| npm used for local verification | 11.20.0 |
