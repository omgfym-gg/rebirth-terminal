# 第四批角色 Gemini 提示詞（神族 10、魔族 10）

每位角色開一個新的 Gemini 對話。每位畫 5 張，同一個對話依序畫：
1. base.png（待機、走路、受傷）
2. skills.png（三招動作）
3. fx.png（技能打擊特效，黑底）
4. ex-base.png（拿專屬兵器的待機、走路、受傷）
5. ex-skills.png（拿專屬兵器的三招動作）

風格參考圖（第 1 張前先上傳）：
- 神族（兔子）：https://raw.githubusercontent.com/omgfym-gg/rebirth-terminal/main/assets/jobs/gemini3/mazu/base.png
- 魔族（企鵝）：https://raw.githubusercontent.com/omgfym-gg/rebirth-terminal/main/assets/jobs/gemini3/kuchisake/base.png

## 角色共通前綴（base 和 skills 都貼在最前面）

```
Match the attached reference image's style exactly: chibi pixel-art character, big head about 1/3 of body, thick dark outline, flat colors with one highlight, crisp pixels, same pixel size and character height.
PURE WHITE background, no ground, no shadow, no text, no labels, no grid lines.
Layout: exactly 3 rows x 3 frames, evenly spaced, big white gaps between rows and cells. The character always faces RIGHT.
Character: {CHAR}
```

base 接著貼：
```
Row 1: idle breathing (3 frames). Row 2: walking (3 frames). Row 3: getting hurt, flinching back (3 frames).
```

skills 接著貼：
```
Row 1: {S1}. Row 2: {S2}. Row 3: {ULT}. Each row is 3 frames: wind-up, action, follow-through.
```

魔族的 CHAR 開頭一律是：`A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as ...`

