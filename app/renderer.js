import { Human } from './vendor/human.esm.js';

const MATCH_THRESHOLD = 0.55;
const NO_MATCH_THRESHOLD = 0.45;
const MAX_DETECTION_SIDE = 1600;
const MAX_FACE_CANDIDATES = 896;

const human = new Human({
  backend: 'webgl',
  modelBasePath: './models/',
  cacheSensitivity: 0,
  filter: { enabled: false },
  face: {
    enabled: true,
    detector: { enabled: true, maxDetected: MAX_FACE_CANDIDATES },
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
const imagePicker = document.querySelector('#image-picker');
const slots = [...document.querySelectorAll('.card')].map((card) => ({
  card,
  button: card.querySelector('.choose'),
  previewBox: card.querySelector('.preview'),
  preview: card.querySelector('.preview img'),
  placeholder: card.querySelector('.preview span'),
  filename: card.querySelector('.filename'),
  faceCount: card.querySelector('.face-count'),
  faceBoxes: card.querySelector('.face-boxes'),
  image: null,
  faces: null,
  selectedFace: 0,
}));
let modelsLoaded = false;
let busy = false;
let resetVersion = 0;

function setBusy(value) {
  busy = value;
  for (const { button, faceBoxes } of slots) {
    button.disabled = busy;
    for (const faceBox of faceBoxes.children) faceBox.disabled = busy;
  }
  compare.disabled = busy || !slots.every(({ image }) => image);
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, dataUrl: reader.result });
    reader.onerror = () => reject(reader.error);
    reader.onabort = () => reject(new Error('Image reading was canceled.'));
    reader.readAsDataURL(file);
  });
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

      resolve(readImageFile(file));
    }, { signal: listeners.signal });

    imagePicker.click();
  });
}

for (const type of ['dragover', 'drop']) {
  document.addEventListener(type, (event) => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  });
}

function setSlotImage(slot, image) {
  slot.image = image;
  slot.faces = null;
  slot.selectedFace = 0;
  slot.faceBoxes.replaceChildren();
  slot.faceCount.textContent = '';
  if (image) slot.preview.src = image.dataUrl;
  else slot.preview.removeAttribute('src');
  slot.preview.hidden = !image;
  slot.placeholder.hidden = Boolean(image);
  slot.filename.textContent = image?.name ?? '';
}

function updateFaceSelection(slot) {
  [...slot.faceBoxes.children].forEach((box, index) => {
    box.setAttribute('aria-pressed', String(index === slot.selectedFace));
  });
}

function showFaces(slot, faces) {
  slot.faces = faces.sort((first, second) => second.boxScore - first.boxScore);
  slot.selectedFace = 0;
  slot.faceCount.textContent = faces.length > 1 ? `${faces.length} faces - click to choose` : faces.length === 1 ? '1 face' : '0 faces';
  slot.faceBoxes.replaceChildren();

  faces.forEach(({ boxRaw: [x, y, width, height] }, index) => {
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const right = Math.min(1, x + width);
    const bottom = Math.min(1, y + height);
    const box = document.createElement('button');
    box.type = 'button';
    box.className = 'face-box';
    box.disabled = busy;
    box.setAttribute('aria-label', `Select detected face ${index + 1}`);
    box.style.left = `${left * 100}%`;
    box.style.top = `${top * 100}%`;
    box.style.width = `${Math.max(0, right - left) * 100}%`;
    box.style.height = `${Math.max(0, bottom - top) * 100}%`;
    box.addEventListener('click', () => {
      slot.selectedFace = index;
      updateFaceSelection(slot);
      if (slots.every(({ faces }) => faces?.length)) showComparison();
    });
    slot.faceBoxes.append(box);
  });
  updateFaceSelection(slot);
}

