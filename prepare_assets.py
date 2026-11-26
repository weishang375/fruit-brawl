# -*- coding: utf-8 -*-
"""
《水果大乱斗》素材预处理脚本
================================================
用途：把 AI 生成的「白底」素材图批量转成「透明底 PNG」，供游戏直接使用。

用法：
    python tools/prepare_assets.py                 # 从默认目录读取原图
    python tools/prepare_assets.py --src D:/图片   # 指定原图目录

替换素材：
    1. 用新的 AI 图覆盖 assets_raw/ 下的同名文件（或改下面的 FILES 映射）；
    2. 重跑本脚本，assets/ 会被重新生成；
    3. 游戏里 js/config.js 的 ASSETS 路径保持不变，无需改代码。

依赖：pip install Pillow numpy opencv-python-headless
"""

import argparse
import shutil
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
ASSETS = PROJECT / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

# 原图文件名 -> 输出文件名 / 处理参数
FILES = {
    "水果大乱斗游戏素材生成 (1).png": ("char-banana.png", "sprite"),
    "水果大乱斗游戏素材生成 (2).png": ("char-apple.png", "sprite"),
    "水果大乱斗游戏素材生成 (3).png": ("char-mango.png", "sprite"),
    "水果大乱斗游戏素材生成 (4).png": ("bg-board.png", "raw"),
    "水果大乱斗游戏素材生成 (5).png": ("fx-slash.png", "sprite"),
    "水果大乱斗游戏素材生成 (6).png": ("ui-elements.png", "ui"),
    "水果大乱斗游戏素材生成.png": ("ui-title.png", "title"),
}

# UI 图 (6) 内三个元素的裁剪区域（相对宽高的比例）：绿按钮 / 血条 / 橙按钮
UI_CROPS = {
    "ui-btn-start.png": (0.10, 0.17, 0.90, 0.45),
    "ui-hpbar.png": (0.10, 0.45, 0.90, 0.57),
    "ui-btn-restart.png": (0.10, 0.59, 0.90, 0.88),
}


def read_rgb(path):
    """用 PIL 读取（支持中文路径），转成 OpenCV 的 BGR ndarray。"""
    with Image.open(path) as im:
        return cv2.cvtColor(np.array(im.convert("RGB")), cv2.COLOR_RGB2BGR)


def rgba_from_white_bg(bgr, white_thresh=205, chroma=24, kill_bottom=0.925):
    """
    去掉与画面边缘相连的白色背景，同时保留被黑色描边包住的「内部白色」（如眼白）。

    做法：找出所有近白像素 -> 连通域标记 -> 只把「碰到画面边缘」的连通域置为透明。
    再对紧邻透明区的浅色描边做一点羽化，避免留下白边。
    """
    h, w = bgr.shape[:2]
    ch = bgr.astype(np.int16)
    mn = ch.min(axis=2)
    mx = ch.max(axis=2)
    near_white = ((mn >= white_thresh) & ((mx - mn) <= chroma)).astype(np.uint8)

    count, labels, stats, _ = cv2.connectedComponentsWithStats(near_white, connectivity=4)
    is_bg = np.zeros(count, dtype=bool)
    for i in range(1, count):
        x, y, cw, chh, _ = stats[i]
        if x == 0 or y == 0 or x + cw == w or y + chh == h:
            is_bg[i] = True
    bg = is_bg[labels]

    # 羽化：透明区外一圈的浅色像素按「白度」渐隐
    ring = cv2.dilate(bg.astype(np.uint8), np.ones((5, 5), np.uint8), iterations=1).astype(bool)
    whiteness = np.clip((mn - 205) / 50.0, 0.0, 1.0)
    soft = (255 * (1.0 - whiteness)).astype(np.uint8)
    alpha = np.where(bg, 0, np.where(ring & (whiteness > 0.55), soft, 255)).astype(np.uint8)

    # 去掉右下角「豆包 AI 生成」水印所在的底部条带（角色脚底不在此区域）
    if kill_bottom:
        alpha[int(h * kill_bottom):, :] = 0

    rgba = cv2.cvtColor(bgr, cv2.COLOR_BGR2BGRA)
    rgba[:, :, 3] = alpha
    return rgba


