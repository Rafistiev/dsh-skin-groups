/** 读取 store/deflate，导出 UTF-8 store。路径和解压预算在复制或展开前检查。 */
import zlib from "node:zlib";

// Node 20 没有 zlib.crc32，回退到按字节查表，保持 ZIP 和 PNG 校验一致。
let table;
function portableCrc32(bytes) {
  table ??= Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value;
  });
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
export const crc32 = zlib.crc32 ?? portableCrc32;

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

/** 单个皮肤包解压后的总体积上限（128 MB） */
export const MAX_EXPANDED_BYTES = 128 * 1024 * 1024;
/** 单个皮肤包的条目数上限 */
export const MAX_ENTRIES = 512;

export class ZipError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ZipError";
    this.code = code;
  }
}

/** Stored ZIP writer for explicit exports; emits UTF-8 names and standard CRC32. */
export function zip(entries) {
  if (entries.size > MAX_ENTRIES) throw new ZipError("too-large", "导出文件数量超限");
  const locals = [], directory = []; let offset = 0, total = 0;
  for (const [name, bytes] of entries) {
    if (safeEntryName(name) !== name || name.endsWith("/")) throw new ZipError("unsafe-path", "导出路径无效");
    const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    const label = Buffer.from(name, "utf8");
    if (label.length > 65535) throw new ZipError("unsafe-path", "导出路径过长");
    total += data.length;
    if (total > MAX_EXPANDED_BYTES) throw new ZipError("too-large", "导出包超过128MB");
    const crc = crc32(data);
    const local = Buffer.alloc(30); local.writeUInt32LE(SIG_LOCAL); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(label.length, 26);
    locals.push(local, label, data);
    const central = Buffer.alloc(46); central.writeUInt32LE(SIG_CENTRAL); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(label.length, 28); central.writeUInt32LE(offset, 42);
    directory.push(central, label); offset += local.length + label.length + data.length;
  }
  const central = Buffer.concat(directory), end = Buffer.alloc(22); end.writeUInt32LE(SIG_EOCD);
  end.writeUInt16LE(entries.size, 8); end.writeUInt16LE(entries.size, 10); end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

/** 在 buffer 尾部找 EOCD 记录。ZIP 注释最长 65535，故只需回扫这么远。 */
function findEocd(buf) {
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) !== SIG_EOCD) continue;
    if (i + 22 + buf.readUInt16LE(i + 20) !== buf.length) continue;
    if (buf.readUInt32LE(i + 12) + buf.readUInt32LE(i + 16) === i) return i;
  }
  return -1;
}

/**
 * 规范化 ZIP 内的相对路径并做越界检查。
 * 返回 null 表示该条目应被拒绝。
 */
function safeEntryName(raw) {
  if (typeof raw !== "string" || raw === "") return null;
  // 统一分隔符：ZIP 规范用 `/`，但有些工具会写反斜杠
  const name = raw.replace(/\\/g, "/");
  if (name.startsWith("/") || /[:\x00-\x1f]/.test(name)) return null;
  const parts = name.split("/");
  if (parts.some((part) => part === "..")) return null;
  // 目录条目以 / 结尾，保留给调用方过滤
  return name;
}

/**
 * 解析 ZIP，返回 Map<name, Buffer>。
 *
 * @param {Buffer} buf
 * @param {{ maxExpandedBytes?: number, maxEntries?: number, copyStored?: boolean }} [options]
 * @returns {Map<string, Buffer>}
 */
