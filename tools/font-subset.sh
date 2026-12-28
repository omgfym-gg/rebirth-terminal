#!/bin/sh
# 重新產生 assets/fonts/huninn.woff2：只收遊戲裡用到的字
# 需要：pip install fonttools brotli；原始字型 jf-openhuninn-2.0.ttf（npm 套件 @fontpkg/jf-openhuninn-2-0）
# 用法：sh tools/font-subset.sh 路徑/jf-openhuninn-2.0.ttf
set -e
cd "$(dirname "$0")/.."
python3 -c "
import glob
s=set()
for f in glob.glob('js/*.js')+glob.glob('*.html')+['style.css']: s|=set(open(f,encoding='utf8').read())
s|=set(chr(c) for c in range(0x20,0x7f))|set('，。、！？：；「」『』（）《》〈〉…—～·★☆％＋－＝＃＆＊／')
open('/tmp/chars.txt','w',encoding='utf8').write(''.join(sorted(c for c in s if ord(c)>=0x20)))
"
pyftsubset "$1" --text-file=/tmp/chars.txt --flavor=woff2 --output-file=assets/fonts/huninn.woff2 --layout-features='*'
