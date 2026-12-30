const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const sizeRange = document.getElementById('sizeRange');
const toogleTheme = document.getElementById('toogleTheme');
const toogleGrid = document.getElementById('toogleGrid');
const colorDif = document.getElementById('colorDif');
const colorInp = document.getElementById('colorInp');
const deleteSelected = document.getElementById('deleteSelected');

let currentSize = Number(sizeRange.value);
let backgroundColor = '#ffffff'
let showGrid = true;

let currentColor = '#000000';
let currentShape = 'free';
let isErasing = false;

let strokes = [];
let currentStroke = null;

const view = { scale: 1, offsetX: 0, offsetY: 0 };
const MIN_SCALE = 0.2;
const MAX_SCALE = 8;

const GRID_SIZE = 32;
let GRID_COLOR = '#e5e5e5';

const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 100;

let selectedStrokes = [];
let isSelecting = false;
let isMarquee = false;
let marqueeStart = null;
let marqueeEnd = null;
let isDragging = false;
let dragStart = null;
let dragOrig = null;
let historyPushed = false;
let isScaling = false;
let scaleHandle = null;
let scaleOrig = null;

colorInp.addEventListener('input', (e) => {
    colorDif.dataset.color = colorInp.value;
    currentColor = colorInp.value;
})

sizeRange.addEventListener('input', (e) => {
    currentSize = Number(e.target.value);
})

toogleTheme.addEventListener('click', () => {
    if (backgroundColor === '#ffffff') {
        canvas.style.backgroundColor = '#000000';
        backgroundColor = '#000000';
        document.querySelector('.toolbar').style.background = '#1f1e1e';

        if (!showGrid) {
            GRID_COLOR = backgroundColor;
        }
        else {
            GRID_COLOR = '#575757';
        }
        redraw();
    } else {
        canvas.style.backgroundColor = '#ffffff';
        backgroundColor = '#ffffff';
        document.querySelector('.toolbar').style.background = '#f5f5f5';
        if (!showGrid) {
            GRID_COLOR = backgroundColor;
        }
        else {
            GRID_COLOR = '#e5e5e5';
        }
        redraw();
    }
})

toogleGrid.addEventListener('click', () => {
    if (showGrid) {
        showGrid = false;
        GRID_COLOR = backgroundColor;
        redraw();
    } else {
        showGrid = true;
        if (backgroundColor === '#000000') {
            GRID_COLOR = '#807d7d';
        } else {
            GRID_COLOR = '#e5e5e5';
        }
        redraw();
    }
})

function cloneStrokes(arr) {
    if (typeof structuredClone === 'function') return structuredClone(arr);
    return JSON.parse(JSON.stringify(arr));
}

function pushHistory() {
    undoStack.push(cloneStrokes(strokes));
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0;
    updateHistoryButtons();
}

function updateHistoryButtons() {
    const u = document.getElementById('undoBtn');
    const r = document.getElementById('redoBtn');
    if (u) u.disabled = undoStack.length === 0;
    if (r) r.disabled = redoStack.length === 0;
}

function undo() {
    if (undoStack.length === 0) return;
    redoStack.push(cloneStrokes(strokes));
    strokes = undoStack.pop();
    currentStroke = null;
    selectedStrokes = [];
    redraw();
    updateHistoryButtons();
}

function redo() {
    if (redoStack.length === 0) return;
    undoStack.push(cloneStrokes(strokes));
    strokes = redoStack.pop();
    currentStroke = null;
    selectedStrokes = [];
    redraw();
    updateHistoryButtons();
}

function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    redraw();
}

function redraw() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.setTransform(
        dpr * view.scale, 0,
        0, dpr * view.scale,
        dpr * view.offsetX, dpr * view.offsetY
    );

    for (const s of strokes) drawStroke(s);
    if (currentStroke) drawStroke(currentStroke);

    for (const s of selectedStrokes) drawSelection(s);
    drawGroupSelection();
    if (isMarquee && marqueeStart && marqueeEnd) drawMarquee();

    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    drawGrid(rect);
    ctx.restore();
}

