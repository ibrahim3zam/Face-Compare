# Face Match Tool interview walkthrough

## 1. What the app does

Face Match Tool is a desktop app that lets you select and preview two photos side by side. When you click **Compare**, it finds faces in both photos and selects the highest-confidence face in each, with boxes you can click to change the selection. It shows **Match**, **No Match**, or **Uncertain** with a similarity score, or explains what went wrong if it cannot compare the photos.

## 2. File and folder map

| File or folder | What it does | What happens if you delete it |
| --- | --- | --- |
| `package.json` | Pins Electron and Human and defines `npm start`, which runs `electron .` with `main.js` as the entry point. | npm loses the project's start command and dependency declarations. |
| `package-lock.json` | Records the exact dependency tree for this checkout, including indirect dependencies. | An existing install can still run. The next `npm install` generates a new lockfile and may resolve different indirect versions. |
| `main.js` | Starts the local HTTP server, opens the Electron window, handles the native picker, and reads the file the user selects. | Electron cannot start the app. |
| `preload.js` | Exposes `window.api.pickImage()` to the page through Electron's bridge. | Electron cannot load the bridge, so the renderer falls back to the browser file input when it finds no `window.api`. |
| `app/` | Holds the files served to the window. | Startup fails when the main process tries to resolve the server's root directory. |
| `app/index.html` | Defines the two cards, controls, status and result areas, **How it works** panel, and inline styles. It loads `renderer.js` as a module. | The window's page request gets HTTP 404. |
| `app/renderer.js` | Handles image selection, previews, shortcuts, model loading, face detection, face choice, and result display. | The page layout appears, but the buttons have no handlers and **Compare** stays disabled. |
| `app/vendor/` | Holds the browser-ready Human library used by the renderer. | Removing it also removes the renderer's Human import, so the renderer module never starts. |
| `app/vendor/human.esm.js` | Provides the Human class and its browser-side model and matching code. | The module import gets HTTP 404, so previews and comparison stop working. |
| `app/models/` | Holds the three local models and their weights. | Image selection still works, but the first comparison cannot load the required models. |
| `app/models/blazeface.json` | Describes the BlazeFace detector and points to its weights. | Model loading cannot read the detector's definition. |
| `app/models/blazeface.bin` | Stores the BlazeFace weights used to locate faces. | The detector definition can be fetched, but its weights cannot be loaded. |
| `app/models/facemesh.json` | Describes FaceMesh and points to its weights. | Model loading cannot read the facial landmark model's definition. |
| `app/models/facemesh.bin` | Stores the FaceMesh weights used to locate landmarks. | The landmark model cannot load its weights. |
| `app/models/faceres.json` | Describes FaceRes and points to its weights. | Model loading cannot read the face embedding model's definition. |
| `app/models/faceres.bin` | Stores the FaceRes weights used to generate embeddings. | The embedding model cannot load its weights. |
| `node_modules/` | Holds the installed npm dependencies, including the Electron launcher. | `npm start` cannot find the local Electron launcher until you run `npm install` again. |
| `README.md` | Explains setup, behavior, versions, and limitations. | The app still runs and the setup guide is gone. |
| `.gitignore` | Tells Git to ignore `node_modules/`. | The app still runs and installed dependencies can appear as untracked files. |
| `face-match-tool.zip` | Packages the source and local model assets for sharing. | The checkout still runs and the shareable archive is gone. |
| `WALKTHROUGH.md` | Explains the project for an interview. | The app still runs and the interview notes are gone. |

## 3. From Choose image to a result

1. **`main.js`, `app.whenReady().then(...)` and `serveFile()`.** At startup, the main process starts the HTTP server and opens the window. `serveFile()` sends the HTML, renderer module, and Human bundle to the window. The model files are fetched later.
2. **`app/renderer.js`, the Choose button's click handler and `selectImage()`.** The handler calls `selectImage()`, which disables the controls while waiting for a file. On desktop it uses `window.api.pickImage()`. In a browser, `pickBrowserImage()` uses a hidden file input. Dropping an image on a card uses `readImageFile()` and the same selection flow.
3. **`preload.js`, `pickImage()`.** The bridge calls `ipcRenderer.invoke('pick-image')`. IPC is Electron's way for the page and main process to exchange messages.
4. **`main.js`, the `ipcMain.handle('pick-image', ...)` callback.** It calls `dialog.showOpenDialog()` for one file. On selection, it uses `readFile()` to read the bytes and returns the filename and a base64 data URL. Canceling returns `null`.
5. **`app/renderer.js`, `selectImage()` and `setSlotImage()`.** The new image goes into its slot. The app displays the preview and filename, clears that slot's face boxes, and clears the old result. Canceling the picker leaves the existing selections and result in place. **Compare** becomes available once both slots have an image and the controls are idle.
6. **`app/renderer.js`, the Compare click handler and the keyboard handler.** Click **Compare**, or press **Enter** when Compare is enabled and focus is outside a face box or the **How it works** summary. The app shows **Comparing...**, disables the controls, and awaits `human.load()` the first time it needs the models.
7. **`app/renderer.js`, `loadDetectionImage()`.** The handler displays **Detecting faces...**. For each slot that still needs detection, the helper decodes the image and uses a canvas to shrink it if its longest side exceeds 1600 pixels. Replacing one image keeps the other slot's detections and face choice.
8. **`app/renderer.js`, `human.detect()`, `showFaces()`, and `updateFaceSelection()`.** The handler detects all faces in each photo the first time that photo is compared. It draws a box around every detection, shows the face count above the preview, and selects the face with the highest detection confidence. Clicking another box changes the selection and immediately recomputes the result if both photos have detected faces.
9. **`app/renderer.js`, `showComparison()`.** If a photo has no detected face, it names the affected slot or slots. Otherwise, it calls `human.match.similarity()` on the two selected faces. It displays **Match** at `0.55` or above, **No Match** at `0.45` or below, and **Uncertain - too close to call** in between. The score appears to two decimal places above a similarity bar. The Compare handler's `finally` block clears the progress status and restores the controls.
10. **`app/renderer.js`, the keyboard handler, and `app/index.html`, the `<details>` panel.** Press **Escape** to clear both images, face boxes, and the result. The **How it works** panel at the bottom starts closed and explains the score and cutoffs when expanded.

