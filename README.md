# Face Match Tool

Face Match Tool is a desktop app that compares two photos and displays **Match** or **No Match** with a similarity score. Image processing runs locally.

## Requirements

- Node.js 22 or newer
- npm

## Run the app

Extract the ZIP and run these commands from a terminal in the extracted folder.

```sh
npm install
npm start
```

Choose a JPG, JPEG, PNG, WebP, or BMP image for each slot, then click **Compare**.
The same app also runs in a browser with no install when the `app/` folder is served by a static web server.

## How it works

- The Electron renderer shows both previews, runs the comparison, and displays the result.
- A single `@vladmandic/human` 3.3.6 instance loads the local models on the first comparison and reuses them afterward.
- BlazeFace detects faces, FaceMesh locates facial landmarks, and FaceRes generates the face embeddings.
- Human compares the two embeddings and returns a similarity score from 0 to 1.
- The threshold is 0.5. Scores of 0.5 or higher display **Match**, and lower scores display **No Match**.

## Error handling

- Canceling the file picker preserves the existing selections and result.
- If a selected file cannot be opened, the app displays an error. If the file cannot be decoded as an image, comparison stops with `Could not compare these images: the file is not a readable image`.
- If no face is detected, the message identifies **Face 1**, **Face 2**, or both.
- Model-loading and comparison failures display a readable error. The app disables **Compare** while processing to prevent duplicate comparisons.

## Known limitations

- The app compares one face per photo. If several faces are detected, it uses the first detected face.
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
