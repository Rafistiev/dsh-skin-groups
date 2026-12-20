// 汐立绘包（Rafistev / ZipZipPipe / 上善无形）的手工 SVG 描线，CC BY-NC-SA 4.0，见 ASSETS-LICENSE.md。
// 以光线抵达发梢为零时刻。每组依次指定延时、描线秒数、宽度和路径。
const entranceLines = [
  [0, .67, 2.4, [
    "M893 575C878 576 812 555 802 551Q758 524 729 451",
    "M892 575Q921 560 974 501L998 450",
    "M795 174C733 97 647 286 630 375Q616 428 662 510",
    "M795 174C835 87 1042 196 1066 378Q1072 470 966 498",
    "M937 636L958 655 942 678 915 658Z",
    "M924 642Q836 619 853 656L871 678Q872 714 892 701L929 668",
    "M952 642Q1021 620 1011 654L1010 685Q1018 706 985 691L948 671",
  ]],
  [.08, .91, 2.2, [
    "M857 568L859 584Q840 570 849 645M958 522L955 584Q980 571 962 635",
    "M858 585Q875 582 875 594Q886 585 890 597Q902 582 906 601Q929 598 914 624L914 640",
    "M954 591Q943 585 941 604Q925 598 949 635",
    "M905 694L893 744Q920 742 947 764L935 677M951 676L1015 761Q1026 741 1042 735L977 687",
    "M627 441Q569 536 505 568Q545 589 585 566Q575 580 615 563Q613 576 638 554Q641 570 664 542Q670 555 683 519",
    "M1060 307Q1180 411 1293 430Q1277 455 1218 453Q1229 468 1179 460Q1186 476 1145 465Q1155 486 1112 461Q1107 477 1070 439",
    "M625 447Q651 580 811 551M1062 367Q1097 413 1024 474Q987 510 956 493",
    "M744 578Q688 530 666 596Q651 592 650 640Q643 652 638 677L652 760 675 790",
    "M1066 635Q1102 581 1121 616Q1131 607 1138 635Q1152 631 1151 677Q1171 681 1149 780",
    "M679 779L709 767Q715 789 704 796L661 782Q658 817 682 792L665 826M1165 782L1195 804L1194 792L1169 805Z",
  ]],
  [.43, 1, 1.9, [
    "M793 175C706 218 694 462 748 450Q715 367 744 312C750 374 775 390 800 405L789 374Q831 414 814 426Q842 423 830 391Q846 402 882 397C825 389 759 264 793 175",
    "M799 177Q857 189 874 326Q877 367 859 404M849 399Q864 359 845 295",
    "M791 176C759 183 729 292 772 352Q799 391 835 409M717 390Q747 345 783 352M872 323Q898 296 935 318",
    "M802 171Q934 157 976 357Q911 316 869 242M808 166C982 118 1120 415 968 478",
    "M846 223Q893 313 976 365C985 406 967 444 945 443Q975 447 993 419Q980 467 951 463Q1055 477 1059 356",
    "M798 175C725 114 657 299 622 376Q593 428 547 410Q588 439 636 399",
    "M799 174C824 75 1021 209 1055 303Q1065 331 1072 412",
    "M766 182C668 216 647 506 775 487Q762 498 732 490Q766 527 786 507Q771 550 687 497",
    "M1070 329Q1119 351 1136 338L1147 330L1136 278Q1121 267 1096 309Q1034 266 1067 347Q1071 364 1092 332L1093 360",
    "M758 587C694 533 714 590 726 604Q735 580 741 620Q721 652 742 642Q742 668 726 650Q719 676 740 680Q714 681 739 710Q726 749 752 760Q754 790 777 817Q795 866 826 870L854 943",
    "M1094 620Q1101 652 1117 657Q1140 617 1148 651Q1157 678 1146 680Q1166 674 1158 712Q1165 742 1150 730Q1152 741 1148 755Q1169 761 1141 789",
    "M680 777Q670 611 735 619M1172 782L1156 706",
    "M825 689Q811 880 894 916Q998 900 1093 928C1188 929 1212 783 1101 749Q1086 730 1066 690",
    "M840 770Q860 730 921 748M946 750Q1049 760 1082 746M953 765Q990 819 963 904M1031 763Q1081 838 1048 916",
    "M871 756Q826 822 888 907M898 749Q866 790 901 909M925 750Q947 807 930 908M1091 753Q1162 858 1068 915",
    "M983 757Q1038 761 1030 784Q1050 789 1037 816Q1053 827 1043 855Q1051 881 1036 903",
    "M1000 762a9 9 0 1 0 1 0M1022 801a10 10 0 1 0 1 0M1025 870a10 10 0 1 0 1 0",
    "M669 815Q583 919 725 944Q732 965 792 1110M1198 824Q1264 899 1173 954L1149 1122",
  ]],
  [.58, 1.09, 2.3, [
    "M628 333Q609 325 621 282L631 280Q621 267 641 222L651 219Q644 193 670 164L679 167Q685 141 701 144Q709 116 739 111L746 105Q756 91 785 85L795 113Q793 83 813 85L814 75L829 78Q858 57 879 70",
    "M879 70L877 83Q905 77 906 93L916 92L925 79Q957 85 976 106L970 118L980 126Q995 105 1025 152L1019 163L1035 162Q1053 182 1054 199L1049 201L1062 210L1073 244L1062 251L1072 261L1075 290L1053 296",
    "M632 332Q771 0 1011 217Q1045 267 1053 299",
    "M650 223L685 235M678 167L712 196M739 111L759 161M791 107L797 141M829 78L834 131M879 71L870 131M918 92L909 137M970 117L944 149M1019 164L980 183M1049 201L1017 219M1062 251L1039 261",
    "M799 94C810 29 739 -18 665 30C584 81 533 183 585 190Q612 201 638 193C527 195 632 30 730 42Q784 48 792 96",
    "M639 356C587 622 886 535 803 659Q786 677 762 646Q774 695 834 654Q861 598 773 570",
    "M1068 425C1029 522 941 734 1107 648Q1065 686 1047 615Q1032 567 1068 425",
    "M701 524C793 556 917 630 794 716L765 680Q802 717 834 677Q817 746 777 716",
    "M1061 445Q974 652 1089 692Q1050 722 1034 705Q1023 672 997 643",
  ]],
  [.79, 1.26, 2.15, [
    "M633 541C590 706 305 931 549 857C394 958 322 721 453 775C352 749 392 975 593 850",
    "M660 533C603 648 419 881 525 854Q563 830 624 676",
    "M641 549Q573 786 450 917C411 977 311 1165 534 1134C320 1120 474 874 639 817",
    "M564 843C512 936 180 1000 352 1113Q384 1131 416 1104Q287 1088 385 987",
    "M1078 406C1113 590 1423 733 1294 815Q1271 838 1241 823C1385 808 1198 694 1157 605Q1090 517 1078 443",
    "M1111 457C1188 611 1386 910 1168 1035Q1294 981 1237 777Q1213 686 1104 545",
    "M1251 831C1316 962 1511 995 1414 1111Q1467 1026 1334 979Q1277 951 1251 831",
    "M1082 478Q1122 737 971 575M682 521Q567 774 478 846",
    "M631 560C553 734 551 818 477 863M659 591C553 821 568 875 405 928C242 999 264 1126 407 1098",
    "M603 808C564 923 346 1046 520 1119M493 903C392 1010 457 1112 542 1098M581 872Q440 949 474 1045",
    "M1094 444Q1211 598 1289 713Q1347 805 1247 827M1133 489Q1258 693 1246 778",
    "M1244 844C1310 913 1410 1017 1323 1123M1223 959Q1300 1033 1248 1125",
    "M915 916L912 1030M1081 928L1053 1054M891 1034Q956 1016 1060 1053",
    "M940 934a12 12 0 1 0 1 0M1051 949a12 12 0 1 0 1 0M936 995a12 12 0 1 0 1 0M1043 1009a12 12 0 1 0 1 0",
  ]],
];

