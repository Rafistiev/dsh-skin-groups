// 汐立绘包（Rafistev / ZipZipPipe / 上善无形）的手工 SVG 描线，CC BY-NC-SA 4.0，见 ASSETS-LICENSE.md。
// 以光线抵达发梢为零时刻。每组依次指定延时、描线秒数、宽度、路径和可选的入射光序号。
// Trusted renderer. The active skin supplies only validated vector and timing data.
function installEntrance(early) {
  let opening = early?.opening;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  if (window.__DSH_BOOT_ANIM__ || window.__DSH_BOOT_ANIM_CFG__ || window.__dshsgEntrance
    || document.hidden || reduce.matches) return;
  const smooth = n => n <= 0 ? 0 : n >= 1 ? 1 : n * n * (3 - 2 * n);
  function svgNode(host, tag, attrs = {}) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    host?.append(el);
    return el;
  }

  function drawFace(host, file, closed) {
    const face = svgNode(host, "g", { "data-face": "", stroke: opening.faceInk });
    const profile = Object.hasOwn(opening.faces, file) ? opening.faces[file] : null;
    for (const [d,width] of (profile ? profile[closed ? "closed" : "open"] : opening.fallbackFace)) {
      svgNode(face, "path", { d, "stroke-width": width });
    }
    return face;
  }

  // SVG 细丝和独立绘制的光芯共用一条时间曲线。等待立绘不暂停光尾。
  function progress(u, joined) {
    if (!joined) return smooth(u);
    return u <= 0 ? 0 : u >= 1 ? 1 : u + .45 * u * (1 - u);
  }

  function beamState(time, start, end, ribbon) {
    const u = Math.max(0, (time - start) / (end - start));
    const incoming = end === .68 ? u + .31 * u * (1 - u) : u;
    const head = u >= 1 ? u : ribbon ? incoming : progress(u, true);
    const tail = ribbon ? smooth((time - end) / .76) : 0;
    const linger = ribbon ? .92 : start === .68 ? 1.22 : .95;
    return { head, tail, alpha: smooth(head * 9) * smooth((end + linger - time) / .83) };
  }

  // 这里只接收内置 SVG 路径的采样点，不读取 DOM。无 Worker 时共用相同绘制逻辑。
  function lightPainter(canvas, { x0, y0, w, h, scale, strokes, groups, palettes, rest }, paper) {
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    ctx.globalCompositeOperation = "lighter";
    function surface(w, h) {
      if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(w, h);
      return Object.assign(document.createElement("canvas"), { width: w, height: h });
    }
    const sprite = (color, soft = false) => {
      const tile = surface(64, 64);
      const brush = tile.getContext("2d");
      const g = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [at, tint] of (soft
        ? [[0, color], [.16, color + "c0"], [.34, color + "5a"], [.58, color + "1c"], [1, color + "00"]]
        : [[0, "#ffffff"], [.08, color + "ee"], [.26, color + "75"], [.57, color + "21"], [1, color + "00"]])) {
        g.addColorStop(at, tint);
      }
      brush.fillStyle = g;
      brush.fillRect(0, 0, 64, 64);
      return tile;
    };
    const tiles = ["#567bff", "#ffaf72", "#c06dff", "#b3edff"].map(c => sprite(c));
    const light = (tile, x, y, radius, alpha) => {
      if (alpha < .008) return;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(tile, x - radius, y - radius, 2 * radius, 2 * radius);
    };
    // 弧长控制进度，颜色沿入射方向展开。柔光、细丝、亮芯从同一组色标取色。
    const hues = [
      ["#849aff", "#b9a2fa", "#d7b0fc", "#f2c4e0", "#cbdaff"],
      ["#ffd3a3", "#ffd3bf", "#edc5dd", "#c5c5fc", "#9cdcff"],
      ["#7da6fc", "#99c4ff", "#abe9fa", "#c3eefe", "#ded6ff"],
      ["#83d7ff", "#92dcf9", "#b3eaff", "#c3d4ff", "#d4caff"],
    ];
    for (const [i, stroke] of strokes.entries()) {
      if (!stroke.ribbon) continue;
      const a = stroke.points[0], b = stroke.points.at(-1);
      const ramp = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      const core = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      hues[i].forEach((color, k) => {
        const at = k / (hues[i].length - 1);
        ramp.addColorStop(at, color);
        const rgb = color.slice(1).match(/../g).map(v => Math.round(177 + parseInt(v, 16) * .305));
        core.addColorStop(at, "rgb(" + rgb.join(",") + ")");
      });
      const auras = hues[i].map(c => sprite(c, true));
      for (const pt of stroke.points) {
        const at = pt.u * (auras.length - 1);
        const j = Math.min(auras.length - 2, Math.floor(at));
        pt.tint = auras[j];
        pt.next = auras[j + 1];
        pt.mix = smooth(at - j);
      }
      stroke.ramp = ramp;
      stroke.core = core;
      for (const strand of stroke.strands) strand.path = new Path2D(strand.d);
    }
    // 每次落笔只有一个 M。虚线长度按单笔计，避免一条长弧让相邻短线瞬间画完。
    const pens = groups.map(pen => ({ ...pen, path: new Path2D(pen.d) }));
    // 会话没有返回时，先画闭眼的过渡表情。它与正式表情共用笔形，不写入永久光晕。
    const resting = rest.map(pen => ({ ...pen, path: new Path2D(pen.d) }));
    const ink = paper?.getContext("2d");
    const colors = ink && palettes.map(([stops, x1, x2, y2]) => {
      const ramp = ink.createLinearGradient(x1, 0, x2, y2);
      stops.forEach((color, i) => ramp.addColorStop(i / (stops.length - 1), color));
      return ramp;
    });
    // 发光只来自已经画过的笔迹。小画布保留冷色余辉，主线始终在独立的清晰层。
    const halo = surface(320, 300).getContext("2d");
    const soft = surface(320, 300).getContext("2d");
    const haze = surface(128, 120).getContext("2d");
    soft.filter = "blur(1.35px)";
    haze.filter = "blur(1.8px)";
    for (const brush of [soft, haze]) brush.globalCompositeOperation = "copy";
    for (const brush of [ink, halo]) {
      if (!brush) continue;
      const k = brush.canvas.width / 1280;
      brush.setTransform(k, 0, 0, k, -222 * k, 0);
      brush.lineCap = brush.lineJoin = "round";
    }
    let complete = false, lastHalo = -1;
    function sketch(elapsed) {
      if (complete || elapsed < .68) return;
      const refresh = elapsed - lastHalo >= 1 / 45;
      ink?.clearRect(222, 0, 1280, 1200);
      complete = true;
      for (const pen of pens) {
        const { start, duration, width, joined, path, warm, length } = pen;
        const p = progress((elapsed - start) / duration, joined);
        if (p < 1) complete = false;
        if (!p) continue;
        if (ink) {
          ink.lineWidth = width;
          ink.globalAlpha = joined ? 1 : smooth(p * 8);
          ink.strokeStyle = colors[warm ? 1 : 0];
          ink.setLineDash(p < 1 ? [p * length, length] : []);
          ink.stroke(path);
        }
        const from = pen.lit || 0;
        if ((refresh || p === 1) && p > from) {
          halo.lineWidth = width * 2.85;
          halo.strokeStyle = warm ? "#e4cafd" : "#90aeff";
          halo.setLineDash([(p - from) * length, length]);
          halo.lineDashOffset = -from * length;
          halo.stroke(path);
          pen.lit = p;
        }
      }
      if (refresh || complete) {
        lastHalo = elapsed;
        soft.drawImage(halo.canvas, 0, 0);
        haze.drawImage(soft.canvas, 0, 0, 128, 120);
      }
    }
    function radiance(t, elapsed, flash) {
      const rise = smooth((elapsed - .75) / 1.45);
      const fade = smooth((4.12 - t) / 1.28);
      if (!rise || !fade) return;
      const lightness = rise * fade;
      ctx.globalAlpha = (.26 + .38 * flash) * lightness;
      ctx.drawImage(soft.canvas, 222, 0, 1280, 1200);
      ctx.globalAlpha = (.30 + .55 * flash) * lightness;
      ctx.drawImage(haze.canvas, 222, 0, 1280, 1200);
      const wash = lightness * (.38 + .62 * flash);
      light(tiles[0], 862, 580, 990, .25 * wash);
      light(tiles[2], 848, 200, 520, .16 * wash);
      light(tiles[3], 861, 144, 320, .24 * wash);
      const crest = flash * flash * fade;
      light(tiles[3], 661, 416, 242, .52 * crest);
      light(tiles[3], 1048, 386, 230, .52 * crest);
      light(tiles[3], 937, 655, 142, .34 * crest);
      light(tiles[0], 526, 793, 480, .47 * wash);
      light(tiles[0], 1224, 756, 470, .47 * wash);
    }
    function draw(t, elapsed) {
      sketch(elapsed);
      ctx.clearRect(x0, y0, w + 2, h + 2);
      // 等待会话时降低峰值，避免在最亮的一帧停留。
      const crest = smooth((elapsed - 1.7) / 1.04);
      const flash = crest * (.53 + .47 * smooth((t - 2.12) / .54)) * smooth((3.61 - t) / 1.08);
      radiance(t, elapsed, flash);
      const fade = smooth((4.7 - t) / 1.25);
      light(tiles[3], 937, 655, 66, smooth((t - .88) / .15) * fade * (.12 + .16 * flash + smooth((1.54 - t) / .45)));
      for (const { start, end, points, ribbon, strands, ramp, core } of strokes) {
        const { head, tail, alpha } = beamState(elapsed, start, end, ribbon);
        if (!alpha) continue;
        for (const pt of points) {
          const age = head - pt.u;
          if (age < 0) break;
          const tile = tiles[pt.tile];
          const glow = smooth((pt.u - tail + .18) / .18);
          if (ribbon) {
            const strength = alpha * glow * (.31 + .14 * smooth(1 - age));
            light(tile, pt.x, pt.y, 68, strength * .085);
            light(pt.tint, pt.x, pt.y, 27, strength * (1 - pt.mix));
            light(pt.next, pt.x, pt.y, 27, strength * pt.mix);
          } else light(tile, pt.x, pt.y, 36, alpha * glow * .28);
          if (age < 1.45 && pt.size > 1.25) {
            const drift = age / 1.45;
            const travel = drift * (2 - drift);
            const size = Math.min(6, pt.size) * (1 - .36 * drift);
            light(tile, pt.x + pt.dx * travel * .48, pt.y + pt.dy * drift * .5, size, alpha * smooth(1 - drift));
          }
        }
        if (tail >= 1) continue;
        // 沿等弧长点插值，光头移动不依赖宿主的主线程。
        const last = points.length - 1;
        const point = u => {
          const i = Math.min(last - 1, Math.floor(u * last)), f = u * last - i;
          const a = points[i], b = points[i + 1];
          return [a.x + f * (b.x - a.x), a.y + f * (b.y - a.y)];
        };
        const stop = Math.min(1, head);
        const [x, y] = point(stop);
        // 高光从入射端直接滑到轮廓上，减少端点逗留和突然熄灭。
        if (!ribbon) {
          light(tiles[3], x, y, 32, alpha * smooth((1.15 - head) / .6));
          continue;
        }
        ctx.lineCap = "round";
        ctx.strokeStyle = ramp;
        for (const { path, length } of strands) {
          ctx.setLineDash([length, length]);
          ctx.lineDashOffset = (1 - stop - tail) * length;
          if (path !== strands[0].path) {
            ctx.globalAlpha = alpha * .56;
            ctx.lineWidth = 1.35;
            ctx.stroke(path);
            continue;
          }
          ctx.globalAlpha = alpha * .56;
          ctx.lineWidth = 5.6;
          ctx.stroke(path);
          ctx.strokeStyle = core;
          ctx.globalAlpha = alpha * .72;
          ctx.lineWidth = 2.35;
          ctx.stroke(path);
          ctx.strokeStyle = ramp;
        }
        ctx.setLineDash([]);
        light(tiles[3], x, y, 34, alpha * smooth((1.08 - head) / .08));
      }
      const glow = smooth((2.54 - t) / .42);
      const waiting = smooth((elapsed - t) * 2) * glow;
      if (waiting && t < 2.32) {
        ctx.lineCap = "round";
        ctx.lineDashOffset = 0;
        ctx.strokeStyle = "#fff2de";
        for (const [i, { path, length, width }] of resting.entries()) {
          const p = smooth((elapsed - t - i * .035) / .31);
          if (!p) continue;
          ctx.globalAlpha = .88 * smooth(p * 6) * smooth((2.32 - t) / .2);
          ctx.lineWidth = width;
          ctx.setLineDash(p < 1 ? [p * length, length] : []);
          ctx.stroke(path);
        }
        ctx.setLineDash([]);
      }
      for (const { start, duration, points, joined } of pens) {
        const u = (elapsed - start) / duration;
        if (u <= 0 || !fade) continue;
        const p = progress(u, joined);
        for (const pt of points) {
          if (pt.u > p) continue;
          const { x, y, tile, size, phase } = pt;
          const flare = smooth((.15 - p + pt.u) * 7) * (1 - p);
          const shine = .5 + .5 * Math.cos(phase + 5 * elapsed);
          if (waiting) {
            const wave = .5 + .5 * Math.cos(y * .009 + x * .003 + elapsed * 3);
            light(tiles[tile], x, y, 32, waiting * wave ** 6 * (.14 + .25 * shine));
          }
          if (flare) light(tiles[tile], x, y, 22, .65 * flare);
          if (flash && size > 7) light(tiles[tile], x, y, 64, flash * shine * .18);
          // 会话等待期间仍让粒子缓慢上升，恢复时沿同一轨迹继续。
          const born = start + pt.u * duration;
          const drift = (.76 * Math.max(0, t - born) + .24 * (elapsed - born)) / 2.85;
          if (drift > 0 && drift < 1) {
            const travel = drift * (2 - drift);
            const px = x + pt.dx * travel * 1.65 + 18 * drift * Math.sin(phase + elapsed * 1.9);
            const py = y + pt.dy * drift * 1.28;
            const strength = (.36 + .64 * shine) * smooth((1 - drift) * 1.5) * fade;
            light(tiles[tile], px, py, size * (1.05 - drift * .32), strength);
            if (size > 6) light(tiles[3], px, py, size * .47, strength);
          }
        }
      }
    }
    return draw;
  }

  function runLights() {
    let painter, epoch, released, last = -1;
    function tick(time) {
      // 冷启动可能耗掉首束光的大半行程。首次能提交画面时才对齐两边的时钟。
      if (epoch == null) {
        epoch = performance.timeOrigin + time;
        self.postMessage(epoch);
      }
      const elapsed = Math.max(0, (performance.timeOrigin + time - epoch) / 1000);
      const t = Math.min(elapsed, 2.12) + (released == null ? 0 : Math.max(0, elapsed - released));
      if (t >= 4.88) return;
      // 等待显色时也维持正常帧距，避免出现连续约 31 ms 的停顿。
      if (elapsed - last >= .008) {
        last = elapsed;
        painter(t, elapsed);
      }
      requestAnimationFrame(tick);
    }
    self.onmessage = ({ data }) => {
      if (data.canvas) {
        epoch = data.epoch;
        painter = lightPainter(data.canvas, data.config, data.paper);
        requestAnimationFrame(tick);
      } else released = data.released;
    };
  }

  function drawEntranceLight(parent, epoch, started) {
    const layer = document.createElement("span");
    layer.style.cssText = "position:absolute;inset:0;pointer-events:none";
    const svg = svgNode(layer, "svg", { viewBox: "0 0 1724 1250", width: "100%", fill: "none",
      style: "position:absolute;left:0;top:0;overflow:visible;stroke-linecap:round;stroke-linejoin:round" });
    const defs = svgNode(svg, "defs");
    const zoom = Math.min(innerHeight / 1070, innerWidth / 1170);
    const w = innerWidth / zoom, h = innerHeight / zoom;
    const x0 = 862 - w / 2, y0 = (1070 - h) * .36;
    // 入射高度随上半身取景。竖屏多出的下半截空间不能把左侧光束拉进长发。
    const point = (x, y) => `${x0 + x * w / 960} ${y * 1070 / 540}`;
    const colors = (id, palette, x1, x2, y2 = 0) => {
      const gradient = svgNode(defs, "linearGradient", { id, gradientUnits: "userSpaceOnUse", x1, x2, y2 });
      palette.forEach((color, i) => svgNode(gradient, "stop", { offset: i / (palette.length - 1), "stop-color": color }));
      return "url(#" + id + ")";
    };
    const dusk = colors("dshsg-dusk", ["#869eff", "#c1a8ff", "#fac2dd", "#cae3ff", "#a8deff", "#f4d6d3", "#ffdaad"], x0, x0 + w);
    const tide = colors("dshsg-tide", ["#77aaff", "#acdfff", "#ddd5ff", "#cff7f9", "#98d5ff"], x0, x0 + w);
    const palettes = [
      [["#d1caff", "#a5ccff", "#aff7ff", "#e1e8ff", "#c2c2ff", "#ffcae2", "#a9edff"], 480, 1210, 440],
      [["#c8bdff", "#ffc3e9", "#ffe3af", "#fff8de", "#ffd19a", "#ffbbd9", "#b3eaff"], 440, 1150, 520],
    ];
    const frost = colors("dshsg-frost", ...palettes[0]);
    const pearl = colors("dshsg-pearl", ...palettes[1]);

    // 光晕和粒子共用限分辨率画布。笔触层只在绘制期间重绘。
    const canvas = document.createElement("canvas");
    const scale = Math.min(.72, zoom, 1440 / w, 900 / h);
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    canvas.style.cssText = `position:absolute;left:${x0}px;top:${y0}px;width:${w}px;height:${h}px`;
    layer.prepend(canvas);
    const blue = 0, gold = 1, violet = 2, white = 3;
    let seed = 127;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const path = (group, d, width, stroke) => svgNode(group, "path", { d, stroke,
      "stroke-width": width, pathLength: 1, "stroke-dasharray": 1 });
    // 每条路径只采样一次。勾线、光晕和飞出的碎光共享位置与点亮时刻。
    function* sample(p, distance, tint) {
      const length = p.getTotalLength(), count = Math.ceil(length / distance);
      for (let i = 0; i <= count; i++) {
        const u = i / count;
        const { x, y } = p.getPointAtLength(length * u);
        yield { x, y, u, tile: tint(x, y), phase: rand() * 6.28,
          dx: (x - 937) * .12 + (rand() - .5) * 110, dy: -28 - 174 * rand(), size: 1 + rand() ** 4 * 12 };
      }
    }
    // 所有光带在外轮廓结束。端点和后续发丝、耳翼的起笔共用坐标。
    // 首次绘制就露出两侧光头，宿主初始化占用下一帧时也不会只剩暗背景。
    const entry = -.06, contact = .68;
    const joins = new Map(opening.lines.filter(row => row[4] != null).map(row => [row[4], row]));
    const [left, right, wingL, wingR] = Array.from({ length: 4 }, (_, i) => {
      const d = joins.get(i)?.[3][0];
      if (!d) return null;
      const p = svgNode(null, "path", { d }).getPointAtLength(0);
      return p.x + " " + p.y;
    });
    const crest = Math.min(360, x0 + 197 * w / 960);
    const reach = Math.min(120, (512 - crest) * .45);
    const beams = [
      [entry, dusk, b => `M${point(0, 382 + (b > 0 && w > 1510 ? 94 : 47) * b)}
        C${point(65, 321 + b * 40)} ${crest - reach} 533 ${crest} 533
        C${crest + reach} 533 452 ${796.5 + b * 9} ${left}`],
      [entry, dusk, b => `M${point(960, 185 + b * 85)}
        C${point(895, 299 + b * 32)} 1402 ${811 + b * 12} ${right}`],
      [.94, tide, b => `M${point(0, 33 + b * 17)}
        C${point(92, 93 - b * 16)} 332 ${653 + b * 27} ${wingL}`],
      [1.24, tide, b => `M${point(960, 266 + b * 49)}
        C${point(876, 319 + b * 4)} 1519 ${482 + b * 35} ${wingR}`],
    ];
    const strokes = beams.flatMap(([start, color, curve], i) => {
      const join = joins.get(i);
      if (!join) return [];
      const end = contact + join[0];
      const group = svgNode(svg, "g");
      // SVG 提供真实弧长和降级渲染。正常播放的亮芯和两条细丝都在绘制线程。
      const beam = path(group, curve(0), 1.25, color);
      beam.setAttribute("data-beam", i);
      const strands = [beam, path(group, curve(-1), 1.4, "none"), path(group, curve(1), 1.4, "none")]
        .map(el => ({ d: el.getAttribute("d"), length: el.getTotalLength() }));
      const tint = [violet, gold, blue, white][i];
      return [{ group, ribbon: true, start, end, strands, points: [...sample(beam, 9, () => tint)] }];
    });
    // 脸、衣褶、刘海、发饰和长发错峰起笔。在胸针显色前保留暖金和冷蓝的分界。
    const ink = svgNode(svg, "g", { "data-ink": "" });
    const pens = [];
    const metric = svgNode(null, "path");
    for (const [i, [delay, span, width, paths, beam]] of opening.lines.entries()) {
      const joined = beam != null;
      const group = svgNode(ink, "g");
      for (const [j, d] of paths.entries()) {
        const warm = joined ? beam < 2 : i === 4 || (i + j) % 3 === 0;
        const line = path(group, d, width, warm ? pearl : frost);
        // SVG 成稿可合并同色笔画，逐笔绘制则要在每个移动命令处重新计量。
        const parts = d.split(/(?=M)/);
        for (const [k, part] of parts.entries()) {
          metric.setAttribute("d", part);
          const length = metric.getTotalLength();
          const duration = joined ? span : span * (.5 + .5 * Math.min(1, length / 400));
          const start = contact + delay + (span - duration) * ((j % 4 + 1) * .13 + .45 * k / parts.length);
          if (joined) {
            line.dataset.seam = beam;
            strokes.push({ start, end: start + duration, points: [...sample(line, 11, () => warm ? gold : blue)] });
          }
          const points = [];
          for (let s = 16 + rand() * 65; s < length; s += 70) {
            const { x, y } = metric.getPointAtLength(s);
            points.push({ x, y, tile: warm ? gold : blue, u: s / length, phase: rand() * 6.28,
              dx: (x - 937) * .12 + (rand() - .5) * 110, dy: -28 - 174 * rand(), size: 2.2 + rand() ** 3 * 6.8 });
          }
          pens.push({ d: part, length, warm, points, width, start, duration, joined });
        }
      }
    }
    ink.dataset.sketch = "";
    parent.append(layer);
    const paper = document.createElement("canvas");
    paper.width = 1152;
    paper.height = 1080;
    paper.dataset.paper = "";
    paper.style.cssText = "position:absolute;left:222px;top:0;width:1280px;height:1200px;will-change:opacity";
    const config = { x0, y0, w, h, scale, palettes,
      groups: pens,
      rest: opening.rest.map(([d, width]) => {
        metric.setAttribute("d", d);
        return { d, length: metric.getTotalLength(), width };
      }),
      strokes: strokes.map(({ group, ...stroke }) => stroke) };
    let worker, address, painter, finished = false, released = false;
    function close() {
      worker?.terminate();
      worker = null;
      if (address) URL.revokeObjectURL(address);
      address = null;
    }
    function fallback(error) {
      if (error) console.warn("光效线程不可用，切换到页面绘制", error);
      close();
      paper.remove();
      ink.dataset.sketch = "";
      for (const { group } of strokes) if (group) group.style.visibility = "";
      for (const animation of ink.getAnimations()) animation.cancel();
      ink.style.opacity = "";
      ink.replaceChildren();
      for (const pen of pens) pen.node = path(ink, pen.d, pen.width, pen.warm ? pearl : frost);
      // 转移控制权的画布无法重新获取上下文。
      const local = canvas.cloneNode();
      canvas.replaceWith(local);
      painter = lightPainter(local, config);
      started(performance.now());
    }
    try {
      if (!canvas.transferControlToOffscreen || typeof Worker !== "function") fallback();
      else {
        const source = ["const smooth=", String(smooth), ";", String(progress), String(beamState), String(lightPainter), "(", String(runLights), ")()"];
        address = URL.createObjectURL(new Blob(source, { type: "text/javascript" }));
        worker = new Worker(address);
        worker.onerror = fallback;
        worker.onmessage = ({ data }) => started(data - performance.timeOrigin);
        layer.insertBefore(paper, svg);
        for (const { group } of strokes) if (group) group.style.visibility = "hidden";
        ink.style.opacity = "0";
        delete ink.dataset.sketch;
        paper.dataset.sketch = "";
        const surface = canvas.transferControlToOffscreen();
        const sketch = paper.transferControlToOffscreen();
        worker.postMessage({ canvas: surface, paper: sketch, config, epoch }, [surface, sketch]);
      }
    } catch (error) { fallback(error); }
    function draw(t, elapsed, origin, hold, start) {
      if (worker && !finished && origin != null) {
        // 等最后一笔画完，再由同坐标的原生 SVG 接住笔迹，慢会话也能看到清晰成稿。
        finished = true;
        const end = origin + 1000 * Math.max(...pens.map(p => p.start + p.duration));
        fadeAt(ink, end, 180, [{ opacity: 0 }, { opacity: 1 }]);
        fadeAt(paper, end + 40, 180, [{ opacity: 1 }, { opacity: 0 }]);
      }
      if (!released && start != null) {
        released = true;
        worker?.postMessage({ released: hold + 2.12 });
        const face = drawFace(svg, filename, closed);
        // 先落眉眼再收口。每笔都有自己的起点和描线时长，短睫毛也要画完。
        for (const [i, stroke] of [...face.children].entries()) {
          stroke.setAttribute("pathLength", 1);
          stroke.setAttribute("stroke-dasharray", 1);
          const length = stroke.getTotalLength();
          fadeAt(stroke, start + 10 * i, 230 + Math.min(190, length * 2),
            [{ strokeDashoffset: 1, opacity: 0 }, { strokeDashoffset: .8, opacity: 1, offset: .22 },
              { strokeDashoffset: 0, opacity: 1 }]);
        }
        fadeAt(face, start + 620, 400, [{ opacity: 1 }, { opacity: 0 }]);
        fadeAt(svg, start + 590, 940, [{ opacity: 1 }, { opacity: 0 }]);
      }
      if (worker) return;
      painter(t, elapsed);
      for (const { group, start, end, ribbon } of strokes) {
        if (!group) continue;
        const { head, tail, alpha } = beamState(elapsed, start, end, ribbon);
        if (!alpha && group.style.opacity === "0") continue;
        group.style.opacity = alpha;
        if (alpha) group.style.strokeDashoffset = 1 - Math.min(1, head) - tail;
      }
      for (const { node: group, start, duration, joined } of pens) {
        const u = (elapsed - start) / duration;
        if (u < 1 || group.style.strokeDashoffset !== "0") {
          group.style.opacity = joined ? Number(u > 0) : smooth(u * 9);
          group.style.strokeDashoffset = 1 - progress(u, joined);
        }
      }
    }
    return { draw, remove() { close(); layer.remove(); } };
  }

  const events = new AbortController();
  const { signal } = events;
  let stage, frame, timer, image, filename, closed, onEnd, blink, light, boundAt;
  function stop() {
    if (signal.aborted) return;
    events.abort();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    light?.remove();
    stage?.remove();
    delete window.__dshsgEntrance;
    onEnd?.();
  }
  function fail(error) {
    console.warn("立绘开场失败，直接显示桌面", error);
    stop();
  }
  function timeout() {
    if (!stage) return stop();
    // 会话或纹理迟迟未就绪也要淡出。手动跳过和切到后台仍立即释放。
    timer = setTimeout(stop, 360);
    stage.dataset.phase = "leaving";
    stage.animate([{ opacity: stage.style.opacity }, { opacity: 0 }], { duration: 360, fill: "forwards" });
  }

  // 交接只排程一次。即使页面正在恢复会话，合成器仍能同步两层的透明度。
  function fadeAt(element, start, duration, frames) {
    const easing = "cubic-bezier(.333333,0,.666667,1)";
    const animation = element.animate(frames.map(frame => ({ ...frame, easing })), { duration, fill: "both" });
    animation.startTime = start;
  }

  function mount() {
    stage = document.createElement("button");
    stage.type = "button";
    stage.className = "dshsg-entrance";
    stage.setAttribute("aria-label", "跳过立绘开场");
    stage.style.cssText = "all:unset;position:fixed;inset:0;z-index:2147483646;display:block;overflow:hidden;cursor:pointer;background:radial-gradient(ellipse at 50% 109%,#0d2046 0%,#020617 44%,#000 78%)";
    // 合成器先淡入入射点附近的光，即使宿主还在占用主线程也不必逐帧计算。
    const edgeLight = document.createElement("span");
    edgeLight.style.cssText = "position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse 22% 28% at 0 70.74%,#935aff44,transparent),radial-gradient(ellipse 21% 33% at 100% 34.26%,#ffb36b38,transparent)";
    const actor = document.createElement("span"), color = document.createElement("span");
    actor.style.cssText = "position:absolute;top:0;left:0;width:1724px;height:3105px;transform-origin:0 0;visibility:hidden;will-change:transform";
    color.style.cssText = "position:absolute;inset:0;opacity:0";
    stage.append(edgeLight, actor);
    actor.append(color);

    stage.style.opacity = "1";
    stage.dataset.phase = "drawing";
    stage.dataset.renderer = "svg-5";
    document.body.append(stage);
    let origin, hold, start, t = 0, resize = true, landing, destination;
    window.addEventListener("resize", () => { resize = true; }, { signal });
    function draw(time) {
      if (signal.aborted) return;
      try {
        if (resize && t < 4.88) {
          light?.remove();
          const epoch = origin == null ? null : performance.timeOrigin + origin;
          light = drawEntranceLight(actor, epoch, start => { origin ??= start; });
        }
        const elapsed = origin == null ? 0 : Math.max(0, (time - origin) / 1000);
        // 仅日常表情等待闭眼补片。显色前的五官来自内置 SVG，独立于立绘解码。
        if (origin != null && image && hold == null &&
            (performance.now() - boundAt >= 150 || !color.querySelector("canvas"))) {
          closed = blink?.(1);
          hold = Math.max(0, elapsed - 2.12);
          start = origin + (hold + 2.12) * 1000;
          // 勾线收尾时先透出底色，保持高光，随后让原画接过轮廓。
          const delay = Math.max(40, 260 - hold * 1000);
          fadeAt(color, start + delay, 1310, [{ opacity: 0 }, { opacity: 1 }]);
        }
        t = hold == null ? Math.min(2.12, elapsed) : elapsed - hold;
        if (t >= 5.72 || (image && !image.isConnected)) return stop();
        if (resize) {
          const zoom = Math.min(innerHeight / 1070, innerWidth / 1170);
          const x = innerWidth / 2 - 862 * zoom, y = (innerHeight - 1070 * zoom) * .36;
          actor.style.transform = `translate3d(${x}px,${y}px,0) scale(${zoom})`;
          destination = null;
          resize = false;
        }
        if (t >= 3.72) {
          // 由合成器完成缩放。侧栏或视口改变落点时，保持同一时间轴重新定位。
          const rect = image.getBoundingClientRect();
          const end = Math.min(rect.width / 1724, rect.height / 3105);
          if (!end) return stop();
          const left = image.dataset.flipped === "true" ? rect.left : rect.right - end * 1724;
          const target = `translate3d(${left}px,${rect.bottom - end * 3105}px,0) scale(${end})`;
          if (target !== destination) {
            destination = target;
            landing?.cancel();
            landing = actor.animate([{ transform: actor.style.transform }, { transform: target }],
              { duration: 1420, easing: "cubic-bezier(.333333,0,.666667,1)", fill: "both" });
            landing.startTime = time - (t - 3.72) * 1000;
          }
        }
        if (t < 4.88) light.draw(t, elapsed, origin, hold, start);
        else if (light) {
          light.remove();
          light = null;
        }
        if (t >= 3.98) blink?.(smooth((4.36 - t) / .38));
        if (t >= 5.14) stage.style.opacity = smooth((5.72 - t) / .58);
        if (!t) actor.style.visibility = "visible";
        frame = requestAnimationFrame(draw);
      } catch (error) { fail(error); }
    }
    stage.addEventListener("click", stop, { signal });
    window.addEventListener("keydown", event => {
      // 跳过开场的回车或空格不能同时触发下方已聚焦的发送或确认按钮。
      if (["Enter", " ", "Escape"].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
      }
      stop();
    }, { signal, capture: true });

    edgeLight.animate([{ opacity: 0 }, { opacity: 1, offset: .45 }, { opacity: 0 }], 1050);
    // 立即交出画布，首帧不等待宿主加载后的第一次页面回调。
    draw(performance.now());
    return color;
  }

  let color;
  // 混合预设可能根本没有立绘，同样要释放待用的开场与事件监听。
  timer = setTimeout(timeout, 7640);
  reduce.addEventListener("change", stop, { signal });
  window.addEventListener("pagehide", stop, { signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); }, { signal });
  window.__dshsgEntrance = {
    stop, signal,
    attach(texture, expression, finish, paint, file, config, groupId, revision) {
      if (signal.aborted || image || stage?.dataset.phase === "leaving") return;
      try {
        if (!config || (early && (groupId !== early.id || revision !== early.revision))) return stop();
        opening = config;
        filename = file;
        color ??= mount();
        image = expression;
        boundAt = performance.now();
        blink = paint;
        for (const source of [texture, image]) {
          const copy = new Image();
          copy.alt = "";
          copy.draggable = false;
          copy.style.cssText = "position:absolute;inset:0;width:100%;height:100%;max-width:none";
          copy.addEventListener("error", fail, { signal, once: true });
          copy.src = source.currentSrc || source.src;
          color.append(copy);
        }
        stage.dataset.phase = "bound";
        clearTimeout(timer);
        timer = setTimeout(timeout, 6640);
        onEnd = finish;
        return color;
      } catch (error) { fail(error); }
    },
  };
  if (early) {
    try { color = mount(); }
    catch (error) { fail(error); }
  }
}

module.exports = { installEntrance };
