// 汐立绘包（Rafistev / ZipZipPipe / 上善无形）的手工 SVG 描线，CC BY-NC-SA 4.0，见 ASSETS-LICENSE.md。
// 以光线抵达发梢为零时刻。每组依次指定延时、描线秒数、宽度、路径和可选的入射光序号。
const entranceLines = [
  // 主轮廓，从下颌、鬓发和胸针向两边展开。
  [.27, .78, 2.65, [
    "M891 575C867 571 835 561 807 551Q788 544 773 525M752 488L732 461",
    "M891 575Q897 576 906 569C940 543 970 512 979 497M986 488L998 463",
    "M795 174C772 140 741 163 715 198M615 410Q612 484 658 516",
    "M795 174C835 102 1032 176 1067 365C1078 436 1041 487 975 498",
    "M934 636Q936 634 939 636L957 652Q959 654 957 657L942 677Q940 680 937 677L916 661Q913 659 915 656Z",
    "M925 642C900 633 853 628 850 646Q849 660 868 677C868 703 876 711 886 700L926 669",
    "M950 643C987 629 1016 629 1013 651C1003 682 1019 700 999 696L949 670",
  ]],
  // 耳翼和颈饰，保留羽尖之间的间隙。
  [.41, .94, 2.22, [
    "M857 567L859 585M959 521L956 567M956 575L955 587",
    "M848 635Q842 600 845 581Q851 579 854 587Q868 579 873 594Q883 585 888 596Q903 581 907 600Q917 592 922 605Q911 627 914 639",
    "M955 591Q948 586 946 606Q938 595 934 608L949 635M957 588Q970 579 968 598L963 638",
    "M902 688L893 744C914 743 931 755 947 764L934 675M953 674L1015 760Q1025 745 1041 736L984 690",
    "M503 569C521 579 556 579 583 565Q578 580 615 562Q609 579 639 551Q638 573 663 540Q668 561 681 525",
    "M1293 430Q1267 451 1218 453Q1234 468 1180 461Q1191 478 1145 465Q1159 485 1112 459Q1107 475 1089 448Q1082 464 1070 438",
    "M603 470Q591 446 600 421M1054 198Q1096 239 1112 288M1130 337L1153 367",
    "M1102 325Q1147 346 1144 329C1142 253 1131 268 1100 308M1093 310Q1051 282 1052 303L1067 349Q1074 365 1093 325",
    "M1085 338L1091 359L1098 326M1093 310Q1106 304 1101 325L1093 326Z",
  ]],
  // 刘海和侧发。发尖用连续曲线回锋，不描阴影边界。
  [.53, 1.02, 2.1, [
    "M795 174C765 157 694 274 717 378Q722 405 747 420Q724 387 744 312",
    "M790 180C750 222 720 350 799 405L790 378Q820 411 812 426",
    "M795 174C766 238 792 358 880 396Q855 400 833 391Q836 406 812 426",
    "M799 176C844 180 894 321 866 388M855 376Q856 360 854 324",
    "M860 253Q904 321 978 363C953 232 858 148 800 174",
    "M978 363Q991 430 945 443Q969 447 993 418Q978 469 950 463C1018 481 1096 350 970 247",
    "M957 493C995 509 1044 457 1056 391",
    "M766 184C706 202 650 439 751 487Q726 487 710 480Q740 507 776 485Q769 504 739 498Q768 528 786 506C776 534 715 525 675 484",
    "M720 514Q727 540 788 553Q801 556 806 551M657 484Q659 503 671 514",
    "M630 333C602 395 590 416 546 410Q579 438 626 401",
    "M649 309Q620 374 628 442Q635 394 646 360C632 490 654 529 679 510",
  ]],
  // 头巾弧线与裙褶分层，避免细线和外缘重描。
  [.42, 1.02, 2.4, [
    "M629 333Q609 324 621 282L631 278Q623 267 640 222L651 218Q644 198 671 163L678 166Q687 136 703 144Q702 124 735 109L745 113Q766 89 785 86L793 102L801 88L812 85L814 75L829 78Q851 61 879 70",
    "M879 70L878 82Q908 77 906 94L917 91L925 79Q958 87 975 106L969 118L980 126Q990 106 1025 152L1019 163L1035 162Q1049 176 1054 198L1048 201L1059 208Q1071 222 1071 245L1062 252L1072 261L1076 288L1051 295",
    "M630 333C711 86 938 56 1023 236Q1041 266 1052 302",
    "M775 149Q788 152 794 162C811 122 896 123 957 182",
    "M799 91C809 24 720 -28 629 54C560 115 525 222 638 193C554 200 597 73 681 48C738 30 791 54 792 99",
    "M733 111Q747 127 751 158M793 102L796 132M829 78L833 121M878 82L871 119M917 92L910 129M969 118L947 146",
    "M650 220L678 232M678 166L707 192M702 145L725 179M1019 163L987 180M1049 201L1015 219M1062 251L1036 261",
  ]],
  // 后发的两条外轮廓分别绕过肩膀与袖口，内侧只留几组长弧。
  [.14, 1.39, 2.35, [
    "M512 750Q468 787 451 812Q431 841 451 874C397 860 388 784 455 775C364 757 344 925 508 887C578 868 625 751 637 690",
    "M632 570C607 706 504 785 504 860Q535 855 576 814M663 540C625 639 572 784 526 846",
    "M659 800C579 906 311 938 296 1048Q290 1103 374 1112M410 965C359 991 314 1066 391 1081",
    "M609 870C567 922 396 933 471 1050Q515 1113 558 1085Q575 1130 475 1122",
    "M532 934C505 983 469 1015 471 1050M505 1140Q532 1135 551 1117",
    "M493 935C412 956 363 997 391 1082Q416 1150 505 1140M377 1111Q307 1157 293 1203",
    "M1318 742C1365 826 1276 833 1243 818Q1309 810 1304 764Q1301 730 1241 693",
    "M1096 459C1157 576 1327 706 1211 856M1114 526C1171 605 1243 698 1214 782",
    "M1250 824C1331 949 1393 954 1433 1024Q1465 1083 1394 1122M1364 964Q1438 1024 1363 1105",
    "M1248 821C1309 929 1300 1013 1163 1039Q1229 995 1234 896",
    "M1325 930C1381 1000 1413 1051 1355 1099M1292 962C1385 1088 1233 1194 1171 1149",
    "M1326 1067Q1391 1156 1464 1119Q1512 1091 1471 1059C1525 1077 1487 1160 1409 1145",
  ]],
  // 女仆裙的外形、袖口和围裙。
  [.71, 1.1, 2.2, [
    "M734 572Q677 534 667 597Q651 585 654 641L660 642L654 654Q636 648 638 685Q639 718 648 706L649 720Q636 711 646 753Q650 765 657 762L663 782",
    "M734 619Q695 608 678 683Q674 720 684 767M677 779L728 701",
    "M753 580Q718 557 736 606Q747 586 743 639Q724 650 747 655Q738 672 729 652Q719 670 741 678Q724 674 734 699Q719 697 740 714Q729 732 744 757L758 761Q767 774 758 782Q763 827 781 817Q787 856 811 863Q827 865 832 898Q848 909 850 940",
    "M1091 614Q1120 583 1136 634Q1146 626 1153 672Q1168 677 1158 724Q1168 730 1148 781L1145 792",
    "M1080 724Q1100 755 1145 778M1160 741L1173 786M683 791Q616 882 646 912Q673 941 718 943",
    "M1183 806L1216 862Q1245 904 1172 951M817 723L816 793M846 687C845 765 826 889 894 916",
    "M845 765Q869 744 893 744M945 750Q977 760 1011 755M1020 754L1026 752C1108 731 1193 817 1162 886Q1143 921 1103 929Q999 900 894 916",
    "M719 944Q721 914 742 914Q754 920 766 896Q791 920 809 887Q839 908 853 948",
    "M727 942Q718 957 730 962Q725 969 753 1019L795 1101Q784 1130 802 1150L815 1200",
    "M852 948Q868 1000 888 1033L896 1058Q927 1101 947 1200M1103 929Q1076 998 1067 1054L1052 1121Q1037 1151 1038 1200",
    "M1130 927Q1161 927 1171 950Q1186 958 1168 970L1158 1026L1166 1065L1148 1194",
    "M916 917L914 1028M1081 925L1054 1051M889 1034Q960 1020 1068 1057M920 1099Q999 1095 1054 1114",
    "M752 1020Q718 999 658 993Q647 1028 661 1076Q636 1114 641 1162Q712 1166 781 1094",
  ]],
  // 贴近面颊的卷发和肩上的两簇发梢。
  [.62, 1.06, 1.95, [
    "M647 437C650 553 869 567 838 623Q828 668 785 676Q764 674 762 646Q776 685 810 656C825 619 711 558 677 508",
    "M841 613C854 663 805 741 760 677Q791 750 837 682Q812 737 775 716Q814 759 845 671",
    "M1062 447C1044 532 1021 609 1054 645Q1087 678 1106 645Q1097 681 1067 661Q1079 713 1031 707Q1061 722 1073 699Q1090 700 1075 724Q1101 723 1082 690",
    "M1063 468C1078 545 1038 612 1054 645M1072 473Q1101 683 1053 630",
    "M1050 488Q1033 565 948 568Q994 601 1041 540M733 526Q750 530 776 543",
  ]],
  // 后补的细线沿主线走向收笔。
  [1.02, .86, 1.42, [
    "M755 229Q739 293 752 341M795 232Q793 318 846 371",
    "M807 168Q873 150 920 221M961 274Q1008 340 996 383",
    "M694 309Q654 403 699 459M667 312C651 373 676 466 707 478",
    "M651 328Q670 241 713 207M911 148Q967 167 1004 221M588 186C563 150 610 56 699 28",
    "M506 569Q591 553 642 503M1072 397Q1095 425 1152 418Q1225 448 1290 431",
    "M1093 320Q1073 304 1064 322Q1074 334 1093 321M1103 316Q1136 294 1136 312Q1134 327 1102 321",
    "M740 549Q827 584 820 636M1008 561Q1038 537 1042 514M578 816Q511 901 439 878M1175 609Q1212 666 1225 717",
    "M857 644Q878 630 919 651M956 650Q992 633 1004 643M919 660L935 640L953 654L941 672Z",
    "M907 699L898 738Q918 739 940 752M974 691L1030 735L1016 752",
    "M662 799Q654 772 682 787Q713 747 710 793Q699 796 683 791Q671 803 662 799ZM684 793L667 823M686 792L696 815",
    "M1167 782L1181 794L1195 791L1192 804L1180 799L1170 805ZM1181 800L1184 825M1184 800L1199 825",
    "M874 750Q839 839 898 912M904 750Q879 811 905 910M930 756Q971 832 937 911",
    "M974 756Q1024 815 992 910M1029 759Q1075 823 1034 911M1084 754Q1151 829 1081 919",
    "M991 770a9 9 0 1 0 18 0a9 9 0 1 0-18 0M1012 811a11 11 0 1 0 22 0a11 11 0 1 0-22 0M1015 880a10 10 0 1 0 20 0a10 10 0 1 0-20 0",
    "M925 946a12 12 0 1 0 24 0a12 12 0 1 0-24 0M1041 960a12 12 0 1 0 24 0a12 12 0 1 0-24 0M923 1005a12 12 0 1 0 24 0a12 12 0 1 0-24 0M1032 1021a12 12 0 1 0 24 0a12 12 0 1 0-24 0",
    "M691 896Q723 918 755 898M1204 880Q1174 916 1141 924M836 981Q854 1004 876 1034M1156 962Q1087 1005 1066 1060",
  ]],
  // 后发由耳翼下垂到背后，穿过袖口高度的发束在衣服边缘断开。
  [.67, 1.17, 1.68, [
    "M681 525Q683 543 701 559",
    "M633 662Q602 749 572 792",
    "M463 807Q447 841 484 860",
    "M403 814Q401 878 463 885M561 858Q598 832 632 776",
    "M465 962C385 1001 388 1118 495 1134",
    "M592 905Q559 937 514 976M582 926Q543 967 530 973",
    "M630 905C598 987 564 1042 516 1070M673 931Q630 1033 585 1072",
    "M438 993Q401 1064 463 1108M310 1051Q311 1092 363 1102",
    "M538 1145Q518 1161 510 1196M445 1156Q404 1173 384 1199",
    "M807 563Q826 587 838 590",
    "M972 582Q986 606 994 624M1027 574Q1017 600 1025 625",
    "M1082 493Q1098 547 1110 601M1116 561Q1150 625 1175 714",
    "M1149 588Q1204 681 1195 774M1223 643Q1239 663 1248 682",
    "M1255 716Q1271 765 1254 801M1280 817Q1314 808 1314 769",
    "M1306 748Q1295 716 1267 699M1240 841Q1310 994 1185 1027",
    "M1248 925Q1243 959 1221 983M1251 1005C1284 1074 1235 1136 1190 1143",
    "M1288 990Q1324 1078 1292 1100M1317 979Q1345 1030 1337 1063",
    "M1412 1117Q1444 1108 1450 1077",
    "M1352 1120Q1410 1163 1431 1195M1330 1130L1378 1200",
  ]],
  // 每束光抵达的那一笔直接留在成稿中。两个外端控制点与入射曲线共切线。
  [0, .40, 2.35, ["M512 750C552 719 597 660 625 564"], 0],
  [0, .53, 2.35, ["M1318 742C1290 719 1208 622 1134 469"], 1],
  [.88, .29, 2.22, ["M503 569Q560 541 618 453"], 2],
  [1.07, .33, 2.22, ["M1293 430Q1180 404 1107 332"], 3],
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

  // 表情只选择内置的笔形。眉眼随会话变化，发丝和脸型始终沿用同一套曲线。
  const lids = "M733 457Q767 408 811 431M889 408Q927 357 977 389";
  const nose = "M839 456l3 4", smileLine = "M845 503Q873 509 902 483";
  function drawFace(host, file, closed) {
    const face = svgNode(host, "g", { "data-face": "", stroke: "#fff2de" });
    const pen = (d, width = 2) => {
      for (const part of d.split(/(?=M)/)) svgNode(face, "path", { d: part, "stroke-width": width });
    };
    const shy = ["cha_shy.png", "cha_pouting.png", "cha_puzzled.png", "cha_flustered.png"].includes(file);
    const narrow = ["cha_intense_disgust.png", "cha_Yandere_mock_disgust.png", "cha_sleepy.png"].includes(file);
    const shocked = file === "cha_shock.png";
    const smile = file === "cha_smile.png";
    pen(shy ? "M739 368Q747 366 754 362M874 319Q891 325 912 321"
      : narrow || file === "cha_mischievous_smile.png" ? "M739 378Q752 378 763 376M872 354Q905 342 924 330"
      : "M739 366Q747 358 753 357M874 319Q887 310 909 311", 2.6);
    pen(nose);
    if (closed || smile) {
      pen(lids, 4.5);
      pen("M733 457l-9 -2M745 442l-8 -3M760 430l-4 -6M952 378l5 -6M966 382l7 -5M975 387l3 -4");
      pen("M744 432Q772 410 803 420M888 394Q918 362 960 367", 1.45);
    } else {
      pen(narrow ? "M731 458Q762 433 811 428M889 392Q925 374 978 375"
        : "M731 453C745 414 789 388 811 434M887 398C900 361 952 336 978 381", 4);
      pen("M732 452l-8 -3M971 371l6 -5M773 466l24 -14M910 416l37 -6");
      if (shocked) {
        pen("M777 440c-5 -19 16 -25 21 -6s-16 25 -21 6ZM911 397c-5 -24 21 -33 25 -7s-21 29 -25 7Z");
        pen("M788 436l1 5M923 387l1 6", 4);
      } else if (narrow) {
        pen("M760 443Q759 456 774 465M803 430L807 449M905 386Q905 405 916 415M958 376L954 402");
        pen("M786 440l2 5M929 385l1 6", 4);
      } else {
        pen("M764 415Q752 445 776 462M805 425Q811 434 806 449M908 370Q899 387 913 411M952 357Q965 390 946 409");
        if (file === "cha_greedy.png") {
          pen("M781 421l7 9 10 1 -8 7 -1 10 -7 -8 -10 -1 8 -7ZM923 374l7 8 11 1 -8 7 -1 11 -7 -9 -10 -1 8 -7Z");
        } else {
          pen("M785 430l3 8M929 386l2 8", 5);
          pen("M774 421l2 1M919 372l2 1", 4);
        }
      }
    }
    if (smile || file === "cha_confident.png") pen(smileLine, 2.6);
    else if (file === "cha_pouting.png") pen("M856 495q4 6 8 -1M868 493q7 1 8 -5", 2.6);
    else if (shocked) pen("M846 516C833 466 894 457 910 506C925 550 859 562 846 516Z");
    else if (["cha_surprised.png", "cha_buffering.png", "cha_puzzled.png", "cha_sleepy.png"].includes(file)) {
      pen("M858 506C851 489 884 483 885 500Q881 511 858 506Z");
    } else if (file === "cha_flustered.png" || file === "cha_intense_disgust.png") {
      pen("M851 514C840 491 892 463 902 500Q870 503 851 514Z");
    } else {
      pen("M842 500Q869 489 899 482C910 482 906 513 889 522Q856 536 842 500Z", 2.3);
      pen("M848 509Q851 501 862 498L898 484", 1.45);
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
    const joins = entranceLines.filter(row => row[4] != null).sort((a, b) => a[4] - b[4]);
    const [left, right, wingL, wingR] = joins.map(([, , , [d]]) => {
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
    const strokes = beams.map(([start, color, curve], i) => {
      const end = contact + joins[i][0];
      const group = svgNode(svg, "g");
      // SVG 提供真实弧长和降级渲染。正常播放的亮芯和两条细丝都在绘制线程。
      const beam = path(group, curve(0), 1.25, color);
      beam.setAttribute("data-beam", i);
      const strands = [beam, path(group, curve(-1), 1.4, "none"), path(group, curve(1), 1.4, "none")]
        .map(el => ({ d: el.getAttribute("d"), length: el.getTotalLength() }));
      const tint = [violet, gold, blue, white][i];
      return { group, ribbon: true, start, end, strands, points: [...sample(beam, 9, () => tint)] };
    });
    // 脸、衣褶、刘海、发饰和长发错峰起笔。在胸针显色前保留暖金和冷蓝的分界。
    const ink = svgNode(svg, "g", { "data-ink": "" });
    const pens = [];
    const metric = svgNode(null, "path");
    for (const [i, [delay, span, width, paths, beam]] of entranceLines.entries()) {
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
      rest: [...lids.split(/(?=M)/), nose, smileLine].map((d, i) => {
        metric.setAttribute("d", d);
        return { d, length: metric.getTotalLength(), width: i < 2 ? 4.5 : 2.6 };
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
    attach(texture, expression, finish, paint, file) {
      if (signal.aborted || image || stage?.dataset.phase === "leaving") return;
      try {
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

module.exports = { installEntrance, entranceLines };