slots.forEach((slot) => {
  const { card, button, previewBox, preview, faceBoxes } = slot;

  async function selectImage(pickImage) {
    if (button.disabled) return;

    const version = resetVersion;
    setBusy(true);
    previewBox.setAttribute('aria-busy', 'true');
    try {
      const image = await pickImage();
      if (!image || version !== resetVersion) return;

      selectionStatus.textContent = '';
      setSlotImage(slot, image);
      result.replaceChildren();
      await preview.decode().catch(() => {});
      if (version === resetVersion && preview.naturalHeight) {
        faceBoxes.style.setProperty('--image-ratio', preview.naturalWidth / preview.naturalHeight);
      }
    } catch {
      if (version === resetVersion) selectionStatus.textContent = 'Could not open the selected image.';
    } finally {
      previewBox.removeAttribute('aria-busy');
      setBusy(false);
    }
  }

  button.addEventListener('click', () => {
    selectImage(() => window.api === undefined ? pickBrowserImage() : window.api.pickImage());
  });

  card.addEventListener('dragover', (event) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = button.disabled ? 'none' : 'copy';
    card.classList.toggle('is-drop-target', !button.disabled);
  });
  card.addEventListener('dragleave', (event) => {
    if (!card.contains(event.relatedTarget)) card.classList.remove('is-drop-target');
  });
  card.addEventListener('drop', (event) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    card.classList.remove('is-drop-target');
    const file = event.dataTransfer.files[0];
    if (file?.type.startsWith('image/')) selectImage(() => readImageFile(file));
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

function showComparison() {
  const missing = slots.flatMap(({ faces }, index) => faces?.length ? [] : [`Face ${index + 1}`]);
  if (missing.length) {
    result.textContent = `No face detected in ${missing.join(' and ')}`;
    return;
  }

  const [first, second] = slots.map(({ faces, selectedFace }) => faces[selectedFace].embedding);
  if (!first?.length || !second?.length) {
    result.textContent = 'Could not compare these images: could not extract a fingerprint from both faces';
    return;
  }

  const similarity = human.match.similarity(first, second);
  if (!Number.isFinite(similarity)) {
    result.textContent = 'Could not compare these images: could not calculate a similarity score';
    return;
  }

  const decision = document.createElement('div');
  if (similarity >= MATCH_THRESHOLD) {
    decision.className = 'badge match';
    decision.textContent = 'Match';
  } else if (similarity <= NO_MATCH_THRESHOLD) {
    decision.className = 'badge no-match';
    decision.textContent = 'No Match';
  } else {
    decision.className = 'badge uncertain';
    decision.textContent = 'Uncertain - too close to call';
  }
  const score = document.createElement('div');
  score.textContent = `Similarity ${similarity.toFixed(2)} - FaceRes`;
  const bar = document.createElement('progress');
  bar.className = 'similarity-bar';
  bar.max = 1;
  bar.value = similarity;
  bar.setAttribute('aria-label', 'Similarity');
  result.replaceChildren(decision, score, bar);
}

function resetComparisonButton() {
  compare.textContent = 'Compare';
  compare.removeAttribute('aria-busy');
}

compare.addEventListener('click', async () => {
  if (compare.disabled) return;

  const version = resetVersion;
  setBusy(true);
  compare.textContent = 'Comparing...';
  compare.setAttribute('aria-busy', 'true');
  selectionStatus.textContent = '';
  result.replaceChildren();

  try {
    if (!modelsLoaded) {
      status.textContent = 'Loading face models...';
      await human.load();
      modelsLoaded = true;
    }
    if (version !== resetVersion) return;

    status.textContent = 'Detecting faces...';
    for (const slot of slots) {
      if (slot.faces !== null) continue;
      const image = await loadDetectionImage(slot.image.dataUrl);
      if (version !== resetVersion) return;
      const { face } = await human.detect(image);
      if (version !== resetVersion) return;
      showFaces(slot, face);
    }
    showComparison();
  } catch (error) {
    if (version === resetVersion) {
      result.textContent = `Could not compare these images: ${error.message || String(error)}`;
    }
  } finally {
    status.textContent = '';
    resetComparisonButton();
    setBusy(false);
  }
});

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    resetVersion++;
    for (const slot of slots) {
      setSlotImage(slot, null);
      slot.previewBox.removeAttribute('aria-busy');
      slot.card.classList.remove('is-drop-target');
    }
    status.textContent = '';
    selectionStatus.textContent = '';
    result.replaceChildren();
    resetComparisonButton();
    setBusy(busy);
  } else if (event.key === 'Enter' && !event.repeat && !compare.disabled
    && !document.activeElement?.matches('.face-box, summary')) {
    event.preventDefault();
    compare.click();
  }
});
