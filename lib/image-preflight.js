// Host 对真实容器与可读的画布做独立预检。最终像素解码由显示立绘的浏览器执行；
// 不能把来自任意 HTTP 客户端的尺寸回执当作独立的解码证明。
import zlib from "node:zlib";
import { crc32 } from "./zip.js";
import { SkinError } from "./package-config.js";
import { brandFiles, staticSvgSize } from "./brand-config.js";

const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const validSize = pair => Array.isArray(pair) && pair.length === 2
  && pair.every(n => Number.isSafeInteger(n) && n > 0);

function pngSize(bytes) {
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(pngMagic)
    || bytes.readUInt32BE(8) !== 13 || bytes.toString("latin1", 12, 16) !== "IHDR") return;
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  const components = [1, 0, 3, 1, 2, 0, 4][bytes[25]], depth = bytes[24];
  if (!components || ![1, 2, 4, 8, 16].includes(depth) || !width || !height || bytes[28] > 1) return;
  const row = 1 + Math.ceil(width * components * depth / 8);
  const chunks = [];
  for (let p = 8; p + 12 <= bytes.length; ) {
    const end = p + 8 + bytes.readUInt32BE(p);
    if (end + 4 > bytes.length) return;
    const name = bytes.toString("latin1", p + 4, p + 8);
    if (!(bytes[p + 4] & 32) && crc32(bytes.subarray(p + 4, end)) !== bytes.readUInt32BE(end)) return;
    if (name === "IDAT") chunks.push(bytes.subarray(p + 8, end));
    if (name === "IEND") {
      if (end !== p + 8 || !chunks.length) return;
      // 只展开第一个画面；Adam7 分七遍、行长不固定，交给实际解码器检查布局。
      const maxOutputLength = Math.min((row + (bytes[28] ? 16 : 0)) * height, 256 * 1024 * 1024);
      const compressed = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
      const chunkSize = Math.min(1024 * 1024, Math.max(16384, maxOutputLength + 1));
      const data = zlib.inflateSync(compressed, { maxOutputLength, chunkSize });
      if (!data.length) return;
      if (!bytes[28]) {
        if (data.length !== row * height) return;
        for (let i = 0; i < data.length; i += row) if (data[i] > 4) return;
      }
      return [width, height];
    }
    p = end + 4;
  }
}

// 带 EXIF 的图可能交换宽高；不以未经方向修正的头尺寸误拒绝它们。
function jpegSize(bytes) {
  if (bytes.length < 20 || bytes.readUInt16BE(0) !== 0xffd8) return;
  let size, exif = false;
  for (let p = 2; p + 4 <= bytes.length; ) {
    if (bytes[p++] !== 255) return;
    while (bytes[p] === 255) p++;
    const code = bytes[p++];
    if (p + 2 > bytes.length) return;
    const len = bytes.readUInt16BE(p);
    if (len < 2 || p + len > bytes.length) return;
    if (code === 0xe1 && bytes.toString("latin1", p + 2, p + 6) === "Exif") exif = true;
    if (code >= 0xc0 && code <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(code) && len >= 8) {
      size = [bytes.readUInt16BE(p + 5), bytes.readUInt16BE(p + 3)];
    }
    if (code === 0xda) {
      if (!size || bytes.lastIndexOf(Buffer.from([255, 217])) <= p + len) return;
      return exif ? null : size;
    }
    p += len;
  }
}

