# 第三批角色 Gemini 提示詞（嫦娥、奧丁、虎姑婆、克蘇魯、血腥瑪麗）

每位角色開一個新的 Gemini 對話，先上傳風格參考圖再貼提示詞：
- 神族（兔子）參考：assets/jobs/gemini3/mazu/base.png
- 魔族（企鵝）參考：assets/jobs/gemini3/kuchisake/base.png

每位畫 3 張：base.png、skills.png（角色動作），fx.png（技能打擊特效，提示詞在 assets/skills/PROMPTS.md 的格式）。

## 角色共通前綴（base 和 skills 都貼在最前面）

```
Match the attached reference image's style exactly: chibi pixel-art character, big head about 1/3 of body, thick dark outline, flat colors with one highlight, crisp pixels, same pixel size and character height.
PURE WHITE background, no ground, no shadow, no text, no labels, no grid lines.
Layout: exactly 3 rows x 3 frames, evenly spaced, big white gaps between rows and cells. The character always faces RIGHT.
Character: {CHAR}
```

base.png 接著貼：
```
Row 1: idle breathing (3 frames). Row 2: walking (3 frames). Row 3: getting hurt, flinching back (3 frames).
```

skills.png 接著貼：
```
Row 1: {S1}. Row 2: {S2}. Row 3: {ULT}. Each row is 3 frames: wind-up, action, follow-through.
```

| id | CHAR | S1 | S2 | ULT |
|---|---|---|---|---|
| change | A cute white RABBIT goddess Chang'e (Chinese moon goddess): flowing pale lavender and white Tang-dynasty hanfu with long floating silk ribbons (pibo), hair in two high buns with a gold hairpin, holding a small glowing crescent moon. A tiny white jade rabbit with a mortar and pestle floats beside her. | 月光清輝: raising the crescent moon and shooting a pale silver moonbeam forward | 玉兔搗藥: the jade rabbit pounding medicine in its mortar, green healing sparkles | 奔月: floating up into the air toward a big full moon, silk ribbons flying |
| odin | A cute grey-white RABBIT god Odin (Norse All-Father): wears a black eyepatch over one eye, wide-brimmed grey wanderer hat, long dark blue cloak, long white beard, holding a tall spear. Two small black ravens perch on his shoulders. | 投槍宣戰: throwing the spear forward with a glowing streak | 渡鴉偵察: the two black ravens flying out forward | 八足天馬: riding a small grey eight-legged horse (Sleipnir) charging forward |
| tigergranny | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) disguised as Tiger Granny from Taiwanese folklore: old granny floral cloth headscarf tied under the chin, granny floral jacket, but orange tiger ears poke out of the scarf, an orange-black striped tiger tail sticks out behind, sharp fangs in a sly grin. | 虎撲: pouncing forward with tiger claws out | 敲門借宿: knocking on a wooden door, sly grin | 喀滋喀滋: munching a pile of peanuts with crumbs flying, glowing eyes |
| cthulhu | A cute PENGUIN body (round body, flippers, penguin feet, black back, white belly) as Cthulhu: dark sea-green octopus head with a beard of wriggling tentacles, small bat wings on the back, glowing yellow eyes, barnacles on the belly. | 觸手鞭笞: lashing tentacles forward | 深淵低語: green whispering mist and strange runes swirling around | 從深海甦醒: rising huge with wings spread, sea water splashing up |
| bloodymary | A cute PENGUIN body (round body, flippers, penguin feet, black back, white belly) as Bloody Mary: long messy black hair covering half the face, tattered white Victorian nightgown with blood-red stains, holding an old oval hand mirror in a gold frame, one lit candle floating beside her. | 碎鏡片: smashing the mirror and throwing glass shards forward | 燭光: holding the candle up, flickering red candlelight ring | 鏡中的她: a giant oval mirror with her pale face reaching out of it |

## 技能打擊特效（fx.png，共通前綴見 assets/skills/PROMPTS.md）

| id | COLOR | S1 | S2 | ULT |
|---|---|---|---|---|
| change | pale silver blue #c8d4ff | 月光清輝: a thin silver moonbeam ray hitting, crescent sparkles | 玉兔搗藥: a jade mortar pounding with green healing sparkles and tiny rabbit ears | 奔月: a huge full moon rising and bursting with silver light and floating ribbons |
| odin | steel blue #8fb0e8 | 投槍宣戰: a spear streak hitting with blue rune sparks | 渡鴉偵察: two black ravens swooping with black feathers | 八足天馬: a galloping hoof shockwave with lightning and eight hoof prints |
| tigergranny | tiger orange #e8923a | 虎撲: three orange claw slash marks | 敲門借宿: knocking impact ripples on a wooden door with an orange fear swirl | 喀滋喀滋: a big biting jaw chomping, peanut shells flying |
| cthulhu | sea green #3fb8a0 | 觸手鞭笞: green tentacles whipping with water drops | 深淵低語: a swirling green mist ring with strange glowing runes | 從深海甦醒: a giant tentacled shadow rising out of a huge dark green wave |
| bloodymary | blood red #e03a5a | 碎鏡片: shattering mirror glass shards flying with red glints | 燭光: a candle flame flaring into a red fear ring | 鏡中的她: an oval mirror cracking with a pale hand reaching out, red burst |

上傳到 GitHub 分支 claude/project-thread-ad2qvf：
- assets/jobs/gemini3/<id>/base.png、assets/jobs/gemini3/<id>/skills.png
- assets/skills/gemini/<id>.png（特效）

## 拿專屬兵器的造型（-ex，base.png + skills.png，同一個對話接著畫）

先上傳這位角色已經畫好的 assets/jobs/gemini3/<id>/base.png 當參考，前綴同上，CHAR 改成「same character as the reference, now holding {WEAPON}（big, glowing, clearly visible in every frame）」。動作列和上面一樣。

| id | WEAPON |
|---|---|
| change | a small glowing white jade elixir bottle (the pill of immortality) with silver light, held up in one hand |
| odin | a glowing blue crystal eye floating above an open palm, with a little spring of light water swirling around it (Mímir's well) |
| tigergranny | the red floral headscarf now flutters like a cape, glowing orange edges, tiger stripes visible through it |
| cthulhu | a small black stone idol of a tentacled creature, glowing green, held in one flipper |
| bloodymary | a large antique gold oval hand mirror glowing red, her pale reflection visible inside |

上傳：assets/jobs/gemini3/<id>-ex/base.png、skills.png

## 專屬兵器圖示（gear-8.png，3 欄 × 2 列，最後一格留空洋紅）

開頭用 /mnt/project-files/art/裝備圖示繪圖清單.md 的共通提示詞，{格數} = 6，接著：
1. 不死藥（small white jade elixir bottle of immortality with a glowing silver pill, moon sparkle）
2. 密米爾之泉的眼睛（a single glowing blue eye floating over a small stone well of shining water, Norse runes）
3. 花布頭巾（old granny's red floral cloth headscarf, knotted, with orange tiger ears poking out）
4. 拉萊耶的神像（small black stone idol of a squatting tentacle-headed winged creature, eerie green glow）
5. 古董手鏡（antique gold oval hand mirror, cracked glass with a red glow and a pale face inside）
6. (empty magenta cell)

存成 assets/gear/gemini/gear-8.png，tools/gear_icons.py 加一行 (3, 2, 'ex_change ex_odin ex_tigergranny ex_cthulhu ex_bloodymary')。