export function unzip(buf, options = {}) {
  const maxExpanded = options.maxExpandedBytes ?? MAX_EXPANDED_BYTES;
  const maxEntries = options.maxEntries ?? MAX_ENTRIES;

  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new ZipError("invalid-zip", "不是有效的 ZIP 文件（体积过小）");
  }

  const eocd = findEocd(buf);
  if (eocd < 0) {
    throw new ZipError("invalid-zip", "不是有效的 ZIP 文件（找不到中央目录结尾）");
  }

  const entryCount = buf.readUInt16LE(eocd + 10);
  if (entryCount > maxEntries) {
    throw new ZipError("too-many-entries", `ZIP 条目数 ${entryCount} 超过上限 ${maxEntries}`);
  }

  if (buf.readUInt32LE(eocd + 4) || buf.readUInt16LE(eocd + 8) !== entryCount) {
    throw new ZipError("invalid-zip", "不支持分卷 ZIP");
  }
  const directory = buf.readUInt32LE(eocd + 16);
  let pos = directory;
  const out = new Map();
  let expandedTotal = 0;

  for (let index = 0; index < entryCount; index += 1) {
    if (pos + 46 > eocd || buf.readUInt32LE(pos) !== SIG_CENTRAL) {
      throw new ZipError("invalid-zip", "ZIP 中央目录损坏");
    }

    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const checksum = buf.readUInt32LE(pos + 16);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    if (pos + 46 + nameLen + extraLen + commentLen > eocd) throw new ZipError("invalid-zip", "ZIP 中央目录越界");
    const label = buf.subarray(pos + 46, pos + 46 + nameLen);
    const rawName = label.toString("utf8");

    pos += 46 + nameLen + extraLen + commentLen;

    const name = safeEntryName(rawName);
    if (name === null) {
      throw new ZipError("unsafe-path", `ZIP 条目路径越界，已拒绝: ${rawName}`);
    }
    const directoryEntry = name.endsWith("/");
    if (directoryEntry && uncompressedSize !== 0) throw new ZipError("invalid-zip", "目录条目包含文件数据");

    if (out.has(name)) throw new ZipError("invalid-zip", "ZIP 内有重名条目: " + name);
    if (flags & 1) throw new ZipError("invalid-zip", "不支持加密 ZIP");
    if (uncompressedSize > maxExpanded - expandedTotal || (method === 0 && compressedSize > maxExpanded - expandedTotal)) {
      throw new ZipError("too-large", "解压后体积超过上限: " + name);
    }
    if (method === 0 && compressedSize !== uncompressedSize) throw new ZipError("invalid-zip", "未压缩条目的长度不符");
    if (localOffset + 30 > directory || buf.readUInt32LE(localOffset) !== SIG_LOCAL) {
      throw new ZipError("invalid-zip", `ZIP 条目头损坏: ${name}`);
    }

    // 本地头里的 name/extra 长度可能比中央目录里的更准（部分工具会写不同值）
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > directory || buf.readUInt16LE(localOffset + 8) !== method
      || ((buf.readUInt16LE(localOffset + 6) ^ flags) & 9)
      || !label.equals(buf.subarray(localOffset + 30, localOffset + 30 + localNameLen))) {
      throw new ZipError("invalid-zip", "ZIP 条目头与中央目录不符: " + name);
    }

    const raw = buf.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      // 只有同步、自持有缓冲区的调用方才可借用视图。预检始终持有独立副本。
      data = options.copyStored === false ? raw : Buffer.from(raw);
    } else if (method === 8) {
      try {
        // 声明值已经通过剩余预算检查。zlib 不接受零上限，空文件仍需校验实际长度。
        data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, uncompressedSize) });
      } catch (error) {
        if (error.code === "ERR_BUFFER_TOO_LARGE") throw new ZipError("too-large", "解压后体积超过声明或上限: " + name);
        throw new ZipError("invalid-zip", "ZIP 条目解压失败: " + name + " (" + error.message + ")");
      }
    } else {
      throw new ZipError("unsupported-method", "不支持的压缩方式 " + method + "（仅支持 store 与 deflate）: " + name);
    }
    if (data.length !== uncompressedSize || crc32(data) !== checksum) {
      throw new ZipError("invalid-zip", "ZIP 条目长度或 CRC 校验失败: " + name);
    }
    // 使用数据描述符时本地头可留空。ZIP64 的本地长度占位符也由中央目录和实测值校验。
    if (!(flags & 8)) {
      const packed = buf.readUInt32LE(localOffset + 18), size = buf.readUInt32LE(localOffset + 22);
      if (buf.readUInt32LE(localOffset + 14) !== checksum ||
          (packed !== 0xffffffff && packed !== compressedSize) || (size !== 0xffffffff && size !== uncompressedSize)) {
        throw new ZipError("invalid-zip", "ZIP 本地长度或 CRC 与中央目录不符: " + name);
      }
    }
    if (directoryEntry) continue;
    expandedTotal += data.length;
    out.set(name, data);
  }

  if (pos !== eocd) throw new ZipError("invalid-zip", "ZIP 中央目录条目数不符");
  return out;
}