| id | CHAR | S1 | S2 | ULT |
|---|---|---|---|---|
| caishen | A cute white RABBIT god Caishen (Chinese God of Wealth): bright red embroidered official robe with a gold belt, black official hat with two flat side wings, long black beard, big smile, holding a large shiny gold ingot (yuanbao). Gold coins sparkle around him. | 金錢鏢: throwing a string of gold coins forward like a dart | 元寶砸頂: a big gold ingot dropping from above, he points at it | 天降橫財: arms up, gold coins raining down all around |
| zeus | A cute white RABBIT god Zeus (Greek king of gods): long white beard, golden laurel crown, white toga with a gold edge over one shoulder, holding a glowing zigzag lightning bolt. A small eagle perches on his shoulder. | 雷霆投擲: throwing the lightning bolt like a javelin | 閃電連鎖: lightning arcing from his raised paw | 天罰雷暴: summoning a storm cloud above, lightning strikes everywhere |
| athena | A cute grey-white RABBIT goddess Athena (Greek goddess of wisdom and war): tall bronze Greek helmet with a red horsehair crest, white Greek dress with gold trim, holding a spear and a round shield. A small owl sits on her shoulder. | 長槍突刺: lunging forward with the spear behind the shield | 神盾陣: raising the round shield high, it glows | 戰神之矛: throwing the spear with a big glowing streak |
| apollo | A cute white RABBIT god Apollo (Greek sun god): golden curly hair, golden laurel wreath, short white and gold Greek tunic, sun rays behind his head, holding a silver bow. | 太陽神箭: shooting a golden glowing arrow | 七弦琴音: playing a small golden lyre, golden music notes | 日輪戰車: riding a small golden sun chariot pulled by a fiery horse |
| poseidon | A cute light-blue RABBIT god Poseidon (Greek sea god): long wavy sea-green beard, gold crown, sea-blue robe with shell decorations, holding a big golden trident. Water drops float around. | 三叉突刺: thrusting the trident forward | 怒濤: swirling a ring of ocean waves around | 撼地海嘯: slamming the trident down, a huge wave rising behind |
| guanyin | A cute white RABBIT goddess Guanyin (Buddhist bodhisattva of mercy): long flowing white robe and white hood-veil, gentle closed-eye smile, pearl necklace, standing on a pink lotus flower, holding a green willow branch. Soft halo behind the head. | 楊柳淨水: flicking the willow branch, sparkling water drops fly out | 蓮台護身: a big glowing pink lotus opening around her | 千手千眼: many golden glowing hands spreading out behind her like a fan |
| ra | A cute golden-brown RABBIT god Ra (Egyptian sun god): wears a falcon-shaped headdress with a beak visor, a big red-orange sun disk with a coiled cobra on top of the head, white Egyptian kilt, gold collar necklace, holding an ankh. | 日輪光束: the sun disk shooting a beam forward | 烈日圓盤: placing a burning sun disk on the ground | 夜航冥河: riding a small golden sun boat across dark water |
| isis | A cute white RABBIT goddess Isis (Egyptian goddess of magic): blue and white Egyptian dress, gold collar necklace, small throne-shaped crown on the head, big rainbow-colored bird wings attached to her arms, holding an ankh. | 魔法之言: speaking a spell, glowing blue hieroglyphs float out | 翼之庇護: spreading the big wings wide like a shield | 重組之術: wings wide, golden magic pieces gathering together |
| quetzal | A cute white RABBIT god Quetzalcoatl (Aztec feathered serpent god): tall bright green quetzal feather headdress, jade bead necklace, turquoise and gold Aztec cloth, a small green feathered serpent coiled around his body. | 羽蛇盤繞: the feathered serpent lunging forward and coiling | 風之息: blowing a green whirlwind | 金星降臨: pointing up, a bright star falling from the sky |
| maui | A cute tan RABBIT demigod Maui (Polynesian hero): dark wavy hair, Polynesian tribal tattoos all over the body, leaf skirt, flower lei, carrying a big coiled rope lasso over one shoulder. | 巨鉤揮擊: swinging the rope like a heavy whip forward | 套住太陽: throwing the rope lasso up to catch a small sun | 釣起島嶼: pulling a whole small island up out of the sea |
| lucifer | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as Lucifer the fallen angel: six wings on the back (three black, three white), a cracked golden halo tilted on the head, small curved horns, a glowing morning star on the forehead, proud smirk, holding a dark sword. | 墮天劍: dashing forward with a sword slash | 黑羽護身: wrapping the black wings around himself | 天墜: diving down from the sky with wings spread, falling star trail |
| beelzebub | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as Beelzebub, Lord of the Flies: big red compound bug eyes like goggles, transparent fly wings on the back, a small crooked crown, tattered dark green cape, several little flies buzzing around. | 蠅群撲面: sending a swarm of black flies forward | 腐敗瘴氣: puffing out a green rotten gas cloud | 暴食: opening a huge mouth to gobble everything |
| cerberus | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as Cerberus, the three-headed guard dog of the underworld: THREE black hound heads with red eyes on top of the penguin body, spiked red collars on each neck, a snake for a tail. | 三頭撕咬: lunging forward biting with all three heads | 地獄吠叫: all three heads barking, sound rings | 冥火吐息: all three heads breathing dark red fire |
| lilith | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as Lilith, the night demoness: very long wavy black hair, dark purple owl wings on the back, glowing red eyes, crescent moon hairpin, deep red night dress, a small snake around the neck. | 夜爪: dashing forward with a shadowy claw swipe | 魅惑之吻: blowing a pink kiss with floating hearts | 永夜降臨: spreading the owl wings, the sky turns black with a crescent moon |
| loki | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as Loki, the Norse trickster: messy flame-red hair, sly grin, green and black Viking cloak with a gold brooch, two small daggers, a small green snake around the shoulders. | 雙面匕首: a quick dagger stab dash | 幻象: splitting into several see-through copies of himself | 諸神黃昏: raising his arms, fire and a burning world tree behind him |
| daji | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as Daji, the nine-tailed fox spirit from Chinese legend: pink fox ears, NINE fluffy white-pink fox tails fanned out behind, ancient Chinese court dress in red and pink, gold hairpins with dangling beads, seductive smile. | 狐火: throwing a pink fox-fire ball | 媚眼: winking over the shoulder, pink hearts | 傾國傾城: all nine tails spread wide glowing |
| babayaga | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as Baba Yaga, the Slavic forest witch: long crooked nose, iron teeth grin, red patterned headscarf, ragged brown shawl, holding a broom and a lantern made from a glowing skull. A tiny wooden hut standing on chicken legs follows behind her. | 石臼飛行: flying forward inside a big stone mortar, rowing with a pestle | 魔女湯鍋: stirring a bubbling green cauldron | 黑森林: dark twisted trees growing up all around |
| mosinaa | A cute small PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as Mo-sin-a, the mountain spirit from Taiwanese folklore: child-sized, covered with messy grass and leaves like a ghillie suit, glowing yellow eyes, sneaky little grin, holding a big grasshopper. | 草叢拉腳: reaching out of a grass bush to grab | 山中起霧: white mountain fog rolling out around | 神隱: beckoning with a flipper, a dark forest path behind |
| kappa | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as a Kappa from Japanese folklore: green-tinted feathers, a white water-filled dish (plate) on top of the head surrounded by a ring of hair, a turtle shell on the back, a yellow beak, a sumo belt (mawashi). | 相撲衝撞: a sumo charge forward | 拖下水: pulling something down into a splash of river water | 拔尻子玉: lunging and pulling out a glowing white orb |
| llorona | A cute PENGUIN body (round body, flippers instead of arms, penguin feet, black back, white belly) as La Llorona, the Weeping Woman of Latin American legend: very long wet black hair, a long white old-fashioned dress dripping with water, pale face, glowing blue tears running down the cheeks. | 哭喊: wailing, pale blue sound waves | 河中之手: pale hands reaching up from a puddle of river water | 溺水: a big wave of dark river water rising around her |

