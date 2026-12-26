"""把 Gemini 畫的 7 張裝備格子圖（洋紅底）切成 48×48 圖示，拼成 assets/gear/icons.png。
用法：python3 tools/gear_icons.py（讀 assets/gear/gemini/gear-1..7.png）"""
import json
import numpy as np
from PIL import Image

SHEETS = [
    (4, 3, 'peachwood coinsword bronze zhaoyao ruyi kusanagi vajra yata qiankun mjolnir gungnir xuanyuan'),
    (3, 3, 'pingan incense jadepei bell peach goldbell aegis hagoromo nuwa'),
    (3, 3, 'boneknife coffinnail soulscythe lantern tsuchigumo kitsunebi muramasa tyrfing chiyou'),
    (4, 3, 'blackcat paperman skullbeads wara monkeypaw faust dracula pandora gloryhand solomon'),
    (3, 3, 'ex_guangong ex_yuelao ex_yukionna ex_brigid ex_tudigong ex_hermes ex_dagda ex_hanako ex_anubis'),
    (3, 3, 'ex_hachi ex_medusa ex_horusshadow ex_redgirl ex_wukong ex_houyi ex_mazu ex_yama ex_kuchisake'),
    (4, 2, 'daopao huxinjing yemingzhu shroud mummywrap wolfpelt hopediamond'),
]
# 第三批角色的專屬兵器（另外一張圖，檔名 gear-b3.png）
SHEETS.append((3, 2, 'ex_change ex_odin ex_tigergranny ex_cthulhu ex_bloodymary', 'b3'))
# 2026-12-26 新增的 16 件衣甲・飾品・法寶（gear-8 神器、gear-9 邪物）
SHEETS.append((4, 2, 'rattan magatama dingfeng achilles jingping brisingamen goldmail grail', '8'))
SHEETS.append((4, 2, 'voodoo jiangshi tarot soulbanner headless fangs reaper deadbook', '9'))
# 第四批角色的專屬兵器（gear-b4a 神族、gear-b4b 魔族，最後兩格空）
SHEETS.append((4, 3, 'ex_caishen ex_zeus ex_athena ex_apollo ex_poseidon ex_guanyin ex_ra ex_isis ex_quetzal ex_maui', 'b4a'))
SHEETS.append((4, 3, 'ex_lucifer ex_beelzebub ex_cerberus ex_lilith ex_loki ex_daji ex_babayaga ex_mosinaa ex_kappa ex_llorona', 'b4b'))
S, COLS = 48, 8


def key_out(a):
    r, g, b = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int)
    # 洋紅：紅藍都高、綠低；邊緣混到洋紅的半透明
    mag = (r - g > 90) & (b - g > 90) & (abs(r - b) < 90)
    alpha = np.where(mag, 0, 255).astype(np.uint8)
    return np.dstack([a[..., :3], alpha])


ids, tiles = [], []
for n, (cols, rows, names, *f) in enumerate(SHEETS, 1):
    im = np.array(Image.open(f'assets/gear/gemini/gear-{f[0] if f else n}.png').convert('RGB'))
    h, w = im.shape[:2]
    rgba = key_out(im)
    for k, name in enumerate(names.split()):
        cx, cy = k % cols, k // cols
        cell = rgba[cy * h // rows:(cy + 1) * h // rows, cx * w // cols:(cx + 1) * w // cols]
        ys, xs = np.nonzero(cell[..., 3] > 0)
        cell = cell[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        side = max(cell.shape[:2])
        sq = np.zeros((side, side, 4), np.uint8)
        oy, ox = (side - cell.shape[0]) // 2, (side - cell.shape[1]) // 2
        sq[oy:oy + cell.shape[0], ox:ox + cell.shape[1]] = cell
        t = Image.fromarray(sq).resize((S - 4, S - 4), Image.LANCZOS)
        a = np.array(t); a[..., 3] = np.where(a[..., 3] > 110, 255, 0)  # 像素圖：透明只留全有全無
        pad = Image.new('RGBA', (S, S)); pad.paste(Image.fromarray(a), (2, 2))
        ids.append(name); tiles.append(pad)

atlas = Image.new('RGBA', (COLS * S, -(-len(tiles) // COLS) * S))
for i, t in enumerate(tiles):
    atlas.paste(t, ((i % COLS) * S, (i // COLS) * S))
atlas.save('assets/gear/icons.png')
print(json.dumps({k: i for i, k in enumerate(ids)}))
