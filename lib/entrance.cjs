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
function installEntrance(early, entranceLines) {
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
    const w = 1024, h = 960;
    const trace = new OffscreenCanvas(w, h);
    const brush = trace.getContext("2d", { willReadFrequently: true });
    brush.setTransform(.8, 0, 0, .8, -222 * .8, 0);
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
    for (let y = 1; y < h - 1; y++) {
      const falloff = smooth((h - y) / 92);
      for (let p = y * w + 1, end = p + w - 2; p < end; p++) {
        if (!alpha[p]) continue;
        const outline = Math.abs(alpha[p + 1] - alpha[p - 1]) + Math.abs(alpha[p + w] - alpha[p - w]);
        const detail = Math.abs(luma[p + 1] - luma[p - 1]) + Math.abs(luma[p + w] - luma[p - w]);
        const strength = Math.max(outline * 1.4, (detail - 14) * 2.35);
        if (strength <= 0) continue;
        const warm = smooth((Math.abs(p % w - w / 2) - 160) / 155);
        const i = p * 4;
        src[i] = 164 + 91 * warm;
        src[i + 1] = 216;
        src[i + 2] = 255 - 72 * warm;
        src[i + 3] = Math.min(255, strength) * falloff * alpha[p] / 255;
      }
    }
    brush.putImageData(pixels, 0, 0);
    // 既有的描线与同源柔光共用位置，缩小后再模糊，仅生成一次。
    const halo = new OffscreenCanvas(w / 4, h / 4);
    const glow = halo.getContext("2d");
    glow.filter = "blur(2px) brightness(1.18)";
    glow.drawImage(trace, 0, 0, halo.width, halo.height);
    brush.globalCompositeOperation = "destination-over";
    brush.drawImage(halo, 0, 0, w, h);
    brush.globalAlpha = .6;
    brush.drawImage(halo, 0, 0, w, h);
    const result = trace.transferToImageBitmap();
    self.postMessage(result, [result]);
  }

  function prepareTrace(trace, base, image, eyes) {
    // 从同一张底图、会话表情和闭眼补片截取上半身，和人物共用坐标系。
    trace.width = 1024;
    trace.height = 960;
    const url = URL.createObjectURL(new Blob(["self.onmessage=e=>(", String(tracePortrait),
      ")(e).catch(err=>self.postMessage(String(err)))"], { type: "text/javascript" }));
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

  function drawEntranceLight(parent) {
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
    const dusk = colors("dshsg-dusk", ["#5283ff", "#f799ff", "#c7f4ff", "#ffcf9c", "#ea98ff", "#ffe2ac"], x0, x0 + w);
    const tide = colors("dshsg-tide", ["#408dff", "#8efaff", "#fff4ca", "#caffdc", "#65ecff"], x0, x0 + w);
    const pearl = colors("dshsg-pearl", ["#fff3dd", "#ffddb8", "#fff4ea", "#ffcf9e", "#fff2cd"], 460, 1270, 260);
    const frost = colors("dshsg-frost", ["#87aaff", "#d5faff", "#debdff", "#92dfff", "#efeaff"], 480, 1240, 260);

    // 光晕和粒子共用一个限分辨率画布。光斑只烘焙一次，SVG 保留原生分辨率的勾线。
    const canvas = document.createElement("canvas");
    const scale = Math.min(.72, zoom, 1440 / w, 900 / h);
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    canvas.style.cssText = `position:absolute;left:${x0}px;top:${y0}px;width:${w}px;height:${h}px`;
    layer.prepend(canvas);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    ctx.globalCompositeOperation = "lighter";
    const sprite = (color, bubble = false) => {
      const tile = document.createElement("canvas");
      tile.width = tile.height = 64;
      const brush = tile.getContext("2d");
      const g = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [at, tint] of (bubble
        ? [[0, "#121c5400"], [.62, "#3453b32c"], [.79, "#84a7fc55"], [.84, "#9acfffad"], [.87, "#667dff40"], [1, "#4557ff00"]]
        : [[0, "#ffffff"], [.08, color + "ee"], [.26, color + "75"], [.57, color + "21"], [1, color + "00"]])) {
        g.addColorStop(at, tint);
      }
      brush.fillStyle = g;
      brush.fillRect(0, 0, 64, 64);
      if (bubble) {
        brush.fillStyle = "#e1f4ff";
        for (const [x, y, r] of [[17, 16, 3], [23, 12, 1.25], [48, 46, 2]]) {
          brush.beginPath(); brush.arc(x, y, r, 0, 2 * Math.PI); brush.fill();
        }
      }
      return tile;
    };
    const blue = sprite("#5c7eff"), gold = sprite("#ffc197"), violet = sprite("#c379ff");
    const white = sprite("#becfff"), bubble = sprite(null, true);
    const light = (tile, x, y, radius, alpha) => {
      if (alpha < .008) return;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(tile, x - radius, y - radius, 2 * radius, 2 * radius);
    };
    let seed = 127;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const path = (group, d, width, stroke) => svgNode(group, "path", { d, stroke,
      "stroke-width": width, pathLength: 1, "stroke-dasharray": 1 });
    // 每条路径只采样一次。勾线、光晕和飞出的碎光共享位置与点亮时刻。
    function* sample(p, distance, tint) {
      const length = p.getTotalLength(), count = Math.ceil(length / distance);
      for (let i = 0; i < count; i++) {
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
      const beam = path(group, curve(0), 7.4, color);
      beam.setAttribute("data-beam", i);
      for (const b of [-1, 1]) path(group, curve(b), 1.8, color);
      path(group, curve(0), 3.4, "#fffdf8");
      const halo = path(group, curve(0), 18, color);
      halo.setAttribute("stroke-dasharray", ".23 1");
      const tint = i > 1 ? x => x < 580 || x > 1330 ? blue : white
        : x => x < 590 ? violet : x > 1450 ? gold : blue;
      return { group, halo, start, end, points: [...sample(beam, 9, tint)] };
    });
    const seams = beams.map(([, start, color, , d], i) => {
      const seam = path(svg, d, 2.6, color);
      seam.setAttribute("data-seam", i);
      return { group: seam, start, end: start + .32, points: [...sample(seam, 11, () => i < 2 ? gold : blue)] };
    });

    // 脸、衣褶、刘海、发饰和长发错峰起笔。在胸针显色前保留暖金和冷蓝的分界。
    const ink = svgNode(svg, "g");
    const pending = [];
    const pens = entranceLines.map(([delay, duration, width, paths], i) => {
      const group = svgNode(ink, "g");
      const points = [];
      // 每层只生成一张 1/4 尺寸的柔光贴图，避免逐帧重画整个人物的光晕。
      const bloom = document.createElement("canvas");
      bloom.width = 340; bloom.height = 300;
      const brush = bloom.getContext("2d");
      brush.scale(.25, .25);
      brush.translate(-190, 24);
      for (const [j, d] of paths.entries()) {
        const warm = i === 4 || (i + j) % 3 === 0;
        const line = path(group, d, width, warm ? pearl : frost);
        // 对脱离文档的路径采样，避免每次读取长度时刷新正在动画中的 SVG 布局。
        pending.push({ line: line.cloneNode(), brush, points, tile: warm ? gold : blue });
      }
      return { group, points, bloom, start: contact + delay, duration };
    });
    // 原生 SVG 立即可画。光带飞入时分帧准备后续发丝和衣褶的粒子，避免首帧遍历整张线稿。
    function* prepareInk() {
      let count = 0;
      for (const { line, brush, points, tile } of pending) {
        for (const pt of sample(line, 18, () => tile)) {
          brush.drawImage(tile, pt.x - 24, pt.y - 24, 48, 48);
          if (rand() < .32) points.push(pt);
          if (++count % 8 === 0) yield;
        }
      }
      pending.length = 0;
    }
    const prepare = prepareInk();
    const bubbles = Array.from({ length: 26 }, (_, i) => ({
      x: 862 + (i % 2 ? 1 : -1) * (275 + rand() * 465), y: 220 + rand() * 1010,
      r: 4 + rand() ** 2 * 33, speed: 95 + rand() * 90, phase: rand() * 6,
    }));
    const strokes = [...ribbons, ...seams];
    ink.dataset.sketch = "";
    parent.append(layer);
    let lastDraw = -1;
    function draw(t, elapsed) {
      // 慢会话只剩碎光流动时不必按高刷屏的满帧率重画整层。
      if (t === 2.12 && elapsed > 3.02 && elapsed - lastDraw < 1 / 32) return;
      lastDraw = elapsed;
      if (pending.length && t > 0) {
        const deadline = performance.now() + 1;
        while (!prepare.next().done && performance.now() < deadline) {}
      }
      ctx.clearRect(x0, y0, w + 2, h + 2);
      const flash = smooth((t - 2.04) / .86) * smooth((3.58 - t) / .85);
      const lift = smooth((elapsed - 1.84) / 1.22) * smooth((4.88 - t) / 1.45);
      const fade = smooth((4.35 - t) / 1.38);
      const sketch = smooth((2.84 - t) / .78);
      light(blue, 900, 690, 840, .27 * lift);
      light(white, 937, 655, 122, smooth((t - .88) / .15) * fade * (.29 + .28 * flash + smooth((1.54 - t) / .45)));
      for (const { group, start, end, points, halo } of strokes) {
        // 等待会话只暂停显色，不能把最后一束光悬在屏幕中央。
        const u = Math.max(0, (elapsed - start) / (end - start));
        const p = end === contact && u < 1 ? u + .31 * u * (1 - u) : u;
        // 光尾沿原路径收进接点，留在发梢的碎光再慢慢消散。
        const tail = halo ? smooth((elapsed - end) / .76) : 0;
        const linger = halo ? .92 : start === contact ? 1.22 : .95;
        const a = smooth(p * 9) * smooth((end + linger - elapsed) / .83);
        if (!a && group.style.opacity === "0") continue;
        group.style.opacity = a;
        if (!a) continue;
        group.style.strokeDashoffset = 1 - Math.min(1, p) - tail;
        if (halo && halo.style.opacity !== "0") {
          halo.style.strokeDashoffset = .23 - Math.min(p, .23);
          halo.style.opacity = .72 * smooth((.69 - p) / .47);
        }
        for (const pt of points) {
          const age = p - pt.u;
          if (age < 0) break;
          const glow = smooth((pt.u - tail + .23) / .23);
          light(pt.tile, pt.x, pt.y, 39, a * glow * (.16 + .23 * smooth((.88 - age) / .8)));
          if (age < 1.45) light(pt.tile, pt.x + pt.dx * age * .36, pt.y + pt.dy * age * .43, pt.size, a * (1 - age / 1.45));
        }
      }
      ink.style.opacity = sketch;
      for (const { group, start, duration, points, bloom } of pens) {
        const u = (t - start) / duration;
        const p = smooth(u);
        if (u < 1 || group.style.strokeDashoffset !== "0") {
          group.style.opacity = smooth(u * 9);
          group.style.strokeDashoffset = 1 - p;
        }
        if (u <= 0 || !fade) continue;
        if (sketch) {
          ctx.globalAlpha = sketch * smooth((p - .26) / .74) * (.36 + .16 * flash);
          ctx.drawImage(bloom, 190, -24, 1360, 1200);
        }
        for (const pt of points) {
          if (pt.u > p) continue;
          const { x, y, tile, size, phase } = pt;
          const flare = smooth((.15 - p + pt.u) * 7) * (1 - p);
          const shine = .5 + .5 * Math.cos(phase + 5 * elapsed);
          if (flare) light(tile, x, y, 21, .54 * flare);
          if (flash && size > 7) light(white, x, y, 77, flash * shine * .21);
          if (flash && y < 170) light(white, x, y, 49, flash * .26);
          const age = t - start - pt.u * duration;
          if (age > 0 && age < 2.4) {
            const drift = age / 2.4;
            light(tile, x + pt.dx * drift, y + pt.dy * drift, size + 3, shine * (1 - drift * drift) * fade);
          }
        }
      }
      if (lift) for (const b of bubbles) {
        light(bubble, b.x + 28 * Math.sin(b.phase + elapsed * 1.7), b.y - (elapsed - 2.1) * b.speed, b.r, lift * .82);
      }
    }
    return { draw, layer };
  }

  const events = new AbortController();
  const { signal } = events;
  let stage, frame, timer, image, base, onEnd, blink, light, boundAt;
  function stop() {
    if (signal.aborted) return;
    events.abort();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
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
    actor.style.cssText = "position:absolute;top:0;left:0;width:1724px;height:3105px;transform-origin:0 0;visibility:hidden";
    color.style.cssText = "position:absolute;inset:0;opacity:0";
    stage.append(edgeLight, actor);
    actor.append(color);

    stage.style.opacity = "1";
    stage.dataset.phase = "drawing";
    document.body.append(stage);
    const trace = document.createElement("canvas");
    trace.dataset.trace = "";
    trace.style.cssText = "position:absolute;left:222px;top:0;width:1280px;height:1200px;opacity:0;will-change:opacity";
    let previous, t = 0, elapsed = 0, resize = true;
    window.addEventListener("resize", () => { resize = true; }, { signal });
    function draw(time) {
      if (signal.aborted) return;
      try {
        const step = Math.min(64, time - (previous ?? time)) / 1000;
        previous = time;
        elapsed += step;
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
        t = trace.dataset.trace ? t + step : Math.min(2.12, t + step);
        if (t >= 5.72 || (image && !image.isConnected)) return stop();
        if (resize && t < 4.88) {
          light?.layer.remove();
          light = drawEntranceLight(actor);
        }
        if (resize || t >= 3.72) {
          const zoom = Math.min(innerHeight / 1070, innerWidth / 1170);
          let scale = zoom, x = innerWidth / 2 - 862 * zoom, y = (innerHeight - 1070 * zoom) * .36;
          if (t >= 3.72) {
            // object-fit:contain 先在图片盒内贴底，再随用户设置及会话列一起移动。
            const rect = image.getBoundingClientRect();
            const end = Math.min(rect.width / 1724, rect.height / 3105);
            if (!end) return stop();
            const left = image.dataset.flipped === "true" ? rect.left : rect.right - end * 1724;
            const u = smooth((t - 3.72) / 1.42);
            scale += (end - scale) * u;
            x += (left - x) * u;
            y += (rect.bottom - end * 3105 - y) * u;
          }
          actor.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
          resize = false;
        }

        if (t < 4.88) light.draw(t, elapsed);
        else if (light) {
          light.layer.remove();
          light = null;
        }
        // 真实描线在人物后面。原色逐渐盖过内部线条，外沿的余光稍晚散去。
        if (trace.dataset.trace === "ready") {
          trace.style.opacity = smooth((t - 2.12) / .6) * smooth((4.72 - t) / 1.28);
        }
        // 即使没有后台描线，也绝不把近似的手绘稿叠到原色上。
        if (t >= 2.84) color.style.opacity = smooth((t - 2.84) / (trace.dataset.trace === "fallback" ? .72 : 1.14));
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
    frame = requestAnimationFrame(draw);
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
        color ??= mount();
        base = texture;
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