## 技能打擊特效（fx.png，共通前綴見 assets/skills/PROMPTS.md）

| id | COLOR | S1 | S2 | ULT |
|---|---|---|---|---|
| caishen | gold #ffd040 + red | 金錢鏢: a string of spinning gold coins hitting, coin sparks | 元寶砸頂: a big gold ingot slamming down with a gold flash | 天降橫財: gold coins raining down in a big golden burst |
| zeus | electric blue #80c8ff | 雷霆投擲: a zigzag lightning bolt javelin impact | 閃電連鎖: lightning arcs jumping between points | 天罰雷暴: a huge lightning strike from a dark storm cloud |
| athena | silver #c0c8e0 + bronze | 長槍突刺: a spear thrust with a silver flash | 神盾陣: a round bronze shield forming a glowing barrier | 戰神之矛: a giant spear streak with an owl-shaped flash |
| apollo | sun gold #ffb030 | 太陽神箭: a golden arrow hit with sun sparks | 七弦琴音: golden music notes and a lyre-shaped glow | 日輪戰車: a blazing sun wheel rolling and exploding |
| poseidon | ocean blue #3090e0 | 三叉突刺: a trident three-prong stab with water splash | 怒濤: a ring of crashing icy waves | 撼地海嘯: a giant tsunami wave crashing down |
| guanyin | jade green #a0f0d0 + white | 楊柳淨水: sparkling holy water drops from a willow branch | 蓮台護身: a glowing pink lotus opening into a shield | 千手千眼: many golden hands bursting outward in a circle |
| ra | sun orange #ff7020 | 日輪光束: a hot orange sun beam hit | 烈日圓盤: a burning sun disk on the ground, flames | 夜航冥河: a golden sun boat crossing dark water with fire |
| isis | royal blue #60a0ff + gold | 魔法之言: glowing blue hieroglyph runes bursting | 翼之庇護: big rainbow wings closing into a shield | 重組之術: golden pieces flying together with a big ankh flash |
| quetzal | emerald #40d0a0 | 羽蛇盤繞: a green feathered serpent striking | 風之息: a green whirlwind with feathers | 金星降臨: a bright falling star impact with green feathers |
| maui | warm brown #d08040 + sea blue | 巨鉤揮擊: a heavy rope whip snap | 套住太陽: a rope lasso tightening around a small sun | 釣起島嶼: an island bursting up out of the sea, water spray |
| lucifer | pale violet #c8a0ff + black | 墮天劍: a dark sword slash with black feathers | 黑羽護身: black wings wrapping into a shield | 天墜: a falling star crashing down with black and white feathers |
| beelzebub | rotten green #a0b040 | 蠅群撲面: a swarm of black flies hitting | 腐敗瘴氣: a green poison gas cloud | 暴食: a giant chomping mouth with flies |
| cerberus | hellfire red #d04020 | 三頭撕咬: three bite marks snapping | 地獄吠叫: three red sound rings | 冥火吐息: three streams of dark red fire |
| lilith | magenta #d04090 | 夜爪: a shadowy claw slash | 魅惑之吻: pink hearts and a kiss mark | 永夜降臨: a black night sky dome with a crescent moon |
| loki | trickster green #40c060 | 雙面匕首: two quick dagger slashes crossing | 幻象: see-through ghost copies flickering | 諸神黃昏: a burning world tree explosion |
| daji | fox pink #ff70b0 | 狐火: a pink fox-fire ball explosion | 媚眼: a wink sparkle with pink hearts | 傾國傾城: nine glowing fox tails fanning out |
| babayaga | earthy brown #a08060 + green | 石臼飛行: a stone mortar and pestle smashing | 魔女湯鍋: a bubbling green cauldron splash | 黑森林: dark twisted trees bursting up |
| mosinaa | moss green #70a040 | 草叢拉腳: a small hand grabbing out of grass | 山中起霧: white mountain fog rolling | 神隱: a dark forest path vanishing into fog with glowing eyes |
| kappa | river teal #40b0a0 | 相撲衝撞: a sumo slam with dust | 拖下水: a river water splash pulling down | 拔尻子玉: a glowing white orb pulled out with a splash |
| llorona | pale blue #90b0e8 | 哭喊: pale blue sound waves with tear drops | 河中之手: pale hands rising from dark water | 溺水: a big dark river wave crashing |