function drawGrid(rect) {
    const left   = (-view.offsetX) / view.scale;
    const top    = (-view.offsetY) / view.scale;
    const right  = (rect.width  - view.offsetX) / view.scale;
    const bottom = (rect.height - view.offsetY) / view.scale;

    ctx.strokeStyle = GRID_COLOR;
    ctx.lineWidth = 1 / view.scale;

    const startX = Math.floor(left / GRID_SIZE) * GRID_SIZE;
    const startY = Math.floor(top  / GRID_SIZE) * GRID_SIZE;

    ctx.beginPath();
    for (let x = startX; x <= right; x += GRID_SIZE) {
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
    }
    for (let y = startY; y <= bottom; y += GRID_SIZE) {
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
    }
    ctx.stroke();
}

function drawStroke(s) {
    ctx.save();

    if (s.type === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = s.color;
    }

    ctx.lineWidth = (s.size || 2) / view.scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (ctx.lineWidth === 0) {
        ctx.lineWidth = 1;
    }

    if (s.type === 'free' || s.type === 'eraser') {
        if (s.points.length === 1) {
            const p = s.points[0];
            ctx.beginPath();
            ctx.arc(p.x, p.y, ((s.size || 2) / 2) / view.scale, 0, Math.PI * 2);
            ctx.fillStyle = s.type === 'eraser' ? 'rgba(0,0,0,1)' : s.color;
            ctx.fill();
            ctx.restore();
            return;
        }
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
            ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
        ctx.restore();
        return;
    }

    if (s.type === 'line') {
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
    }
    else if (s.type === 'dottedLine') {
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.setLineDash([s.size * 4, s.size * 3]);
        ctx.stroke();
    } else if (s.type === 'arrow') {
        const dx = s.x2 - s.x1;
        const dy = s.y2 - s.y1;
        const len = Math.hypot(dx, dy);

        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();

        if (len > 0) {
            const angle = Math.atan2(dy, dx);
            const head = Math.max((s.size || 2) * 4, 8);
            const a1 = angle - Math.PI / 7;
            const a2 = angle + Math.PI / 7;

            ctx.beginPath();
            ctx.moveTo(s.x2, s.y2);
            ctx.lineTo(s.x2 - head * Math.cos(a1), s.y2 - head * Math.sin(a1));
            ctx.moveTo(s.x2, s.y2);
            ctx.lineTo(s.x2 - head * Math.cos(a2), s.y2 - head * Math.sin(a2));
            ctx.stroke();
        }
    }
    else if (s.type === 'circle') {
        const cx = (s.x1 + s.x2) / 2;
        const cy = (s.y1 + s.y2) / 2;
        const rx = Math.abs(s.x2 - s.x1) / 2;
        const ry = Math.abs(s.y2 - s.y1) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
    } else if (s.type === 'square') {
        const side = Math.min(Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
        const x = s.x2 >= s.x1 ? s.x1 : s.x1 - side;
        const y = s.y2 >= s.y1 ? s.y1 : s.y1 - side;
        ctx.strokeRect(x, y, side, side);
    } else if (s.type === 'rect') {
        const x = Math.min(s.x1, s.x2);
        const y = Math.min(s.y1, s.y2);
        ctx.strokeRect(x, y, Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
    } else if (s.type === 'triangle') {
        const x = Math.min(s.x1, s.x2);
        const y = Math.min(s.y1, s.y2);
        const w = Math.abs(s.x2 - s.x1);
        const h = Math.abs(s.y2 - s.y1);
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        ctx.stroke();
    } else if (s.type === 'trapezoid') {
        const x = Math.min(s.x1, s.x2);
        const y = Math.min(s.y1, s.y2);
        const w = Math.abs(s.x2 - s.x1);
        const h = Math.abs(s.y2 - s.y1);
        const inset = w * 0.25;
        ctx.beginPath();
        ctx.moveTo(x + inset, y);
        ctx.lineTo(x + w - inset, y);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        ctx.stroke();
    } else if (s.type === 'parallelogram') {
        const x = Math.min(s.x1, s.x2);
        const y = Math.min(s.y1, s.y2);
        const w = Math.abs(s.x2 - s.x1);
        const h = Math.abs(s.y2 - s.y1);
        const skew = w * 0.25;
        ctx.beginPath();
        ctx.moveTo(x + skew, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w - skew, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        ctx.stroke();
    }

    ctx.restore();
}

function getBounds(s) {
    if (s.type === 'free' || s.type === 'eraser') {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of s.points) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
        }
        const pad = (s.size || 2) / 2;
        return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
    }
    if (s.type === 'square') {
        const side = Math.min(Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
        const x = s.x2 >= s.x1 ? s.x1 : s.x1 - side;
        const y = s.y2 >= s.y1 ? s.y1 : s.y1 - side;
        return { x, y, w: side, h: side };
    }
    return {
        x: Math.min(s.x1, s.x2),
        y: Math.min(s.y1, s.y2),
        w: Math.abs(s.x2 - s.x1),
        h: Math.abs(s.y2 - s.y1),
    };
}

function getGroupBounds() {
    if (selectedStrokes.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of selectedStrokes) {
        const b = getBounds(s);
        if (b.x < minX) minX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.x + b.w > maxX) maxX = b.x + b.w;
        if (b.y + b.h > maxY) maxY = b.y + b.h;
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function rectsIntersect(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x &&
        a.y < b.y + b.h && a.y + a.h > b.y;
}

function hitTest(s, p) {
    const b = getBounds(s);
    const pad = 8 / view.scale;
    return p.x >= b.x - pad && p.x <= b.x + b.w + pad &&
        p.y >= b.y - pad && p.y <= b.y + b.h + pad;
}

function hitTestBounds(b, p) {
    if (!b) return false;
    const pad = 8 / view.scale;
    return p.x >= b.x - pad && p.x <= b.x + b.w + pad &&
        p.y >= b.y - pad && p.y <= b.y + b.h + pad;
}

function hitScaleHandle(p) {
    const b = getGroupBounds();
    if (!b) return null;
    const pad = 8 / view.scale;
    const hs = 14 / view.scale;
    const corners = [
        { x: b.x - pad,       y: b.y - pad,       id: 'nw' },
        { x: b.x + b.w + pad, y: b.y - pad,       id: 'ne' },
        { x: b.x - pad,       y: b.y + b.h + pad, id: 'sw' },
        { x: b.x + b.w + pad, y: b.y + b.h + pad, id: 'se' },
    ];
    for (const c of corners) {
        if (Math.abs(p.x - c.x) <= hs / 2 && Math.abs(p.y - c.y) <= hs / 2) return c.id;
    }
    return null;
}

function getHandleAnchor(b, handle) {
    const map = {
        nw: { x: b.x + b.w, y: b.y + b.h },
        ne: { x: b.x,       y: b.y + b.h },
        sw: { x: b.x + b.w, y: b.y },
        se: { x: b.x,       y: b.y },
    };
    return map[handle];
}

function applyTranslateGroup(origMap, dx, dy) {
    for (const s of selectedStrokes) {
        const orig = origMap.get(s);
        if (!orig) continue;
        if (s.type === 'free' || s.type === 'eraser') {
            s.points = orig.points.map(p => ({ x: p.x + dx, y: p.y + dy }));
        } else {
            s.x1 = orig.x1 + dx; s.y1 = orig.y1 + dy;
            s.x2 = orig.x2 + dx; s.y2 = orig.y2 + dy;
        }
    }
}

function applyScaleGroup(origMap, bounds, anchor, handle, world) {
    let sx = 1, sy = 1;
    if (handle === 'nw' || handle === 'sw') sx = (anchor.x - world.x) / (anchor.x - bounds.x);
    if (handle === 'ne' || handle === 'se') sx = (world.x - anchor.x) / (bounds.x + bounds.w - anchor.x);
    if (handle === 'nw' || handle === 'ne') sy = (anchor.y - world.y) / (anchor.y - bounds.y);
    if (handle === 'sw' || handle === 'se') sy = (world.y - anchor.y) / (bounds.y + bounds.h - anchor.y);
    sx = Math.max(0.01, sx);
    sy = Math.max(0.01, sy);

    for (const s of selectedStrokes) {
        const o = origMap.get(s);
        if (!o) continue;
        if (s.type === 'free' || s.type === 'eraser') {
            s.points = o.points.map(p => ({
                x: anchor.x + (p.x - anchor.x) * sx,
                y: anchor.y + (p.y - anchor.y) * sy,
            }));
        } else {
            s.x1 = anchor.x + (o.x1 - anchor.x) * sx;
            s.y1 = anchor.y + (o.y1 - anchor.y) * sy;
            s.x2 = anchor.x + (o.x2 - anchor.x) * sx;
            s.y2 = anchor.y + (o.y2 - anchor.y) * sy;
        }
    }
}

function drawSelection(s) {
    const b = getBounds(s);
    const pad = 4 / view.scale;
    ctx.save();
    ctx.setLineDash([4 / view.scale, 3 / view.scale]);
    ctx.strokeStyle = 'rgba(74,144,226,0.6)';
    ctx.lineWidth = 1 / view.scale;
    ctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
    ctx.restore();
}

function drawGroupSelection() {
    const b = getGroupBounds();
    if (!b) return;
    const pad = 8 / view.scale;

    ctx.save();
    ctx.setLineDash([6 / view.scale, 4 / view.scale]);
    ctx.strokeStyle = '#4a90e2';
    ctx.lineWidth = 1.5 / view.scale;
    ctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);

    ctx.setLineDash([]);
    ctx.fillStyle = '#4a90e2';
    const hs = 8 / view.scale;
    const corners = [
        { x: b.x - pad,        y: b.y - pad },
        { x: b.x + b.w + pad,  y: b.y - pad },
        { x: b.x - pad,        y: b.y + b.h + pad },
        { x: b.x + b.w + pad,  y: b.y + b.h + pad },
    ];
    for (const c of corners) {
        ctx.fillRect(c.x - hs / 2, c.y - hs / 2, hs, hs);
    }
    ctx.restore();
}

function drawMarquee() {
    const x = Math.min(marqueeStart.x, marqueeEnd.x);
    const y = Math.min(marqueeStart.y, marqueeEnd.y);
    const w = Math.abs(marqueeEnd.x - marqueeStart.x);
    const h = Math.abs(marqueeEnd.y - marqueeStart.y);

    ctx.save();
    ctx.setLineDash([6 / view.scale, 4 / view.scale]);
    ctx.strokeStyle = '#4a90e2';
    ctx.fillStyle = 'rgba(74,144,226,0.08)';
    ctx.lineWidth = 1 / view.scale;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
}

function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
        x: (sx - view.offsetX) / view.scale,
        y: (sy - view.offsetY) / view.scale,
    };
}

