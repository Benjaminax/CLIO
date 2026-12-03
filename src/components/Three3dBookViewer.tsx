import React, { useEffect, useRef, useState, useCallback } from "react";
import * as THREE from "three";
import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  BookOpen,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Compass,
  ZoomIn,
  ZoomOut,
  Sparkles,
  X,
} from "lucide-react";

interface Three3dBookViewerProps {
  title: string;
  author: string;
  description: string;
  pagesCount: number;
  chapters?: any[];
  content?: string;
  coverTone?: "soft" | "dark" | "slides" | "grid";
  onOpenReader?: () => void;
}

function getPageTextForIndex(pageIndex: number, chapters?: any[], fullContent?: string, description?: string): string {
  if (chapters && Array.isArray(chapters) && chapters[pageIndex]) {
    const ch = chapters[pageIndex];
    const heading = ch.title ? `${ch.title}\n\n` : "";
    const body = Array.isArray(ch.paragraphs) ? ch.paragraphs.join("\n\n") : (ch.lead || "");
    if ((heading + body).trim().length > 10) {
      return heading + body;
    }
  }

  if (fullContent && fullContent.trim().length > 20) {
    const chunkSize = 480;
    const start = pageIndex * chunkSize;
    const chunk = fullContent.slice(start, start + chunkSize).trim();
    if (chunk.length > 10) return chunk;
  }

  return description || "Document chapter in your CLIO library.";
}

const PAGE_WIDTH = 1.35;
const PAGE_HEIGHT = 1.82;
const PAGE_DEPTH = 0.0035;
const PAGE_SEGMENTS = 24;
const SEGMENT_WIDTH = PAGE_WIDTH / PAGE_SEGMENTS;

function calculateFittedCameraZ(aspect: number): number {
  const fovRad = (34 * Math.PI) / 180;
  const vertFitZ = ((1.86 / 2) / Math.tan(fovRad / 2)) * 1.25;
  const horizFitZ = (((1.35 / 2) / Math.tan(fovRad / 2)) / Math.max(0.1, aspect)) * 1.25;
  return Math.max(vertFitZ, horizFitZ, 3.8);
}

function playPaperTurnSound() {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const bufferSize = Math.floor(ctx.sampleRate * 0.18);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.04));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(900, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.15);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.17);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
    noise.stop(ctx.currentTime + 0.18);
  } catch {}
}

function createPageGeometry(): THREE.BoxGeometry {
  const pageGeometry = new THREE.BoxGeometry(
    PAGE_WIDTH,
    PAGE_HEIGHT,
    PAGE_DEPTH,
    PAGE_SEGMENTS,
    2
  );
  pageGeometry.translate(PAGE_WIDTH / 2, 0, 0);

  const pos = pageGeometry.attributes.position;
  const vertex = new THREE.Vector3();
  const skinIndexes: number[] = [];
  const skinWeights: number[] = [];

  for (let i = 0; i < pos.count; i++) {
    vertex.fromBufferAttribute(pos, i);
    const x = vertex.x;
    const skinIndex = Math.max(0, Math.floor(x / SEGMENT_WIDTH));
    const skinWeight = (x % SEGMENT_WIDTH) / SEGMENT_WIDTH;

    skinIndexes.push(skinIndex, skinIndex + 1, 0, 0);
    skinWeights.push(1 - skinWeight, skinWeight, 0, 0);
  }

  pageGeometry.setAttribute(
    "skinIndex",
    new THREE.Uint16BufferAttribute(skinIndexes, 4)
  );
  pageGeometry.setAttribute(
    "skinWeight",
    new THREE.Float32BufferAttribute(skinWeights, 4)
  );

  return pageGeometry;
}