## 4. Technical decisions and why

- **Electron and plain JavaScript.** Electron gives the project a desktop window, a native file dialog, and a Chromium renderer that can use the browser build of Human. Two inputs and one action fit plain HTML and JavaScript, so there is no framework, bundler, or build step.
- **HTTP on `127.0.0.1`.** A loopback HTTP server gives the ES module and the model fetches a regular browser origin with explicit content types. Pages opened through `file://` can run into browser restrictions when modules fetch local files. Port `0` lets the OS pick a free port. `serveFile()` checks both the requested path and its resolved filesystem path to keep requests inside `app/`.
- **Context isolation and a narrow preload API.** `contextIsolation: true` separates the page's JavaScript environment from preload, and `nodeIntegration: false` keeps Node APIs out of the page. The bridge exposes one operation, a user-driven picker. The main process reads the selected file, and the renderer receives only its basename and image bytes as a data URL.
- **A vendored browser bundle.** `human.esm.js` is the ready-to-use browser build. A relative import works with the plain browser module loader, and the server only needs to serve `app/`. When updating Human, the vendored bundle and model files need to be updated together.
- **Six model files.** BlazeFace locates faces, FaceMesh estimates facial landmarks, and FaceRes produces the embedding, a numeric description of the face. Each model needs a JSON definition and a binary weights file. The Human configuration disables unrelated features so the app needs only those three pairs.
- **First-comparison loading.** Lazy loading lets the window and file pickers become available without waiting for model initialization. The first comparison pays that cost and shows a loading message. Later comparisons reuse the loaded models.
- **One Human instance with WebGL.** The renderer can use GPU acceleration when available and can reuse the same loaded models. Frame caching is disabled because the inputs are separate still photos and each one needs its own detection.
- **Two cutoffs around the original `0.5`.** The brief specified `0.5`. In the sample comparisons, the same photo scored `1.00`, two photos of the same person scored `0.62`, a photo of the same person in sunglasses scored `0.47`, and a six-year-old photo of that person scored `0.43–0.48`. Those measurements informed an uncertainty band around `0.5`. The app shows **Match** at `0.55` or above, **No Match** at `0.45` or below, and **Uncertain** strictly between them.
- **Resizing and control state.** A canvas caps the detector input at 1600 pixels on the longest side to reduce work on large phone photos. The preview still uses the selected photo. The renderer disables actions during a file pick or comparison to avoid duplicate work or changes to inputs mid-comparison.

## 5. What is most likely to break

| Failure | What you see |
| --- | --- |
| Missing dependencies or a failed Electron download | `npm start` fails in the terminal before a window appears. |
| Broken page, module path, or content type | The window may show a failed page load, or the layout may appear with inactive controls. Check the developer console for a 404 or a module-loading error. |
| Broken preload bridge or a file the main process cannot read | **Choose image** may fail to open the picker or show **Could not open the selected image.** |
| Corrupt image or a text file renamed to an image extension | The picker can accept the extension, but comparison displays **Could not compare these images: the file is not a readable image** after the browser fails to decode it. |
| Missing model assets or an unavailable WebGL backend | The first **Compare** is where the problem surfaces. Look for an error after **Loading face models...**, and check the console and model requests for the cause. |
| Very small, side-on, or obscured face | The app may say **No face detected** and name the slot even when a person is visible in the photo. |
| A score in the uncertainty band | A score strictly between `0.45` and `0.55` shows **Uncertain - too close to call**. Sunglasses or the age of a photo can lower the score even for the same person. |

## 6. Five questions a reviewer might ask

**1. Why did you choose Electron and a local HTTP server?**

Electron gave me a desktop window and a native file picker while letting me write the UI in plain JavaScript. I serve the browser module and models from loopback HTTP so they load from a regular origin with the right content types.

**2. What happens when you click Choose image?**

The renderer calls a small preload API that sends an IPC request to the main process. The main process opens the dialog, reads the chosen file, and sends back the filename and image bytes so the renderer can preview it.

**3. What exactly is the app comparing?**

The app detects the faces in each photo and lets me confirm which two to compare by clicking their boxes. It compares the numeric fingerprints for those two faces and returns a similarity score from zero to one.

**4. Why are there two thresholds, and how would you validate them?**

The brief started at `0.5`, and the same-person scores of `0.47` with sunglasses and `0.43–0.48` with an older photo informed the `0.45` and `0.55` cutoffs with **Uncertain** in between. I'd validate both cutoffs on labeled same-person and different-person photo pairs and measure false matches, missed matches, and how often the app returns **Uncertain**.

**5. How do you keep the app responsive and handle bad inputs?**

I defer model loading until the first comparison, resize large inputs before detection, and disable the controls while work is in progress. The app reports unreadable files and names any slot without a detected face, then restores the controls so the user can try again.