def trim_and_scale(rgba, max_size=512, pad_ratio=0.02):
    """按非透明内容裁到最小外接矩形，四周留一点空隙，再等比缩放到 max_size。"""
    a = rgba[:, :, 3]
    ys, xs = np.where(a > 8)
    if len(xs) == 0:
        return rgba
    x0, x1 = xs.min(), xs.max() + 1
    y0, y1 = ys.min(), ys.max() + 1
    pad = int(max(x1 - x0, y1 - y0) * pad_ratio)
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1, y1 = min(rgba.shape[1], x1 + pad), min(rgba.shape[0], y1 + pad)
    cropped = rgba[y0:y1, x0:x1]

    h, w = cropped.shape[:2]
    scale = min(1.0, max_size / max(h, w))
    if scale < 1.0:
        cropped = cv2.resize(cropped, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)
    return cropped


def save_rgba(rgba, name):
    rgb = cv2.cvtColor(rgba, cv2.COLOR_BGRA2RGBA)
    out = ASSETS / name
    Image.fromarray(rgb, "RGBA").save(out, optimize=True)
    print(f"  -> {name:24s} {rgb.shape[1]}x{rgb.shape[0]}  {out.stat().st_size // 1024} KB")


def process_sprite(src, name):
    save_rgba(trim_and_scale(rgba_from_white_bg(read_rgb(src))), name)


def process_ui(src):
    bgr = read_rgb(src)
    h, w = bgr.shape[:2]
    for name, (x0, y0, x1, y1) in UI_CROPS.items():
        patch = bgr[int(h * y0):int(h * y1), int(w * x0):int(w * x1)]
        rgba = rgba_from_white_bg(patch, kill_bottom=0)  # 该局部图不含水印
        save_rgba(trim_and_scale(rgba, max_size=640, pad_ratio=0.01), name)


def process_title(src):
    """海报顶部是标题区，裁成一条横幅（保留奶油色底，与页面背景一致）。"""
    bgr = read_rgb(src)
    h, w = bgr.shape[:2]
    banner = bgr[:int(h * 0.37), :, :]
    # 缩到宽 1080
    scale = 1080 / w
    banner = cv2.resize(banner, (1080, round(banner.shape[0] * scale)), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(banner, cv2.COLOR_BGR2RGB)
    out = ASSETS / "ui-title.png"
    Image.fromarray(rgb).save(out, optimize=True)
    print(f"  -> {'ui-title.png':24s} {rgb.shape[1]}x{rgb.shape[0]}  {out.stat().st_size // 1024} KB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=str(PROJECT.parent),
                    help="原图所在目录（默认：项目上一级目录，即工作文件夹）")
    args = ap.parse_args()
    src_dir = Path(args.src)
    print(f"原图目录: {src_dir}")
    print(f"输出目录: {ASSETS}\n")

    missing = []
    for filename, (out_name, kind) in FILES.items():
        src = src_dir / filename
        if not src.exists():
            missing.append(filename)
            continue
        print(f"[处理] {filename}")
        if kind == "sprite":
            process_sprite(src, out_name)
        elif kind == "ui":
            process_ui(src)
            shutil.copyfile(src, ASSETS / out_name)  # 同时保留整张 UI 原图备查
        elif kind == "title":
            process_title(src)
        elif kind == "raw":
            shutil.copyfile(src, ASSETS / out_name)  # 案板参考图：原样保留，默认不启用
            print(f"  -> {out_name:24s} (原图保留)")

    if missing:
        print("\n[提示] 以下原图未找到，已跳过（游戏会自动使用程序化绘制的兜底素材）：")
        for m in missing:
            print("   -", m)
    print("\n完成。若替换了 AI 图，刷新浏览器即可看到新素材。")


if __name__ == "__main__":
    main()