function generateCoverCanvasTexture(
  title: string,
  author: string,
  isBack = false,
  description = "",
  coverTone: "soft" | "dark" | "slides" | "grid" = "dark"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1380;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    let bgGradient: [string, string, string];
    let borderFoil: string;
    let titleColor: string;
    let authorColor: string;
    let accentColor: string;

    if (coverTone === "soft") {
      bgGradient = ["#f7f4ee", "#ede6d8", "#e3dac7"];
      borderFoil = "rgba(100, 85, 65, 0.35)";
      titleColor = "#26221c";
      authorColor = "#595043";
      accentColor = "#40372d";
    } else if (coverTone === "slides") {
      bgGradient = ["#1e2025", "#141518", "#0b0c0e"];
      borderFoil = "rgba(255, 255, 255, 0.3)";
      titleColor = "#ffffff";
      authorColor = "#a1a5b0";
      accentColor = "#ffffff";
    } else if (coverTone === "grid") {
      bgGradient = ["#181a1f", "#121316", "#0c0d0f"];
      borderFoil = "rgba(255, 255, 255, 0.22)";
      titleColor = "#f3f4f6";
      authorColor = "#9ca3af";
      accentColor = "#e5e7eb";
    } else {
      bgGradient = ["#1c1c20", "#121215", "#09090b"];
      borderFoil = "rgba(255, 255, 255, 0.28)";
      titleColor = "#ffffff";
      authorColor = "#d1d5db";
      accentColor = "#ffffff";
    }

    const grad = ctx.createLinearGradient(0, 0, 1024, 1380);
    grad.addColorStop(0, bgGradient[0]);
    grad.addColorStop(0.5, bgGradient[1]);
    grad.addColorStop(1, bgGradient[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 1380);

    ctx.fillStyle = "rgba(255, 255, 255, 0.02)";
    for (let i = 0; i < 1024; i += 6) {
      ctx.fillRect(i, 0, 2, 1380);
    }
    for (let j = 0; j < 1380; j += 6) {
      ctx.fillRect(0, j, 1024, 2);
    }

    ctx.strokeStyle = borderFoil;
    ctx.lineWidth = 14;
    ctx.strokeRect(40, 40, 944, 1300);

    ctx.lineWidth = 3;
    ctx.strokeRect(62, 62, 900, 1256);

    const cornerOffsets = [
      [62, 62],
      [962, 62],
      [62, 1318],
      [962, 1318],
    ];
    cornerOffsets.forEach(([cx, cy]) => {
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.stroke();
    });

    if (!isBack) {
      ctx.fillStyle = coverTone === "soft" ? "rgba(0, 0, 0, 0.06)" : "rgba(255, 255, 255, 0.1)";
      ctx.beginPath();
      ctx.roundRect(332, 140, 360, 56, 28);
      ctx.fill();

      ctx.fillStyle = accentColor;
      ctx.font = "bold 20px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.letterSpacing = "4px";
      ctx.fillText("CLIO ARCHIVAL 3D", 512, 176);

      ctx.fillStyle = titleColor;
      ctx.font = "bold 56px Georgia, 'Times New Roman', serif";
      ctx.textAlign = "center";

      const words = title.split(" ");
      let line = "";
      let y = 460;
      for (let i = 0; i < words.length; i++) {
        const testLine = line + words[i] + " ";
        if (ctx.measureText(testLine).width > 760 && i > 0) {
          ctx.fillText(line.trim(), 512, y);
          line = words[i] + " ";
          y += 72;
        } else {
          line = testLine;
        }
      }
      ctx.fillText(line.trim(), 512, y);

      y += 50;
      ctx.strokeStyle = borderFoil;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(360, y);
      ctx.lineTo(664, y);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(512, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = accentColor;
      ctx.fill();

      y += 80;
      ctx.fillStyle = authorColor;
      ctx.font = "italic 36px Georgia, serif";
      ctx.fillText(`By ${author}`, 512, y);

      y += 240;
      ctx.strokeStyle = borderFoil;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(512, y, 64, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(512, y, 54, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = accentColor;
      ctx.font = "bold 38px sans-serif";
      ctx.fillText("3D", 512, y + 14);

      ctx.font = "bold 18px sans-serif";
      ctx.fillStyle = authorColor;
      ctx.fillText("CLIO DIGITAL REPOSITORY · ACADEMIC EDITION", 512, 1260);
    } else {
      ctx.fillStyle = accentColor;
      ctx.font = "bold 24px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SYNOPSIS & RESEARCH CONTEXT", 512, 180);

      ctx.strokeStyle = borderFoil;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(340, 220);
      ctx.lineTo(684, 220);
      ctx.stroke();

      ctx.fillStyle = authorColor;
      ctx.font = "26px Georgia, serif";
      ctx.textAlign = "left";

      const text =
        description ||
        "An archival 3D digital library monograph. Preserved with high-fidelity skeletal page turning, geometric typography parsing, and unified reading position synchronization across your personal CLIO workspace.";

      const words = text.split(" ");
      let line = "";
      let y = 300;
      for (let i = 0; i < words.length; i++) {
        const testLine = line + words[i] + " ";
        if (ctx.measureText(testLine).width > 800 && i > 0) {
          ctx.fillText(line.trim(), 112, y);
          line = words[i] + " ";
          y += 46;
        } else {
          line = testLine;
        }
      }
      ctx.fillText(line.trim(), 112, y);

      ctx.fillStyle = coverTone === "soft" ? "rgba(0, 0, 0, 0.08)" : "rgba(255, 255, 255, 0.1)";
      ctx.fillRect(362, 1080, 300, 100);

      ctx.fillStyle = titleColor;
      for (let b = 380; b < 644; b += Math.floor(Math.random() * 8) + 6) {
        ctx.fillRect(b, 1095, 3, 70);
      }

      ctx.fillStyle = authorColor;
      ctx.font = "bold 16px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ISBN 978-0-19-853453-1 · CLIO PRESS", 512, 1220);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function generateSpineCanvasTexture(
  title: string,
  author: string,
  coverTone: "soft" | "dark" | "slides" | "grid" = "dark"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 1380;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    let bg: string;
    let textCol: string;
    let accentCol: string;

    if (coverTone === "soft") {
      bg = "#eae3d4";
      textCol = "#26221c";
      accentCol = "#595043";
    } else if (coverTone === "slides") {
      bg = "#16171b";
      textCol = "#ffffff";
      accentCol = "#9ca3af";
    } else {
      bg = "#141416";
      textCol = "#ffffff";
      accentCol = "#d1d5db";
    }

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 1380);

    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    [200, 215, 600, 615, 1000, 1015].forEach((y) => {
      ctx.fillRect(0, y, 256, 4);
    });

    ctx.fillStyle = accentCol;
    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CLIO", 128, 120);

    ctx.save();
    ctx.translate(128, 690);
    ctx.rotate(Math.PI / 2);

    ctx.fillStyle = textCol;
    ctx.font = "bold 34px Georgia, serif";
    ctx.textAlign = "center";

    const displayTitle = title.length > 32 ? title.slice(0, 30) + "…" : title;
    ctx.fillText(`${displayTitle}  —  ${author}`, 0, 8);
    ctx.restore();

    ctx.fillStyle = accentCol;
    ctx.font = "bold 22px sans-serif";
    ctx.fillText("3D", 128, 1280);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function generatePageCanvasTexture(pageIndex: number, textContent: string, bookTitle: string = "CLIO Library"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 2760;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#faf8f2";
    ctx.fillRect(0, 0, 2048, 2760);

    const edgeShadow = ctx.createLinearGradient(0, 0, 120, 0);
    edgeShadow.addColorStop(0, "rgba(0, 0, 0, 0.09)");
    edgeShadow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = edgeShadow;
    ctx.fillRect(0, 0, 120, 2760);

    ctx.strokeStyle = "rgba(0, 0, 0, 0.08)";
    ctx.lineWidth = 3;
    ctx.strokeRect(112, 112, 1824, 2536);

    ctx.fillStyle = "#475569";
    ctx.font = "bold 38px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = pageIndex % 2 === 0 ? "right" : "left";
    ctx.fillText(
      pageIndex % 2 === 0 ? (bookTitle.slice(0, 32).toUpperCase() || "CLIO LIBRARY") : `CHAPTER ${Math.floor(pageIndex / 2) + 1}`,
      pageIndex % 2 === 0 ? 1860 : 152,
      190
    );

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 130px Georgia, serif";
    ctx.textAlign = "left";

    const cleanText = textContent && textContent.trim().length > 15
      ? textContent
      : "Multimodal document intelligence unites computer vision and natural language synthesis into an interactive 3D spatial reading model. This architecture enables deep comprehension of math formulas, diagrams, tables, and typography hierarchy.\n\nEvery document in your CLIO library can be rotated in 360 degrees, annotated with precision bookmarks, organized into collections, and continued on any device right where you stopped.";

    const firstChar = cleanText.trim().charAt(0) || "C";
    const restText = cleanText.trim().slice(1);

    ctx.fillText(firstChar, 152, 460);

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 44px Georgia, serif";

    const words = restText.split(/\s+/);
    let line = "";
    let y = 370;
    let isFirstLine = true;

    for (let i = 0; i < words.length; i++) {
      const testLine = line + words[i] + " ";
      const maxWidth = isFirstLine ? 1460 : 1720;
      const xPos = isFirstLine ? 300 : 152;

      if (ctx.measureText(testLine).width > maxWidth && i > 0) {
        ctx.fillText(line.trim(), xPos, y);
        line = words[i] + " ";
        y += 72;
        isFirstLine = false;
        if (y > 2380) break;
      } else {
        line = testLine;
      }
    }
    if (line && y <= 2380) {
      ctx.fillText(line.trim(), isFirstLine ? 300 : 152, y);
    }

    ctx.fillStyle = "#475569";
    ctx.font = "bold 36px -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`— Page ${pageIndex + 1} —`, 1024, 2540);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function generatePaperEdgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#fbf8f1";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "rgba(0, 0, 0, 0.05)";
    for (let y = 0; y < 256; y += 4) {
      ctx.fillRect(0, y, 256, 1.5);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
  return texture;
}

export function Three3dBookViewer({
  title,
  author,
  description,
  pagesCount,
  chapters,
  content,
  coverTone = "dark",
  onOpenReader,
}: Three3dBookViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const bookGroupRef = useRef<THREE.Group | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

  const [singlePageIndex, setSinglePageIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(4.2);

  const singlePageIndexRef = useRef(singlePageIndex);
  singlePageIndexRef.current = singlePageIndex;

  const zoomLevelRef = useRef(zoomLevel);
  zoomLevelRef.current = zoomLevel;

  const isFullscreenRef = useRef(isFullscreen);
  isFullscreenRef.current = isFullscreen;

  const effectivePages = Math.max(4, pagesCount || 20);
  const totalSpreads = Math.max(3, Math.ceil(effectivePages / 2));
  const totalSinglePages = totalSpreads * 2 - 1;

  const handleNextPage = useCallback(() => {
    if (singlePageIndex < totalSinglePages) {
      setSinglePageIndex((p) => p + 1);
      if (!isMuted) playPaperTurnSound();
    }
  }, [singlePageIndex, totalSinglePages, isMuted]);

  const handlePrevPage = useCallback(() => {
    if (singlePageIndex > 0) {
      setSinglePageIndex((p) => p - 1);
      if (!isMuted) playPaperTurnSound();
    }
  }, [singlePageIndex, isMuted]);

  const handleNextPageRef = useRef(handleNextPage);
  handleNextPageRef.current = handleNextPage;

  const handlePrevPageRef = useRef(handlePrevPage);
  handlePrevPageRef.current = handlePrevPage;

  // Sync background with app theme
  useEffect(() => {
    const root = document.documentElement;
    const updateSceneTheme = () => {
      if (!sceneRef.current) return;
      sceneRef.current.background = new THREE.Color(
        root.classList.contains("dark") ? "#09090b" : "#fafaf9"
      );
    };

    const observer = new MutationObserver(updateSceneTheme);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    updateSceneTheme();

    return () => observer.disconnect();
  }, []);

  // Sync camera position on zoom or fullscreen change without rebuilding the 3D scene
  useEffect(() => {
    if (rendererRef.current && mountRef.current && cameraRef.current) {
      const container = mountRef.current;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || (isFullscreen ? window.innerHeight : 460);
      const aspect = w / h;
      cameraRef.current.aspect = aspect;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);

      const fittedZ = calculateFittedCameraZ(aspect);
      cameraRef.current.position.z = isFullscreen ? fittedZ : zoomLevel;
      cameraRef.current.position.y = 0;
    }
  }, [zoomLevel, isFullscreen]);

  // Build and manage 3D Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let isDisposed = false;

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 460;
    const isDark = document.documentElement.classList.contains("dark");

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDark ? "#09090b" : "#fafaf9");
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 0, zoomLevelRef.current);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;

    container.appendChild(renderer.domElement);

    // ─── Lighting Setup ────────────────────────────────────────────────────────
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.35);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(4, 7, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.bias = -0.0001;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 1.1);
    fillLight.position.set(-4, 3, 3);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.8);
    rimLight.position.set(0, -3, -5);
    scene.add(rimLight);

    // ─── Contact Floor Shadow ─────────────────────────────────────────────────
    const floorGeo = new THREE.PlaneGeometry(24, 24);
    const floorMat = new THREE.ShadowMaterial({ opacity: isDark ? 0.45 : 0.15 });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -PAGE_HEIGHT / 2 - 0.05;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // ─── Textures ─────────────────────────────────────────────────────────────
    const frontCoverTex = generateCoverCanvasTexture(title, author, false, description, coverTone);
    const backCoverTex = generateCoverCanvasTexture(title, author, true, description, coverTone);
    const spineTex = generateSpineCanvasTexture(title, author, coverTone);
    const paperEdgeTex = generatePaperEdgeTexture();

    // ─── Book Group ───────────────────────────────────────────────────────────
    const bookGroup = new THREE.Group();
    bookGroup.position.set(-PAGE_WIDTH / 2, 0, 0);
    bookGroup.rotation.set(0, 0, 0);
    scene.add(bookGroup);
    bookGroupRef.current = bookGroup;

    // ─── Hardcover Spine Model ────────────────────────────────────────────────
    const spineThickness = 0.14;
    const spineRadius = spineThickness / 2;
    const spineGeo = new THREE.CylinderGeometry(
      spineRadius,
      spineRadius,
      PAGE_HEIGHT + 0.04,
      32,
      1,
      true,
      -Math.PI / 2,
      Math.PI
    );
    const spineMat = new THREE.MeshStandardMaterial({
      map: spineTex,
      roughness: 0.25,
      metalness: 0.05,
    });
    const spineMesh = new THREE.Mesh(spineGeo, spineMat);
    spineMesh.position.set(-0.01, 0, -spineRadius);
    spineMesh.rotation.y = -Math.PI / 2;
    spineMesh.castShadow = true;
    bookGroup.add(spineMesh);

    // ─── Solid Paper Text Block ───────────────────────────────────────────────
    const blockDepth = spineThickness - 0.02;
    const blockGeo = new THREE.BoxGeometry(PAGE_WIDTH - 0.02, PAGE_HEIGHT - 0.02, blockDepth);
    blockGeo.translate(PAGE_WIDTH / 2, 0, 0);

    const edgeMat = new THREE.MeshStandardMaterial({
      map: paperEdgeTex,
      roughness: 0.8,
    });
    const blockInnerMat = new THREE.MeshStandardMaterial({ color: "#f7f5ed", roughness: 0.6 });

    const blockMesh = new THREE.Mesh(blockGeo, [
      edgeMat,
      blockInnerMat,
      edgeMat,
      edgeMat,
      blockInnerMat,
      blockInnerMat,
    ]);
    blockMesh.position.z = -spineRadius;
    blockMesh.castShadow = true;
    blockMesh.receiveShadow = true;
    bookGroup.add(blockMesh);

    // ─── Skinned Turning Pages ────────────────────────────────────────────────
    const pageBonesList: THREE.Bone[][] = [];

    for (let p = 0; p < totalSpreads; p++) {
      const pageGeometry = createPageGeometry();

      const bones: THREE.Bone[] = [];
      for (let i = 0; i <= PAGE_SEGMENTS; i++) {
        const bone = new THREE.Bone();
        bones.push(bone);
        if (i === 0) bone.position.x = 0;
        else bone.position.x = SEGMENT_WIDTH;

        if (i > 0) bones[i - 1].add(bone);
      }

      const skeleton = new THREE.Skeleton(bones);

      const pageTextLeft = getPageTextForIndex(p * 2, chapters, content, description);
      const pageTextRight = getPageTextForIndex(p * 2 + 1, chapters, content, description);

      const frontTex = p === 0 ? frontCoverTex : generatePageCanvasTexture(p * 2, pageTextLeft, title);
      const backTex = p === totalSpreads - 1 ? backCoverTex : generatePageCanvasTexture(p * 2 + 1, pageTextRight, title);

      const isCoverPage = p === 0 || p === totalSpreads - 1;

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      if (frontTex) {
        frontTex.minFilter = THREE.LinearMipmapLinearFilter;
        frontTex.magFilter = THREE.LinearFilter;
        frontTex.anisotropy = maxAniso;
        frontTex.needsUpdate = true;
      }
      if (backTex) {
        backTex.minFilter = THREE.LinearMipmapLinearFilter;
        backTex.magFilter = THREE.LinearFilter;
        backTex.anisotropy = maxAniso;
        backTex.needsUpdate = true;
      }

      const pageMatFront = new THREE.MeshStandardMaterial({
        map: frontTex,
        roughness: isCoverPage ? 0.22 : 0.6,
        metalness: isCoverPage ? 0.08 : 0.0,
        emissive: isCoverPage ? new THREE.Color(0x000000) : new THREE.Color(0x1a1a1a),
        emissiveIntensity: 0.1,
      });

      const pageMatBack = new THREE.MeshStandardMaterial({
        map: backTex,
        roughness: isCoverPage ? 0.22 : 0.6,
        metalness: isCoverPage ? 0.08 : 0.0,
        emissive: isCoverPage ? new THREE.Color(0x000000) : new THREE.Color(0x1a1a1a),
        emissiveIntensity: 0.1,
      });

      const edgeWhiteMat = new THREE.MeshStandardMaterial({ color: "#e2e8f0", roughness: 0.7 });

      const materials = [
        edgeWhiteMat,
        edgeWhiteMat,
        edgeWhiteMat,
        edgeWhiteMat,
        pageMatFront,
        pageMatBack,
      ];

      const mesh = new THREE.SkinnedMesh(pageGeometry, materials);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      // Add root bone and mesh to hierarchy before binding skeleton
      mesh.add(bones[0]);
      bookGroup.add(mesh);

      mesh.position.z = -p * (PAGE_DEPTH + 0.002);
      mesh.updateMatrixWorld(true);
      mesh.bind(skeleton);

      pageBonesList.push(bones);
    }

    // Safely update world matrix across hierarchy
    scene.updateMatrixWorld(true);

    // ─── Interactive Mouse & Touch Gestures (Rotate, Tap Flip, 2-Finger Pinch Zoom) ───
    let isDragging = false;
    let dragDistance = 0;
    let prevX = 0;
    let prevY = 0;
    let velX = 0;
    let velY = 0;

    let initialPinchDistance = 0;
    let initialZoom = 4.2;

    const onMouseDown = (e: MouseEvent) => {
      isDragging = true;
      dragDistance = 0;
      prevX = e.clientX;
      prevY = e.clientY;
      velX = 0;
      velY = 0;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const deltaX = e.clientX - prevX;
      const deltaY = e.clientY - prevY;
      dragDistance += Math.abs(deltaX) + Math.abs(deltaY);

      velX = deltaX * 0.008;
      velY = deltaY * 0.008;

      bookGroup.rotation.y += velX;
      bookGroup.rotation.x = Math.max(-0.8, Math.min(0.8, bookGroup.rotation.x + velY));

      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onMouseUp = (e: MouseEvent) => {
      isDragging = false;
      if (dragDistance < 8 && container) {
        const rect = container.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const width = rect.width;

        if (clickX < width * 0.38) {
          handlePrevPageRef.current();
        } else if (clickX > width * 0.62) {
          handleNextPageRef.current();
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        isDragging = true;
        dragDistance = 0;
        const touch = e.touches[0];
        prevX = touch.clientX;
        prevY = touch.clientY;
        velX = 0;
        velY = 0;
      } else if (e.touches.length === 2) {
        isDragging = false;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        initialPinchDistance = Math.hypot(dx, dy);
        if (cameraRef.current) {
          initialZoom = cameraRef.current.position.z;
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && isDragging) {
        const touch = e.touches[0];
        const deltaX = touch.clientX - prevX;
        const deltaY = touch.clientY - prevY;
        dragDistance += Math.abs(deltaX) + Math.abs(deltaY);

        velX = deltaX * 0.008;
        velY = deltaY * 0.008;

        bookGroup.rotation.y += velX;
        bookGroup.rotation.x = Math.max(-0.8, Math.min(0.8, bookGroup.rotation.x + velY));

        prevX = touch.clientX;
        prevY = touch.clientY;
      } else if (e.touches.length === 2 && initialPinchDistance > 0 && cameraRef.current) {
        if (e.cancelable) e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const currentPinchDistance = Math.hypot(dx, dy);
        const scale = initialPinchDistance / Math.max(1, currentPinchDistance);
        const nextZoom = Math.max(1.8, Math.min(7.5, initialZoom * scale));

        cameraRef.current.position.z = nextZoom;
        setZoomLevel(nextZoom);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        if (isDragging && dragDistance < 8 && container) {
          const rect = container.getBoundingClientRect();
          const clickX = prevX - rect.left;
          const width = rect.width;

          if (clickX < width * 0.38) {
            handlePrevPageRef.current();
          } else if (clickX > width * 0.62) {
            handleNextPageRef.current();
          }
        }
        isDragging = false;
        initialPinchDistance = 0;
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const nextZoom = Math.max(1.8, Math.min(7.5, camera.position.z + e.deltaY * 0.0025));
      camera.position.z = nextZoom;
      setZoomLevel(nextZoom);
    };

    container.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    container.addEventListener("wheel", onWheel, { passive: false });
    container.addEventListener("touchstart", onTouchStart, { passive: false });
    container.addEventListener("touchmove", onTouchMove, { passive: false });
    container.addEventListener("touchend", onTouchEnd);

    // ─── Animation Loop ───────────────────────────────────────────────────────
    let animationFrameId: number;
    const animate = () => {
      if (isDisposed) return;
      animationFrameId = requestAnimationFrame(animate);

      if (!isDragging) {
        velX *= 0.94;
        velY *= 0.94;
        bookGroup.rotation.y += velX;
        bookGroup.rotation.x = Math.max(-0.8, Math.min(0.8, bookGroup.rotation.x + velY));
      }

      // Spreads opened based on singlePageIndex
      const s = singlePageIndexRef.current;
      const spreadsOpened = s === 0 ? 0 : Math.ceil(s / 2);

      // Smooth camera position from Left page to Right page (s=0 Cover, s odd = Left page, s even = Right page)
      const targetCamX = (s === 0) ? (PAGE_WIDTH / 2) : (s % 2 === 1) ? (-PAGE_WIDTH / 2) : (PAGE_WIDTH / 2);
      if (cameraRef.current) {
        cameraRef.current.position.x = THREE.MathUtils.lerp(cameraRef.current.position.x, targetCamX, 0.1);
      }

      // Keep book group spine centered at 0
      bookGroup.position.x = THREE.MathUtils.lerp(bookGroup.position.x, 0, 0.1);

      for (let p = 0; p < totalSpreads; p++) {
        const opened = spreadsOpened > p;
        const bones = pageBonesList[p];
        const targetRot = opened ? -Math.PI : 0;

        if (bones && Array.isArray(bones)) {
          for (let i = 0; i < bones.length; i++) {
            const bone = bones[i];
            if (!bone) continue;

            const target = i === 0 ? targetRot : 0;
            bone.rotation.y = THREE.MathUtils.lerp(bone.rotation.y, target, 0.12);
          }
        }
      }

      if (sceneRef.current && cameraRef.current && rendererRef.current) {
        try {
          rendererRef.current.render(sceneRef.current, cameraRef.current);
        } catch {
          // Ignore transient render frame errors during unmount
        }
      }
    };

    animate();

    const handleResize = () => {
      if (!container || !cameraRef.current || !rendererRef.current) return;
      const w = container.clientWidth || 600;
      const h = container.clientHeight || 460;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };

    window.addEventListener("resize", handleResize);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(animationFrameId);
      container.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      container.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", handleResize);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material)) {
              obj.material.forEach((mat) => {
                if (mat.map) mat.map.dispose();
                mat.dispose();
              });
            } else {
              if (obj.material.map) obj.material.map.dispose();
              obj.material.dispose();
            }
          }
        }
      });

      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      bookGroupRef.current = null;
    };
  }, [title, author, description, coverTone]);

  const setViewAngle = (preset: "front" | "spine" | "back" | "open" | "top" | "iso") => {
    if (!bookGroupRef.current) return;
    const group = bookGroupRef.current;
    if (preset === "front") {
      group.rotation.set(0, 0, 0);
      setSinglePageIndex(0);
    } else if (preset === "spine") {
      group.rotation.set(0, -Math.PI / 2, 0);
    } else if (preset === "back") {
      group.rotation.set(0, -Math.PI, 0);
      setSinglePageIndex(totalSinglePages);
    } else if (preset === "open") {
      group.rotation.set(0, 0, 0);
      if (singlePageIndex === 0) {
        setSinglePageIndex(1);
        if (!isMuted) playPaperTurnSound();
      }
    } else if (preset === "top") {
      group.rotation.set(-Math.PI / 2, 0, 0);
    } else {
      group.rotation.set(0, 0, 0);
    }
  };

  const handleZoom = (delta: number) => {
    if (!cameraRef.current) return;
    const next = Math.max(2.5, Math.min(6.5, cameraRef.current.position.z + delta));
    cameraRef.current.position.z = next;
    setZoomLevel(next);
  };

  return (
    <div
      className={`flex flex-col items-center w-full transition-all ${
        isFullscreen
          ? "fixed inset-0 z-50 p-0 m-0 bg-white dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 overflow-hidden"
          : "relative space-y-4"
      }`}
    >
      {/* 3D Orbit Presets Bar - Hidden in Fullscreen */}
      {!isFullscreen && (
        <div className="flex flex-wrap items-center justify-between gap-3 w-full p-3 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-800 dark:text-neutral-200 shadow-sm">
          <div className="flex items-center gap-2 flex-wrap">
            <Compass className="w-4 h-4 text-neutral-700 dark:text-neutral-300" />
            <span className="font-bold">Angle Presets:</span>
            {(["iso", "front", "spine", "open", "back", "top"] as const).map((angle) => (
              <button
                key={angle}
                onClick={() => setViewAngle(angle)}
                className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-medium capitalize transition-all"
              >
                {angle === "iso" ? "3D Showcase" : angle}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleZoom(-0.5)}
              className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 transition-colors"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleZoom(0.5)}
              className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 transition-colors"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsFullscreen(true)}
              className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-black dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold flex items-center gap-1.5 shadow-sm transition-all"
            >
              <Maximize2 className="w-4 h-4" />
              Fullscreen
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen Overlay Controls */}
      {isFullscreen && (
        <>
          <div
            className="absolute z-50 flex items-center gap-2"
            style={{
              top: "calc(var(--safe-area-inset-top, env(safe-area-inset-top, 36px)) + 20px)",
              right: "16px",
            }}
          >
            <button
              onClick={() => handleZoom(-0.4)}
              className="p-2.5 rounded-full bg-black/70 hover:bg-black dark:bg-white/20 dark:hover:bg-white/30 text-white backdrop-blur-md transition-all shadow-lg flex items-center justify-center cursor-pointer"
              title="Zoom In"
              aria-label="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleZoom(0.4)}
              className="p-2.5 rounded-full bg-black/70 hover:bg-black dark:bg-white/20 dark:hover:bg-white/30 text-white backdrop-blur-md transition-all shadow-lg flex items-center justify-center cursor-pointer"
              title="Zoom Out"
              aria-label="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsFullscreen(false)}
              className="p-2.5 rounded-full bg-black/70 hover:bg-black dark:bg-white/20 dark:hover:bg-white/30 text-white backdrop-blur-md transition-all shadow-lg flex items-center justify-center cursor-pointer"
              title="Exit Fullscreen"
              aria-label="Exit Fullscreen"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div
            className="absolute left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full bg-black/60 dark:bg-white/20 text-white backdrop-blur-md text-xs font-mono font-semibold pointer-events-none shadow-md"
            style={{
              bottom: "calc(var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 16px)) + 16px)",
            }}
          >
            {singlePageIndex === 0
              ? "Hardcover Cover"
              : singlePageIndex === totalSinglePages
              ? "Hardcover Back"
              : `Page ${singlePageIndex} of ${totalSinglePages - 1}`}
          </div>

          <div className="absolute inset-y-0 left-0 w-24 pointer-events-none z-10 flex items-center justify-start pl-4 opacity-25 hover:opacity-75 transition-opacity">
            <div className="p-2 rounded-full bg-black/40 text-white backdrop-blur-xs">
              <ChevronLeft className="w-6 h-6" />
            </div>
          </div>

          <div className="absolute inset-y-0 right-0 w-24 pointer-events-none z-10 flex items-center justify-start pr-4 opacity-25 hover:opacity-75 transition-opacity justify-end">
            <div className="p-2 rounded-full bg-black/40 text-white backdrop-blur-xs">
              <ChevronRight className="w-6 h-6" />
            </div>
          </div>
        </>
      )}

      {/* 3D WebGL Canvas Container */}
      <div
        ref={mountRef}
        className={`w-full rounded-2xl bg-neutral-50 dark:bg-neutral-950 relative overflow-hidden select-none cursor-grab active:cursor-grabbing ${
          isFullscreen ? "h-full w-full rounded-none border-none shadow-none" : "h-[460px] border border-neutral-200 dark:border-neutral-800 shadow-lg"
        }`}
      />

      {/* Page Flip & Audio Controls Bar - Hidden in Fullscreen */}
      {!isFullscreen && (
        <div className="flex flex-wrap items-center justify-between gap-3 w-full p-3.5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-800 dark:text-neutral-200 shadow-sm">
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrevPage}
              disabled={singlePageIndex <= 0}
              className="px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 disabled:opacity-35 font-semibold flex items-center gap-1.5 transition-all"
            >
              <ChevronLeft className="w-4 h-4" /> Previous Page
            </button>

            <span className="font-mono text-xs px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 font-semibold">
              {singlePageIndex === 0
                ? "Hardcover Cover"
                : singlePageIndex === totalSinglePages
                ? "Hardcover Back"
                : `Page ${singlePageIndex} of ${totalSinglePages - 1}`}
            </span>

            <button
              onClick={handleNextPage}
              disabled={singlePageIndex >= totalSinglePages}
              className="px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 disabled:opacity-35 font-semibold flex items-center gap-1.5 transition-all"
            >
              Next Page <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsMuted((m) => !m)}
              className="p-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 transition-colors"
              title={isMuted ? "Unmute Page Flip Audio" : "Mute Page Flip Audio"}
              aria-label="Toggle flip sound"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-neutral-900 dark:text-white" />}
            </button>

            {onOpenReader && (
              <button
                onClick={onOpenReader}
                className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-black dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold flex items-center gap-1.5 shadow-sm transition-all"
              >
                <BookOpen className="w-4 h-4" /> Open Document
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