function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

const pointers = new Map();
let gesture = null;
let mousePan = null;

canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) {
        if (e.button === 1 || e.button === 2) {
            canvas.setPointerCapture(e.pointerId);
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            mousePan = {
                startX: e.clientX,
                startY: e.clientY,
                startOffsetX: view.offsetX,
                startOffsetY: view.offsetY,
            };
            canvas.classList.add('grabbing');
            return;
        }
        return;
    }

    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size >= 2) {
        if (currentStroke) {
            currentStroke = null;
            redraw();
        }
        startPanGesture();
        return;
    }

    const world = screenToWorld(e.clientX, e.clientY);

    if (isSelecting) {
        if (selectedStrokes.length > 0) {
            const handle = hitScaleHandle(world);
            if (handle) {
                const bounds = getGroupBounds();
                isScaling = true;
                scaleHandle = handle;
                scaleOrig = {
                    map: new Map(selectedStrokes.map(s => [s, cloneStrokes(s)])),
                    bounds,
                    anchor: getHandleAnchor(bounds, handle),
                };
                historyPushed = false;
                return;
            }

            const b = getGroupBounds();
            if (hitTestBounds(b, world)) {
                isDragging = true;
                dragStart = world;
                dragOrig = new Map(selectedStrokes.map(s => [s, cloneStrokes(s)]));
                historyPushed = false;
                return;
            }
        }

        let hit = null;
        for (let i = strokes.length - 1; i >= 0; i--) {
            if (hitTest(strokes[i], world)) { hit = strokes[i]; break; }
        }

        if (hit) {
            if (e.shiftKey) {
                if (selectedStrokes.includes(hit)) {
                    selectedStrokes = selectedStrokes.filter(s => s !== hit);
                } else {
                    selectedStrokes.push(hit);
                }
            } else {
                selectedStrokes = [hit];
            }
            redraw();
            return;
        }

        selectedStrokes = [];
        isMarquee = true;
        marqueeStart = world;
        marqueeEnd = world;
        redraw();
        return;
    }

    if (isErasing) {
        pushHistory();
        currentStroke = {
            type: 'eraser',
            points: [world],
            size: currentSize
        };
        redraw();
        return;
    }

    if (currentShape === 'free') {
        currentStroke = { type: 'free', color: currentColor, points: [world], size: currentSize };
    } else {
        currentStroke = {
            type: currentShape,
            color: currentColor,
            size: currentSize,
            x1: world.x, y1: world.y,
            x2: world.x, y2: world.y,
        };
    }
    redraw();
});

canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (isMarquee && marqueeStart) {
        marqueeEnd = screenToWorld(e.clientX, e.clientY);
        redraw();
        return;
    }

    if (isDragging && selectedStrokes.length > 0) {
        const world = screenToWorld(e.clientX, e.clientY);
        if (!historyPushed) { pushHistory(); historyPushed = true; }
        applyTranslateGroup(dragOrig, world.x - dragStart.x, world.y - dragStart.y);
        redraw();
        return;
    }

    if (isScaling && selectedStrokes.length > 0) {
        const world = screenToWorld(e.clientX, e.clientY);
        if (!historyPushed) { pushHistory(); historyPushed = true; }
        applyScaleGroup(scaleOrig.map, scaleOrig.bounds, scaleOrig.anchor, scaleHandle, world);
        redraw();
        return;
    }

    if (mousePan) {
        view.offsetX = mousePan.startOffsetX + (e.clientX - mousePan.startX);
        view.offsetY = mousePan.startOffsetY + (e.clientY - mousePan.startY);
        redraw();
        return;
    }

    if (gesture) {
        updatePanGesture();
        return;
    }

    if (!currentStroke) { return; }

    const world = screenToWorld(e.clientX, e.clientY);
    if (currentStroke.type === 'free' || currentStroke.type === 'eraser') {
        currentStroke.points.push(world);
    } else {
        currentStroke.x2 = world.x;
        currentStroke.y2 = world.y;
    }
    redraw();
});

