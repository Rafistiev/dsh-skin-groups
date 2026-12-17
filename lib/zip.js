/**
 * 零依赖 ZIP 读取器。
 *
 * 只做「读」不做「写」：用户从设置页上传的皮肤包只需解开。
 * 支持 store（method=0）与 deflate（method=8）——Windows 右键「压缩文件夹」、
 * macOS「压缩」、以及绝大多数打包工具默认都是 deflate，只认 store 的解析器
 * 会让用户觉得「我的包明明没问题却提示损坏」。
 *
 * 刻意不引入第三方库：解压发生在 Host（Node），node:zlib 已内置 deflate。
 *
 * 安全约束（与 dsh-meme / realMisaka 对齐）：
 *  - 拒绝路径越界（`..`、绝对路径、反斜杠穿越）
 *  - 拒绝解压炸弹（累计展开体积上限）
 *  - 拒绝条目数爆炸
 *  - 只接受白名单内的扩展名（调用方决定）
 */

import { inflateRawSync } from "node:zlib";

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
    const data = Buffer.from(bytes), label = Buffer.from(name, "utf8");
    total += data.length;
    if (total > MAX_EXPANDED_BYTES) throw new ZipError("too-large", "导出包超过128MB");
    let crc = 0xffffffff;
    for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ crc >>> 1 : crc >>> 1; }
    crc = (crc ^ 0xffffffff) >>> 0;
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
  if (name.startsWith("/") || /^[a-zA-Z]:/.test(name)) return null;
  const parts = name.split("/");
  if (parts.some((part) => part === "..")) return null;
  // 目录条目以 / 结尾，保留给调用方过滤
  return name;
}

/**
 * 解析 ZIP，返回 Map<name, Buffer>。
 *
 * @param {Buffer} buf
 * @param {{ maxExpandedBytes?: number, maxEntries?: number }} [options]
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

  let pos = buf.readUInt32LE(eocd + 16);
  const out = new Map();
  let expandedTotal = 0;

  for (let index = 0; index < entryCount; index += 1) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== SIG_CENTRAL) {
      throw new ZipError("invalid-zip", "ZIP 中央目录损坏");
    }

    const method = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const rawName = buf.toString("utf8", pos + 46, pos + 46 + nameLen);

    pos += 46 + nameLen + extraLen + commentLen;

    const name = safeEntryName(rawName);
    if (name === null) {
      throw new ZipError("unsafe-path", `ZIP 条目路径越界，已拒绝: ${rawName}`);
    }
    // 目录条目没有内容，直接跳过
    if (name.endsWith("/")) continue;

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== SIG_LOCAL) {
      throw new ZipError("invalid-zip", `ZIP 条目头损坏: ${name}`);
    }

    // 本地头里的 name/extra 长度可能比中央目录里的更准（部分工具会写不同值）
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > buf.length) {
      throw new ZipError("invalid-zip", `ZIP 条目数据越界: ${name}`);
    }

    const raw = buf.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      data = Buffer.from(raw);
      // store 条目的"解压体积"就等于数据长度，先按预算判一次
      if (expandedTotal + data.length > maxExpanded) {
        throw new ZipError("too-large", `解压后体积超过上限 ${Math.round(maxExpanded / 1024 / 1024)} MB`);
      }
    } else if (method === 8) {
      // 安全要点：maxOutputLength 绝不能直接取中央目录里的 uncompressedSize —— 那是
      // 攻击者填的。填一个 4 GB 的值就能把这里的上限整体架空，zlib 会一路解到 4 GB
      // 才停，配合 1032:1 的 deflate 压缩比，128 MB 的包足以 OOM 掉本机进程。
      //
      // 正确做法：上限取「剩余预算」与「声明值」的较小者。
      // 声明值只在它比预算小的时候才有意义（那说明包本身是诚实的）。
      const remaining = Math.max(1024, maxExpanded - expandedTotal);
      const declared = uncompressedSize > 0 ? uncompressedSize : remaining;
      const cap = Math.min(remaining, declared);
      try {
        data = inflateRawSync(raw, { maxOutputLength: cap });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // maxOutputLength 被击穿时 zlib 抛的就是这句；转成可读的"体积超限"
        if (/maxOutputLength|buffer/i.test(message)) {
          throw new ZipError("too-large", `解压后体积超过上限 ${Math.round(maxExpanded / 1024 / 1024)} MB: ${name}`);
        }
        throw new ZipError("invalid-zip", `ZIP 条目解压失败: ${name} (${message})`);
      }
    } else {
      throw new ZipError("unsupported-method", `不支持的压缩方式 ${method}（仅支持 store 与 deflate）: ${name}`);
    }

    expandedTotal += data.length;
    if (expandedTotal > maxExpanded) {
      throw new ZipError("too-large", `解压后体积超过上限 ${Math.round(maxExpanded / 1024 / 1024)} MB`);
    }

    if (out.has(name)) {
      throw new ZipError("invalid-zip", `ZIP 内有重名条目: ${name}`);
    }
    out.set(name, data);
  }

  return out;
}
