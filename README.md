# Face Match Tool

Face Match Tool is a desktop app that compares faces in two photos and displays **Match**, **No Match**, or **Uncertain** with a similarity score. Image processing runs locally.

## Requirements

- Node.js 22 or newer
- npm

## Run the app

Extract the ZIP and run these commands from a terminal in the extracted folder.

```sh
npm install
npm start
```

Choose or drop a JPG, JPEG, PNG, WebP, or BMP image into each slot, then click **Compare** or press **Enter**. Use **Esc** to clear both images and the result.
The same app also runs in a browser with no install when the `app/` folder is served by a static web server.

## How it works

- The Electron renderer shows both previews, runs the comparison, and displays the result.
- Face detection loads on the first comparison and reuses its files on later comparisons.
- The app draws a box around every detected face and starts with the highest-confidence one in each photo. Click another box to compare that face.
- The two selected faces are represented as numeric fingerprints and compared on a similarity scale from 0 to 1.
- Scores at or above 0.55 display **Match**. Scores at or below 0.45 display **No Match**. Scores in between display **Uncertain**.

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