function onPointerEnd(e) {
    pointers.delete(e.pointerId);

    if (isMarquee) {
        isMarquee = false;

        if (marqueeStart && marqueeEnd) {
            const rect = {
                x: Math.min(marqueeStart.x, marqueeEnd.x),
                y: Math.min(marqueeStart.y, marqueeEnd.y),
                w: Math.abs(marqueeEnd.x - marqueeStart.x),
                h: Math.abs(marqueeEnd.y - marqueeStart.y),
            };

            const minSize = 4 / view.scale;
            if (rect.w > minSize || rect.h > minSize) {
                selectedStrokes = [];
                for (const s of strokes) {
                    if (rectsIntersect(rect, getBounds(s))) {
                        selectedStrokes.push(s);
                    }
                }
            }
        }

        marqueeStart = null;
        marqueeEnd = null;
        redraw();
        return;
    }

    if (isDragging || isScaling) {
        isDragging = false;
        isScaling = false;
        return;
    }

    if (mousePan) {
        mousePan = null;
        canvas.classList.remove('grabbing');
        return;
    }

    if (gesture && pointers.size < 2) {
        gesture = null;
        canvas.classList.remove('grabbing');
        return;
    }

    if (currentStroke && pointers.size === 0) {
        pushHistory();
        strokes.push(currentStroke);
        currentStroke = null;
        redraw();
    }
}
canvas.addEventListener('pointerup', onPointerEnd);
canvas.addEventListener('pointercancel', onPointerEnd);

function getTwoPointers() {
    const arr = Array.from(pointers.values());
    return [arr[0], arr[1]];
}

function startPanGesture() {
    if (pointers.size < 2) return;
    const [p1, p2] = getTwoPointers();
    const cx = (p1.x + p2.x) / 2;
    const cy = (p1.y + p2.y) / 2;
    const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);

    const rect = canvas.getBoundingClientRect();
    gesture = {
        startScale: view.scale,
        worldCX: (cx - rect.left - view.offsetX) / view.scale,
        worldCY: (cy - rect.top  - view.offsetY) / view.scale,
        startDist: d,
    };
    canvas.classList.add('grabbing');
}