// 由 Host 写入首页。只引用本模块打包的静态线稿和浏览器 API，皮肤包不提供脚本。
function installEntrance(early, entranceLines, baseUrl) {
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

  // 从浏览器缓存并行取两张带版本号的同源图片。直接从大图创建位图会阻塞主线程。
  async function tracePortrait({ data: { urls, eyes, left, top } }) {
    const w = 1280, h = 1200;
    const trace = new OffscreenCanvas(w, h);
    const brush = trace.getContext("2d", { willReadFrequently: true });
    brush.translate(-222, 0);
    const images = await Promise.all(urls.map(async url => {
      const response = await fetch(url, { mode: "same-origin", cache: "force-cache" });
      if (!response.ok) throw Error("立绘纹理不可用 " + response.status);
      return createImageBitmap(await response.blob(), 222, 0, 1280, 1200);
    }));
    for (const bitmap of images) {
      brush.drawImage(bitmap, 222, 0);
      bitmap.close();
    }
    if (eyes) brush.drawImage(eyes, left, top);
    eyes?.close();
    brush.resetTransform();
    const smooth = n => n <= 0 ? 0 : n >= 1 ? 1 : n * n * (3 - 2 * n);
    const pixels = brush.getImageData(0, 0, w, h);
    const src = pixels.data;
    const luma = new Uint8Array(w * h), alpha = new Uint8Array(w * h);
    for (let p = 0; p < luma.length; p++) {
      const i = p * 4;
      alpha[p] = src[i + 3];
      luma[p] = (src[i] + 2 * src[i + 1] + src[i + 2]) >> 2;
    }
    // 透明度给出发丝的外轮廓，明暗梯度保留刘海、衣褶和当前表情。
    src.fill(0);
    // 对角渐变沿发束换色。强轮廓带细窄的珠光，内部浅色笔触压低亮度。
    const palette = [[130, 171, 255], [137, 231, 255], [167, 177, 255], [213, 165, 253],
      [255, 185, 208], [255, 218, 162], [202, 218, 255], [130, 171, 255]];
    for (let y = 1; y < h - 1; y++) {
      const falloff = smooth((h - y) / 130);
      const shift = y * .0038 + .45 * Math.sin(y * .009);
      for (let p = y * w + 1, end = p + w - 2; p < end; p++) {
        if (!alpha[p]) continue;
        const outline = Math.abs(alpha[p + 1] - alpha[p - 1]) + Math.abs(alpha[p + w] - alpha[p - w]);
        const detail = Math.abs(luma[p + 1] - luma[p - 1]) + Math.abs(luma[p + w] - luma[p - w]);
        const strength = Math.max(outline * 1.35, (detail - 23) * 2.05);
        if (strength <= 0) continue;
        const x = p % w;
        const band = (x * .0065 + shift + .7 * Math.sin(x * .011 + y * .007) + 7) % 7;
        const face = smooth(1 - ((x - 638) / 255) ** 2 - ((y - 412) / 205) ** 2);
        const n = Math.floor(band), mix = smooth(band - n);
        const shine = .55 * smooth((strength - 186) / 260);
        const i = p * 4;
        for (let k = 0; k < 3; k++) {
          const hue = palette[n][k] * (1 - mix) + palette[n + 1][k] * mix;
          const c = hue + (palette[2][k] - hue) * face;
          src[i + k] = c + (255 - c) * shine;
        }
        // 底图和会话表情的发丝与衣褶完全重合。选定表情之前，留空眼睛和嘴。
        let visible = falloff;
        if (urls.length === 1 && y > 240 && y < 625 && x > 414 && x < 866) {
          const dy = y - 415 + (x - 635) * .31;
          const eyes = ((x - 635) / 162) ** 2 + (dy / 68) ** 2;
          const mouth = ((x - 660) / 80) ** 2 + ((y - 501) / 61) ** 2;
          visible *= smooth((Math.min(eyes, mouth) - .62) / .38);
        }
        src[i + 3] = Math.min(255, strength) * visible * alpha[p] / 255;
      }
    }
    brush.putImageData(pixels, 0, 0);
    // 既有的描线与同源柔光共用位置，缩小后再模糊，仅生成一次。
    const halo = new OffscreenCanvas(w / 4, h / 4);
    const glow = halo.getContext("2d");
    glow.filter = "blur(1.4px) saturate(1.32)";
    glow.drawImage(trace, 0, 0, halo.width, halo.height);
    brush.globalCompositeOperation = "destination-over";
    brush.globalAlpha = 1;
    brush.drawImage(halo, 0, 0, w, h);
    const result = trace.transferToImageBitmap();
    self.postMessage(result, [result]);
  }

  function traceScript() {
    return new Blob(["self.onmessage=e=>(", String(tracePortrait),
      ")(e).catch(err=>self.postMessage(String(err)))"], { type: "text/javascript" });
  }

  function prepareTrace(trace, base, image, eyes) {
    // 从同一张底图、会话表情和闭眼补片截取上半身，和人物共用坐标系。
    trace.width = 1280;
    trace.height = 1200;
    const url = URL.createObjectURL(traceScript());
    let worker, timeout;
    function close() {
      worker?.terminate();
      URL.revokeObjectURL(url);
      clearTimeout(timeout);
      signal.removeEventListener("abort", close);
    }
    function finish(error) {
      if (signal.aborted || trace.dataset.trace) return;
      close();
      if (error) console.warn("无法生成原画描线，直接过渡至立绘", error);
      trace.dataset.trace = error ? "fallback" : "ready";
    }
    try {
      worker = new Worker(url);
      signal.addEventListener("abort", close, { once: true });
      worker.onerror = finish;
      worker.onmessage = ({ data }) => {
        if (typeof data === "string") return finish(data);
        try {
          trace.getContext("bitmaprenderer").transferFromImageBitmap(data);
          finish();
        } catch (error) { finish(error); }
      };
      // 缓存被禁用时本地服务可能还在恢复会话。与前半段绘制并行，仍给显色和落位留足时间。
      timeout = setTimeout(() => finish("处理超时"), 2400);
      const left = eyes?.offsetLeft, top = eyes?.offsetTop;
      const urls = [base, image].map(source => source.currentSrc || source.src);
      if (!eyes) worker.postMessage({ urls });
      else createImageBitmap(eyes).then(bitmap => {
        if (signal.aborted || trace.dataset.trace) return bitmap.close();
        worker.postMessage({ urls, eyes: bitmap, left, top }, [bitmap]);
      }).catch(finish);
    } catch (error) {
      finish(error);
    }
  }

  // SVG 细丝和独立绘制的光芯共用一条时间曲线。等待立绘不暂停光尾。
  function beamState(time, start, end, ribbon, smooth) {
    const u = Math.max(0, (time - start) / (end - start));
    const head = end === .68 && u < 1 ? u + .31 * u * (1 - u) : u;
    const tail = ribbon ? smooth((time - end) / .76) : 0;
    const linger = ribbon ? .92 : start === .68 ? 1.22 : .95;
    return { head, tail, alpha: smooth(head * 9) * smooth((end + linger - time) / .83) };
  }

  // 这里只接收内置 SVG 路径的采样点，不读取 DOM。无 Worker 时共用相同绘制逻辑。
  function lightPainter(canvas, { x0, y0, w, h, scale, strokes, groups }, beamState, smooth, paper) {
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    ctx.globalCompositeOperation = "lighter";
    const sprite = (color, soft = false) => {
      const tile = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(64, 64) : document.createElement("canvas");
      tile.width = tile.height = 64;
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
      if (!stroke.ribbon) {
        stroke.path = new Path2D(stroke.d);
        continue;
      }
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
    // 一次栅格化各组的 SVG 路径，直接从亮线挑选粒子起点。无需在主线程逐点量弧长。
    let seed = 73;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const pens = groups.map(({ start, duration, paths, width }) => {
      const bloom = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(340, 300) : document.createElement("canvas");
      bloom.width = 340; bloom.height = 300;
      const brush = bloom.getContext("2d", { willReadFrequently: true });
      brush.scale(.25, .25);
      brush.translate(-190, 24);
      brush.lineWidth = 4;
      const lines = paths.map(([d, warm, length]) => {
        const path = new Path2D(d);
        brush.strokeStyle = warm ? "#ffa676" : "#649aff";
        brush.stroke(path);
        return { path, length, warm };
      });
      const pixels = brush.getImageData(0, 0, 340, 300).data;
      const points = [];
      for (let i = 0; i < 340 * 300; i++) {
        if (pixels[i * 4 + 3] < 120 || rand() > .062) continue;
        const x = (i % 340) * 4 + 192, y = Math.floor(i / 340) * 4 - 22;
        points.push({ x, y, tile: pixels[i * 4] > 170 ? 1 : 0, u: .56 + .44 * rand(), phase: rand() * 6.28,
          dx: (x - 937) * .12 + (rand() - .5) * 110, dy: -28 - 174 * rand(), size: 2.2 + rand() ** 3 * 6.8 });
      }
      brush.resetTransform();
      brush.filter = "blur(2px)";
      brush.globalCompositeOperation = "copy";
      brush.drawImage(bloom, 0, 0);
      return { start, duration, bloom, points, lines, width };
    });

    // SVG 是笔路，笔刷扫过的地方直接露出底图的真实纹理。每一帧只扩展遮罩，
    // 细化时不用移动轮廓，也不需要把整幅手稿替换成另一张图。
    const ink = paper?.getContext("2d");
    let guide, arrived, complete = false;
    if (ink) {
      ink.setTransform(.9, 0, 0, .9, -222 * .9, 0);
      ink.lineCap = ink.lineJoin = "round";
    }
    function sketch(elapsed) {
      if (!ink || complete || elapsed < .68) return;
      const mix = guide ? smooth((elapsed - arrived) / .58) : 0;
      const fill = smooth((elapsed - 1.72) / 1.05);
      ink.clearRect(222, 0, 1280, 1200);
      if (mix) {
        ink.fillStyle = "#fff";
        ink.globalAlpha = fill;
        ink.fillRect(222, 0, 1280, 1200);
        ink.strokeStyle = "#fff";
        ink.globalAlpha = 1;
        for (const { start, duration, lines } of pens) {
          const p = smooth((elapsed - start) / duration);
          if (p <= 0 || fill === 1) continue;
          ink.lineWidth = 9 + p * 26 + fill * 36;
          for (const { path, length } of lines) {
            ink.setLineDash(p < 1 ? [p * length, length] : []);
            ink.stroke(path);
          }
        }
        ink.globalCompositeOperation = "source-in";
        ink.globalAlpha = mix;
        ink.drawImage(guide, 222, 0);
        ink.globalCompositeOperation = "source-over";
        if (fill === 1 && mix === 1) {
          complete = true;
          guide.close();
          guide = null;
        }
      }
      // 慢请求或底图不可用时，绘制线程仍能独立走完 SVG 笔路。
      if (mix < 1) for (const { start, duration, lines, width } of pens) {
        const p = smooth((elapsed - start) / duration);
        if (!p) continue;
        ink.lineWidth = width;
        ink.globalAlpha = (1 - mix) * smooth(p * 8);
        for (const { path, length, warm } of lines) {
          ink.strokeStyle = warm ? "#ffccab" : "#abc6ff";
          ink.setLineDash(p < 1 ? [p * length, length] : []);
          ink.stroke(path);
        }
      }
      if (fill === 1 && !guide) complete = true;
    }
    function draw(t, elapsed) {
      sketch(elapsed);
      ctx.clearRect(x0, y0, w + 2, h + 2);
      const flash = smooth((t - 2.04) / .86) * smooth((3.58 - t) / .85);
      const lift = smooth((elapsed - 1.84) / 1.22) * smooth((4.88 - t) / 1.45);
      const fade = smooth((4.7 - t) / 1.25);
      light(tiles[0], 900, 690, 840, .27 * lift);
      light(tiles[3], 937, 655, 122, smooth((t - .88) / .15) * fade * (.29 + .28 * flash + smooth((1.54 - t) / .45)));
      for (const { start, end, points, ribbon, strands, ramp, core, path, length } of strokes) {
        const { head, tail, alpha } = beamState(elapsed, start, end, ribbon, smooth);
        if (!alpha) continue;
        for (const pt of points) {
          const age = head - pt.u;
          if (age < 0) break;
          const tile = tiles[pt.tile];
          const glow = smooth((pt.u - tail + .18) / .18);
          if (ribbon) {
            const strength = alpha * glow * (.22 + .12 * smooth(1 - age));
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
        if (!ribbon && paper) {
          ctx.setLineDash([Math.min(1, head) * length, length]);
          ctx.strokeStyle = start === .68 ? "#ffccaa" : "#a9dbff";
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 2.6;
          ctx.stroke(path);
          ctx.setLineDash([]);
        }
        if (!ribbon || tail >= 1) continue;
        // 沿等弧长点插值，光头移动不依赖宿主的主线程。
        const last = points.length - 1;
        const point = u => {
          const i = Math.min(last - 1, Math.floor(u * last)), f = u * last - i;
          const a = points[i], b = points[i + 1];
          return [a.x + f * (b.x - a.x), a.y + f * (b.y - a.y)];
        };
        const stop = Math.min(1, head);
        const [x, y] = point(stop);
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
          ctx.lineWidth = 4.3;
          ctx.stroke(path);
          ctx.strokeStyle = core;
          ctx.globalAlpha = alpha * .72;
          ctx.lineWidth = 1.9;
          ctx.stroke(path);
          ctx.strokeStyle = ramp;
        }
        ctx.setLineDash([]);
        light(tiles[3], x, y, 34, alpha * smooth((1.24 - head) / .24));
      }
      const glow = smooth((3.04 - t) / .92);
      const waiting = smooth((elapsed - t) * 2) * glow;
      for (const { start, duration, points, bloom } of pens) {
        const u = (elapsed - start) / duration;
        if (u <= 0 || !fade) continue;
        const p = smooth(u);
        if (glow) {
          ctx.globalAlpha = glow * smooth((p - .26) / .74) * (paper ? .32 : .7);
          ctx.drawImage(bloom, 190, -24, 1360, 1200);
        }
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
    draw.guide = (bitmap, elapsed) => {
      if (complete) return bitmap.close();
      guide = bitmap;
      arrived = elapsed;
    };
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
        painter = lightPainter(data.canvas, data.config, beamState, smooth, data.paper);
        requestAnimationFrame(tick);
        if (!data.baseUrl) return;
        // 解码和边缘提取不能占用绘制时钟，结果直接送回此线程，无需页面转发。
        try {
          const url = URL.createObjectURL(traceScript());
          let loader;
          try { loader = new Worker(url); }
          finally { URL.revokeObjectURL(url); }
          loader.onmessage = ({ data }) => {
            loader.terminate();
            if (typeof data === "string") console.warn("底图描线不可用，沿用 SVG", data);
            else painter.guide(data, Math.max(0, last));
          };
          loader.onerror = event => {
            event.preventDefault();
            loader.terminate();
            console.warn("底图描线线程失败，沿用 SVG", event.message);
          };
          loader.postMessage({ urls: [data.baseUrl] });
        } catch (error) { console.warn("无法预取底图描线，沿用 SVG", error); }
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
    const pearl = colors("dshsg-pearl", ["#a29bff", "#ffa4db", "#ffdf97", "#fff7ce", "#ffb16b", "#ff98c2", "#a1dfff"], 440, 1150, 520);
    const frost = colors("dshsg-frost", ["#b297ff", "#659bff", "#85faff", "#ddd7ff", "#a187ff", "#ffb0d1", "#78eaff"], 480, 1210, 440);

    // 光晕和粒子共用限分辨率画布。笔触层只在揭开轮廓期间重绘。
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
    const left = "512 750", right = "1318 742", wingL = "503 569", wingR = "1293 430";
    const crest = Math.min(360, x0 + 197 * w / 960);
    const reach = Math.min(120, (512 - crest) * .45);
    const beams = [
      [entry, contact, dusk, b => `M${point(0, 382 + (b > 0 && w > 1510 ? 94 : 47) * b)}
        C${point(65, 321 + b * 40)} ${crest - reach} 533 ${crest} 533
        C${crest + reach} 533 452 ${798 + b * 9} ${left}`,
        `M${left} C562 710 579 653 615 563`],
      [entry, contact, dusk, b => `M${point(960, 185 + b * 85)}
        C${point(895, 299 + b * 32)} 1402 ${811 + b * 12} ${right}`,
        `M${right} C1254 689 1220 632 1134 469`],
      [.94, 1.56, tide, b => `M${point(0, 33 + b * 17)}
        C${point(92, 93 - b * 16)} 328 ${631 + b * 36} ${wingL}`,
        `M${wingL} Q569 536 627 441`],
      [1.24, 1.75, tide, b => `M${point(960, 266 + b * 49)}
        C${point(876, 319 + b * 4)} 1493 ${480 + b * 35} ${wingR}`,
        `M${wingR} Q1180 411 1060 307`],
    ];
    const ribbons = beams.map(([start, end, color, curve], i) => {
      const group = svgNode(svg, "g");
      // SVG 提供真实弧长和降级渲染。正常播放的亮芯和两条细丝都在绘制线程。
      const beam = path(group, curve(0), 1.25, color);
      beam.setAttribute("data-beam", i);
      const strands = [beam, path(group, curve(-1), 1.4, "none"), path(group, curve(1), 1.4, "none")]
        .map(el => ({ d: el.getAttribute("d"), length: el.getTotalLength() }));
      const tint = [violet, gold, blue, white][i];
      return { group, ribbon: true, start, end, strands, points: [...sample(beam, 9, () => tint)] };
    });
    const seams = beams.map(([, start, color, , d], i) => {
      const seam = path(svg, d, 2.6, color);
      seam.setAttribute("data-seam", i);
      return { group: seam, start, end: start + .32, d, length: seam.getTotalLength(), points: [...sample(seam, 11, () => i < 2 ? gold : blue)] };
    });

    // 脸、衣褶、刘海、发饰和长发错峰起笔。在胸针显色前保留暖金和冷蓝的分界。
    const ink = svgNode(svg, "g");
    const pens = entranceLines.map(([delay, duration, width, paths], i) => {
      const group = svgNode(ink, "g");
      const lines = paths.map((d, j) => {
        const warm = i === 4 || (i + j) % 3 === 0;
        const line = path(group, d, width * .86, warm ? pearl : frost);
        return [d, warm, line.getTotalLength()];
      });
      return { group, paths: lines, width, start: contact + delay, duration };
    });
    const strokes = [...ribbons, ...seams];
    ink.dataset.sketch = "";
    parent.append(layer);
    const paper = document.createElement("canvas");
    paper.width = 1152;
    paper.height = 1080;
    paper.dataset.paper = "";
    paper.style.cssText = "position:absolute;left:222px;top:0;width:1280px;height:1200px;will-change:opacity";
    const config = { x0, y0, w, h, scale,
      groups: pens.map(({ group, ...pen }) => pen),
      strokes: strokes.map(({ group, ...stroke }) => stroke) };
    let worker, address, painter, released = false;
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
      svg.style.visibility = "";
      // 转移控制权的画布无法重新获取上下文。
      const local = canvas.cloneNode();
      canvas.replaceWith(local);
      painter = lightPainter(local, config, beamState, smooth);
      started(performance.now());
    }
    try {
      if (!canvas.transferControlToOffscreen || typeof Worker !== "function") fallback();
      else {
        const source = ["const smooth=", String(smooth), ";", String(beamState), String(tracePortrait), String(traceScript), String(lightPainter), "(", String(runLights), ")()"];
        address = URL.createObjectURL(new Blob(source, { type: "text/javascript" }));
        worker = new Worker(address);
        worker.onerror = fallback;
        worker.onmessage = ({ data }) => started(data - performance.timeOrigin);
        layer.prepend(paper);
        svg.style.visibility = "hidden";
        delete ink.dataset.sketch;
        paper.dataset.sketch = "";
        const surface = canvas.transferControlToOffscreen();
        const sketch = paper.transferControlToOffscreen();
        const src = baseUrl || base?.currentSrc || base?.src;
        worker.postMessage({ canvas: surface, paper: sketch, config, epoch,
          baseUrl: src && new URL(src, location.href).href }, [surface, sketch]);
      }
    } catch (error) { fallback(error); }
    function draw(t, elapsed, hold, start) {
      if (worker && !released && start != null) {
        released = true;
        worker.postMessage({ released: hold + 2.12 });
        fadeAt(paper, start, 920, [{ opacity: 1 }, { opacity: 0 }]);
      }
      if (worker) return;
      painter(t, elapsed);
      for (const { group, start, end, ribbon } of strokes) {
        const { head, tail, alpha } = beamState(elapsed, start, end, ribbon, smooth);
        if (!alpha && group.style.opacity === "0") continue;
        group.style.opacity = alpha;
        if (alpha) group.style.strokeDashoffset = 1 - Math.min(1, head) - tail;
      }
      if (t > 2.12 && ink.style.opacity !== "0") ink.style.opacity = smooth((3.04 - t) / .92);
      for (const { group, start, duration } of pens) {
        const u = (elapsed - start) / duration;
        if (u < 1 || group.style.strokeDashoffset !== "0") {
          group.style.opacity = smooth(u * 9);
          group.style.strokeDashoffset = 1 - smooth(u);
        }
      }
    }
    return { draw, remove() { close(); layer.remove(); } };
  }

  const events = new AbortController();
  const { signal } = events;
  let stage, frame, timer, image, base, onEnd, blink, light, boundAt;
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
    stage.dataset.renderer = "prism-3";
    document.body.append(stage);
    const trace = document.createElement("canvas");
    trace.dataset.trace = "";
    trace.style.cssText = "position:absolute;left:222px;top:0;width:1280px;height:1200px;opacity:0;will-change:opacity";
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
        // 只在取样时绘制一次闭眼补片。保留会话原表情时不另画眼睛和嘴。
        if (image && !trace.isConnected &&
            (performance.now() - boundAt >= 150 || !color.querySelector("canvas"))) {
          blink?.(1);
          color.before(trace);
          try {
            prepareTrace(trace, base, image, color.querySelector("canvas"));
          } catch (error) {
            console.warn("当前环境不支持原画描线，直接过渡至立绘", error);
            trace.dataset.trace = "fallback";
          }
        }
        // 慢会话先留在流动的勾线阶段，确保光稿接好后再显色。
        // 首次能交接时记录等待时间。主线程恰好卡在就绪前后也不会跳过细化。
        if (origin != null && trace.dataset.trace && hold == null) {
          hold = Math.max(0, elapsed - 2.12);
          start = origin + (hold + 2.12) * 1000;
          // 0.92 秒内只补上当前表情和细部，之后才显色，外沿的余光最后散去。
          if (trace.dataset.trace === "ready") {
            fadeAt(trace, start, 2600, [{ opacity: 0 }, { opacity: 1, offset: 920 / 2600 },
              { opacity: 1, offset: 1320 / 2600 }, { opacity: 0 }]);
          }
          fadeAt(color, start + 920, trace.dataset.trace === "fallback" ? 720 : 940,
            [{ opacity: 0 }, { opacity: 1 }]);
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
        if (t < 4.88) light.draw(t, elapsed, hold, start);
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
    attach(texture, expression, finish, paint) {
      if (signal.aborted || image || stage?.dataset.phase === "leaving") return;
      try {
        base = texture;
        color ??= mount();
        image = expression;
        boundAt = performance.now();
        blink = paint;
        for (const source of [base, image]) {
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

module.exports = { installEntrance, entranceLines };
