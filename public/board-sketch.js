export const boardFonts = ['Segoe UI', 'Tahoma', 'Arial', 'Tajawal', 'Georgia', 'Courier New'];
export const boardFontSizes = [12, 14, 15, 16, 18, 20, 24, 28, 32, 36, 42, 48, 56, 64];
export const boardTextTypes = ['note', 'comment', 'section', 'table', 'text'];
export const boardSketchTypes = ['stroke', 'line', 'arrow', 'text', 'image', 'embed'];
const pathTypes = ['stroke', 'line', 'arrow'];
export const boardImagePattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const boardEmbedPattern = /^https:\/\/[^\s]+$/i;

export function validBoardEmbed(value) {
  if (typeof value !== 'string' || value.length > 1200 || !boardEmbedPattern.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

export function validBoardPresentation(item) {
  if (item.font !== undefined && !boardFonts.includes(item.font)) return false;
  if (item.fontSize !== undefined && (!boardTextTypes.includes(item.type) || !boardFontSizes.includes(item.fontSize))) return false;
  if (item.centerText !== undefined && (!boardTextTypes.includes(item.type) || typeof item.centerText !== 'boolean')) return false;
  if (item.filled !== undefined && (item.type !== 'shape' || typeof item.filled !== 'boolean')) return false;
  if (pathTypes.includes(item.type)) {
    if (!Array.isArray(item.points) || item.points.length < 2 || item.points.length > 320 ||
        (item.type !== 'stroke' && item.points.length !== 2) ||
        !item.points.every(point => Array.isArray(point) && point.length === 2 &&
          point.every(value => Number.isFinite(value) && value >= 0 && value <= 3000))) return false;
  } else if (item.points !== undefined) return false;
  if (item.type === 'image') {
    if (typeof item.image !== 'string' || item.image.length > 200000 || !boardImagePattern.test(item.image)) return false;
  } else if (item.image !== undefined) return false;
  return item.type === 'embed' ? validBoardEmbed(item.url) : item.url === undefined;
}

export function sketchFromPoints(type, points, color) {
  const left = Math.min(...points.map(([x]) => x));
  const top = Math.min(...points.map(([, y]) => y));
  const width = Math.max(...points.map(([x]) => x)) - left;
  const height = Math.max(...points.map(([, y]) => y)) - top;
  const pad = 4;
  return {
    type, x: Math.max(0, left - pad), y: Math.max(0, top - pad),
    width: Math.min(3000, Math.max(12, Math.round(width + pad * 2))),
    height: Math.min(3000, Math.max(12, Math.round(height + pad * 2))),
    ink: color, text: '',
    points: points.map(([x, y]) => [Math.min(3000, Math.round(x - left + pad)), Math.min(3000, Math.round(y - top + pad))]),
  };
}

export function insideLasso(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function guessBoardShape(points) {
  const [start, end] = [points[0], points.at(-1)];
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
  if (width < 12 || height < 12 || Math.hypot(start[0] - end[0], start[1] - end[1]) > Math.max(width,height) * .45) return 'line';
  const atCorners = points.filter(([x, y]) =>
    Math.min(x - left, left + width - x) < width * .22 && Math.min(y - top, top + height - y) < height * .22).length;
  return atCorners >= points.length * .12 ? 'rectangle' : 'circle';
}

export function diagramSource(source, mermaid = false) {
  const lines = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 35);
  if (!mermaid) {
    const captions = lines.flatMap(line => line.split(/\s*(?:→|->)\s*/)).map(s => s.replace(/^[-*]\s+/, '').trim()).filter(Boolean).slice(0, 20);
    return { nodes: captions.map((text, index) => ({ id: String(index), text: text.slice(0, 120) })),
      edges: captions.slice(1).map((_, i) => [String(i), String(i + 1)]), vertical: false };
  }
  const nodes = new Map(), edges = [];
  const head = lines.shift()?.match(/^(?:graph|flowchart)\s+(TD|TB|BT|RL|LR)\b/i);
  if (!head) return null;
  const token = /^([\w-]+)(?:\[([^\]]*)\]|\(([^)]*)\)|\{([^}]*)\})?$/u;
  for (const line of lines) {
    if (line.startsWith('%%')) continue;
    const parts = line.replace(/;$/, '').split(/\s*(?:-->|---|==>|-\.->)\s*/);
    const chain = parts.map(part => token.exec(part));
    if (chain.some(part => !part)) return null;
    for (const [, id, square, round, diamond] of chain) {
      const caption = square ?? round ?? diamond;
      if (caption !== undefined || !nodes.has(id)) nodes.set(id,{id,text:(caption ?? id).replace(/^"|"$/g,'').slice(0,120),shape:diamond!==undefined?'diamond':undefined});
    }
    for (let index = 1; index < chain.length; index++) edges.push([chain[index-1][1],chain[index][1]]);
  }
  if (nodes.size > 20 || edges.length > 40) return null;
  return { nodes: [...nodes.values()], edges, vertical: !/LR|RL/i.test(head[1]) };
}