function updatePanGesture() {
    if (!gesture || pointers.size < 2) return;
    const [p1, p2] = getTwoPointers();
    const cx = (p1.x + p2.x) / 2;
    const cy = (p1.y + p2.y) / 2;
    const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const rect = canvas.getBoundingClientRect();

    let newScale = gesture.startScale * (d / gesture.startDist);
    newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, newScale));

    view.scale = newScale;
    view.offsetX = (cx - rect.left) - gesture.worldCX * newScale;
    view.offsetY = (cy - rect.top ) - gesture.worldCY * newScale;

    redraw();
}

canvas.addEventListener('wheel', (e) => {
    e.preventDefault();

    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const worldX = (sx - view.offsetX) / view.scale;
    const worldY = (sy - view.offsetY) / view.scale;

    const zoomFactor = Math.exp(-e.deltaY * 0.0015);
    let newScale = view.scale * zoomFactor;
    newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, newScale));

    view.scale = newScale;
    view.offsetX = sx - worldX * newScale;
    view.offsetY = sy - worldY * newScale;

    redraw();
}, { passive: false });

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl) {
        if (e.key === 'z' || e.key === 'Z') {
            e.preventDefault();
            if (e.shiftKey) redo(); else undo();
        } else if (e.key === 'y' || e.key === 'Y') {
            e.preventDefault();
            redo();
        }
        return;
    }

    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedStrokes.length > 0) {
        e.preventDefault();
        pushHistory();
        strokes = strokes.filter(s => !selectedStrokes.includes(s));
        selectedStrokes = [];
        redraw();
    }

    if (e.key === 'Escape') {
        selectedStrokes = [];
        redraw();
    }
});

const eraserBtn = document.getElementById('eraserBtn');
const selectBtn = document.getElementById('selectBtn');

document.querySelectorAll('.color-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        currentColor = btn.dataset.color;
        isErasing = false;
        isSelecting = false;
        deleteSelected.disabled = true;
        eraserBtn.classList.remove('active');
        if (selectBtn) selectBtn.classList.remove('active');
        selectedStrokes = [];
        document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        redraw();
    });
});

document.querySelectorAll('.shape-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        currentShape = btn.dataset.shape;
        isErasing = false;
        isSelecting = false;
        deleteSelected.disabled = true;
        eraserBtn.classList.remove('active');
        if (selectBtn) selectBtn.classList.remove('active');
        selectedStrokes = [];
        document.querySelectorAll('.shape-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        redraw();
    });
});

eraserBtn.addEventListener('click', () => {
    isErasing = !isErasing;
    eraserBtn.classList.toggle('active', isErasing);
    if (isErasing) {
        isSelecting = false;
        deleteSelected.disabled = true;
        if (selectBtn) selectBtn.classList.remove('active');
        selectedStrokes = [];
        redraw();
    }
});

if (selectBtn) {
    selectBtn.addEventListener('click', () => {
        isSelecting = !isSelecting;
        selectBtn.classList.toggle('active', isSelecting);
        if (isSelecting) {
            isErasing = false;
            eraserBtn.classList.remove('active');
            document.querySelectorAll('.shape-btn').forEach(b => b.classList.remove('active'));
            deleteSelected.disabled = false;
        } else {
            selectedStrokes = [];
            deleteSelected.disabled = true;
        }
        redraw();
    });
}

document.getElementById('clearBtn').addEventListener('click', () => {
    if (strokes.length === 0) return;
    pushHistory();
    strokes = [];
    currentStroke = null;
    selectedStrokes = [];
    redraw();
});


document.getElementById('resetViewBtn').addEventListener('click', () => {
    view.scale = 1;
    view.offsetX = 0;
    view.offsetY = 0;
    redraw();
});

deleteSelected.addEventListener('click', () =>{
    if (selectedStrokes.length === 0) return;
    const isRemove = new Set(selectedStrokes);

    pushHistory();
    for(let i = selectedStrokes.length; i >= 0; i--) {
        if (isRemove.has(strokes[i])) {
          strokes.splice(i, 1);
        }
    }
  
    selectedStrokes = [];
    isSelecting = false;
    redraw();
});


document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
updateHistoryButtons();
