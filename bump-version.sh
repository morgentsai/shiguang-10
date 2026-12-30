#!/bin/sh
# 每次更新網站後執行，強制瀏覽器抓新版 JS/CSS（避免看到舊的暫存畫面）
V=$(date +%Y%m%d%H%M)
sed -i -E "s#(href=\"css/[a-z]+\.css|src=\"js/[a-z0-9]+\.js)(\?v=[0-9]+)?\"#\1?v=$V\"#g" index.html host.html screen.html
sed -i -E "s#from '(\./[a-z0-9]+\.js)(\?v=[0-9]+)?'#from '\1?v=$V'#g" js/*.js
echo "version $V"
