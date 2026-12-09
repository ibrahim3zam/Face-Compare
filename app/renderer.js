import { Human } from './vendor/human.esm.js';

const THRESHOLD = 0.5;
const MAX_DETECTION_SIDE = 1600;

const human = new Human({
  backend: 'webgl',
  modelBasePath: './models/',
  cacheSensitivity: 0,
  filter: { enabled: false },
  face: {
    enabled: true,
    detector: { enabled: true },
    mesh: { enabled: true },
    description: { enabled: true },
    emotion: { enabled: false },
    iris: { enabled: false },
    antispoof: { enabled: false },
    liveness: { enabled: false },
  },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  gesture: { enabled: false },
  segmentation: { enabled: false },
});

const status = document.querySelector('#model-status');
const selectionStatus = document.querySelector('#selection-status');
const compare = document.querySelector('#compare');
const result = document.querySelector('#result');
const chooseButtons = document.querySelectorAll('.choose');
const imagePicker = document.querySelector('#image-picker');
const selectedImages = [null, null];
let modelsLoaded = false;

function setBusy(busy) {
  chooseButtons.forEach((button) => { button.disabled = busy; });
  compare.disabled = busy || !selectedImages.every(Boolean);
}

function pickBrowserImage() {
  return new Promise((resolve, reject) => {
    const listeners = new AbortController();
    imagePicker.value = '';

    imagePicker.addEventListener('cancel', () => {
      listeners.abort();
      resolve(null);
    }, { signal: listeners.signal });

    imagePicker.addEventListener('change', () => {
      listeners.abort();
      const file = imagePicker.files[0];
      if (!file) {
        resolve(null);
        return;
      }

      const reader = new FileReader();
      reader.addEventListener('load', () => {
        resolve({ name: file.name, dataUrl: reader.result });
      }, { once: true });
      reader.addEventListener('error', () => reject(reader.error), { once: true });
      reader.addEventListener('abort', () => reject(new Error('Image reading was canceled.')), { once: true });
      reader.readAsDataURL(file);
    }, { signal: listeners.signal });

    imagePicker.click();
  });
}

document.querySelectorAll('.card').forEach((card, index) => {
  const button = card.querySelector('.choose');
  const preview = card.querySelector('img');
  const placeholder = card.querySelector('.preview span');
  const filename = card.querySelector('.filename');

  button.addEventListener('click', async () => {
    setBusy(true);
    try {
      const image = window.api === undefined
        ? await pickBrowserImage()
        : await window.api.pickImage();
      if (!image) return;

      selectionStatus.textContent = '';
      selectedImages[index] = image;
      preview.src = image.dataUrl;
      preview.hidden = false;
      placeholder.hidden = true;
      filename.textContent = image.name;
      result.replaceChildren();
    } catch {
      selectionStatus.textContent = 'Could not open the selected image.';
    } finally {
      setBusy(false);
    }
  });
});

async function loadDetectionImage(dataUrl) {
  const image = new Image();
  image.src = dataUrl;
  try {
    await image.decode();
  } catch {
    throw new Error('the file is not a readable image');
  }

  const longestSide = Math.max(image.naturalWidth, image.naturalHeight);
  if (longestSide <= MAX_DETECTION_SIDE) return image;

  const scale = MAX_DETECTION_SIDE / longestSide;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

  const context = canvas.getContext('2d');
  if (!context) throw new Error('could not resize the image');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

compare.addEventListener('click', async () => {
  if (compare.disabled) return;

  setBusy(true);
  selectionStatus.textContent = '';
  result.replaceChildren();

  try {
    if (!modelsLoaded) {
      status.textContent = 'Loading face models...';
      await human.load();
      modelsLoaded = true;
    }

    status.textContent = 'Detecting faces...';
    const [image1, image2] = await Promise.all(
      selectedImages.map(({ dataUrl }) => loadDetectionImage(dataUrl)),
    );
    const { face: [face1] } = await human.detect(image1);
    const { face: [face2] } = await human.detect(image2);

    if (!face1 || !face2) {
      const missing = [];
      if (!face1) missing.push('Face 1');
      if (!face2) missing.push('Face 2');
      result.textContent = `No face detected in ${missing.join(' and ')}`;
      return;
    }

    if (!face1.embedding?.length || !face2.embedding?.length) {
      throw new Error('could not extract an embedding from both faces');
    }
    const similarity = human.match.similarity(face1.embedding, face2.embedding);
    console.log('Similarity:', similarity);
    if (!Number.isFinite(similarity)) {
      throw new Error('could not calculate a similarity score');
    }

    const decision = document.createElement('div');
    decision.textContent = similarity >= THRESHOLD ? 'Match' : 'No Match';
    const score = document.createElement('div');
    score.textContent = `Similarity ${similarity.toFixed(2)} (threshold ${THRESHOLD})`;
    result.replaceChildren(decision, score);
  } catch (error) {
    result.textContent = `Could not compare these images: ${error.message || String(error)}`;
  } finally {
    status.textContent = '';
    setBusy(false);
  }
});