## 拿專屬兵器的造型（-ex，同一個對話接著畫）

先上傳這位角色剛畫好的 base.png 當參考，前綴同上，CHAR 改成「same character as the reference, now holding {WEAPON} (big, glowing, clearly visible in every frame)」。動作列和上面一樣。

| id | WEAPON |
|---|---|
| caishen | a long golden segmented iron whip glowing gold, riding on the back of a small black tiger |
| zeus | a huge glowing white-gold thunderbolt crackling with lightning |
| athena | a small golden winged Nike victory statue held up in one paw, glowing |
| apollo | a large glowing golden lyre made from a tortoise shell |
| poseidon | a huge glowing blue-gold trident with water swirling around it |
| guanyin | a glowing white jade vase with a willow branch in it, held in one paw |
| ra | a big glowing sun disk staff with a golden cobra coiled around it |
| isis | a big glowing golden ankh (looped cross) |
| quetzal | an even taller glowing emerald quetzal feather crown with long trailing tail feathers |
| maui | a giant glowing magic fish hook carved from bone, as big as himself |
| lucifer | a glowing golden star crown floating above the head |
| beelzebub | a dark scepter topped with a big fly, many flies buzzing around it |
| cerberus | a big round honey cake glowing gold, all three heads drooling at it |
| lilith | a large fan made of dark owl feathers, glowing purple |
| loki | a glowing green mistletoe arrow |
| daji | a big glowing pink fox pearl floating above one flipper |
| babayaga | the big stone mortar and pestle, glowing green runes |
| mosinaa | a small bright red cap, glowing red |
| kappa | a big glowing green cucumber held like a club |
| llorona | a long soaked white veil flowing behind her, glowing pale blue, water dripping |

## 專屬兵器圖示（兩張，4 欄 × 3 列，最後 2 格留空洋紅）

開頭用 /mnt/project-files/art/裝備圖示繪圖清單.md 的共通提示詞，{格數} = 12：

```
16-bit pixel art item icon sheet for a mobile RPG. A grid of 12 separate icons, each centered in its own equal square cell, evenly spaced, no overlap, no text, no labels, no numbers. Each icon is a single object, front 3/4 view, bold dark outline, limited palette, chunky pixels, readable at 32x32. Plain flat solid magenta background (#FF00FF) behind every cell, no gradients, no shadows on the background. Row by row, left to right:
```

gear-b4a.png（神族）：
1. 黑虎金鞭（golden segmented Chinese iron whip with a black tiger head pommel）
2. 宙斯的雷霆（Zeus's glowing white-gold zigzag thunderbolt）
3. 勝利女神像（small golden winged Nike victory statuette）
4. 黃金七弦琴（golden lyre made from a tortoise shell）
5. 三叉戟（blue-gold trident with water drops）
6. 楊柳淨瓶（white jade vase with a green willow branch）
7. 眼鏡蛇日輪（red-orange sun disk with a golden cobra）
8. 生命之符（golden Egyptian ankh）
9. 綠咬鵑羽冠（emerald quetzal feather crown）
10. 魔法魚鉤（large carved bone fish hook）
11. (empty magenta cell)
12. (empty magenta cell)

gear-b4b.png（魔族）：
1. 晨星王冠（glowing golden star crown, dark gems）
2. 蒼蠅王權杖（dark scepter topped with a fly）
3. 蜂蜜蛋糕（round golden honey cake）
4. 夜梟羽扇（fan of dark owl feathers）
5. 槲寄生之箭（arrow made of green mistletoe with white berries）
6. 千年狐珠（glowing pink fox pearl）
7. 石臼與杵（stone mortar with a wooden pestle）
8. 紅色小帽（small bright red cap）
9. 小黃瓜（fresh green cucumber）
10. 濕透的白紗（soaked white veil dripping water）
11. (empty magenta cell)
12. (empty magenta cell)