function webpSize(bytes) {
  if (bytes.length < 26 || bytes.toString("latin1", 0, 4) !== "RIFF" || bytes.toString("latin1", 8, 12) !== "WEBP"
    || bytes.readUInt32LE(4) + 8 > bytes.length || bytes.readUInt32LE(16) + 20 > bytes.length) return;
  switch (bytes.toString("latin1", 12, 16)) {
    case "VP8 ":
      if (bytes.length < 30 || bytes.readUIntBE(23, 3) !== 0x9d012a) return;
      return [bytes.readUInt16LE(26) & 16383, bytes.readUInt16LE(28) & 16383];
    case "VP8L": {
      if (bytes[20] !== 0x2f) return;
      const bits = bytes.readUInt32LE(21);
      return [1 + (bits & 16383), 1 + ((bits >>> 14) & 16383)];
    }
    case "VP8X":
      if (bytes.length <= 30) return;
      return bytes[20] & 8 ? null : [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  }
}

// null 表示容器初检通过，实际画布以浏览器方向修正后的解码为准；undefined 为损坏。
function inspect(bytes, mime) {
  const text = (offset, length) => bytes.toString("latin1", offset, offset + length);
  if (mime === "image/png") return pngSize(bytes);
  if (mime === "image/gif" && bytes.length >= 26 && /^GIF8[79]a$/.test(text(0, 6))
    && bytes.indexOf(0x2c, 13) >= 0 && bytes.at(-1) === 0x3b) return [bytes.readUInt16LE(6), bytes.readUInt16LE(8)];
  if (mime === "image/jpeg") return jpegSize(bytes);
  if (mime === "image/webp") return webpSize(bytes);
  if (mime === "image/avif" && bytes.length >= 32 && text(4, 4) === "ftyp"
    && /avif|avis/.test(text(8, Math.min(bytes.readUInt32BE(0), bytes.length) - 8))
    && bytes.includes("meta") && (bytes.includes("mdat") || bytes.includes("idat"))) return null;
}

function inspectImage(path, bytes, mime) {
  let size;
  try { size = inspect(bytes, mime); }
  catch (error) {
    if (!["Z_DATA_ERROR", "Z_BUF_ERROR", "Z_NEED_DICT", "ERR_BUFFER_TOO_LARGE"].includes(error.code)) throw error;
  }
  if (size !== null && !validSize(size)) throw new SkinError("invalid-asset", "图片损坏、过大或格式与扩展名不符：" + path);
  return size;
}

function checkLayers(manifest, dimensions) {
  if (!manifest.characterBase) return;
  const canvas = path => dimensions.get(path.replace(/\\/g, "/").replace(/^\.\//, ""));
  const base = canvas(manifest.characterBase);
  if (base && manifest.portraitRig?.canvas.some((n, i) => n !== base[i])) throw new SkinError("image-size-mismatch", "Portrait rig requires a 1724 x 3105 reference canvas.");
  for (const file of manifest.characters) {
    const frame = canvas(file);
    if (base && frame && base.some((n, i) => n !== frame[i])) {
      throw new SkinError("image-size-mismatch", "表情与底图画布尺寸不同：" + file);
    }
  }
}

export function inspectAssets({ manifest, files }, mimeOf) {
  const brandPaths = brandFiles(manifest.brand);
  const assets = Array.from(files, ([path, bytes]) => {
    const mime = mimeOf(path);
    const brand = brandPaths.includes(path);
    const size = mime === "image/svg+xml" && brand ? staticSvgSize(bytes, path) : inspectImage(path, bytes, mime);
    if (brand && size?.some(n => n > 2048)) throw new SkinError("invalid-asset", "品牌图画布不可超过 2048 像素：" + path);
    return { path, mime, size };
  });
  checkLayers(manifest, new Map(assets.map(({ path, size }) => [path, size])));
  return assets;
}

export function verifyCanvases(manifest, assets, sizes) {
  if (!Array.isArray(sizes) || sizes.length !== assets.length) throw new SkinError("invalid-asset", "图片预检不完整，请重新导入");
  const dimensions = new Map();
  for (const [index, asset] of assets.entries()) {
    const size = sizes[index];
    if (!validSize(size) || (asset.size && asset.size.some((n, i) => n !== size[i]))) {
      throw new SkinError("invalid-asset", "图片解码尺寸无效：" + asset.path);
    }
    dimensions.set(asset.path, size);
  }
  checkLayers(manifest, dimensions);
}
