# 津波・標高タイルセット作業 引き継ぎメモ

最終更新: 2026-12-10
Mapbox アカウント: `jtogashi`

国土地理院の基盤地図情報（DEM GML）から Mapbox のタイルセットを作り、Mapbox GL JS で「標高 H 以下」「浸水深」などを塗り分けて表示する検証の記録です。

---

## 1. 現在の状態（要約）

| タイルセット | 種類 | 内容 | 状態 |
|---|---|---|---|
| `jtogashi.tsunami-dem5m-533946` | vector | 東京東部 533946 の 5A を標高帯ポリゴン化。z9–16 | ✅ 完成 |
| `jtogashi.tsunami-dem1m-533946` | vector | 同じ範囲の 1A を標高帯ポリゴン化。z12–16 | ✅ 完成 |
| `jtogashi.tsunami-dem10b-raster` | rasterarray | 南西諸島の 10B を 1 枚にまとめたもの。z5–13、バンド `band-1` | ✅ 完成（`dem10b-raster.html` で表示） |
| `jtogashi.tsunami-dem5a-jp-p1-kyushu` ほか 5 本 | rasterarray | 全国の 5A を 5 地域に分けたもの（p1-kyushu、p2-chubu-w、p3-kinki、p4-kanto-tohoku、p5-hokkaido）。0.4 秒格子に粗くし、50m 超を 51 にしたもの。z5–12 | ✅ 完成（§7 の「全国版」）。`dem5a-raster.html` で 5 本を重ねて表示 |

**次にやること:** 南西諸島の 5A（沖縄本島・奄美）は、全国版の p1-kyushu に入りました。残るのは、5A がない所（八重山・宮古など）を 10B で補うことです。5A+10B を 1 つのタイルセットにする方法は行き詰まっているので、10B を別のタイルセットのまま 5A の下に重ねる方針が有力です（§6）。

---

## 2. ファイル構成

```
mapbox-japan-elevation-raster-map/
├── HANDOFF.md          # このメモ
├── README.md           # ページを使う人向けの説明（各ページの見方）
├── dem5a-raster.html            # 全国 5A（z12）のラスタービューア。5 地域のタイルセットを重ねる。H 以下／浸水深／標高帯、カーソル位置の標高
├── dem10b-raster.html           # 南西諸島 10B（z13）のラスタービューア。dem5a-raster.html と同じ作り（設定の REGIONS だけが違う）
├── dem5a-vs-dem1a-vector.html   # 533946 の 5m と 1m のベクタータイルセット（標高帯ポリゴン）を比較（スワイプ／左右並べ、カメラ連動）
├── mapbox-terrain-dem-raster.html   # ユーザーが以前作ったもの（Mapbox Terrain-DEM v1 をデコードして H 以下を塗る）
├── js/                          # ページの計算部分（DOM と地図を使わない関数）。各ページが <script> で読み、テストは Node で読む
│   ├── raster-viewer.js         # dem5a-raster.html と dem10b-raster.html の共通部分（色・凡例・範囲・カーソル位置の値の取り出しなど）
│   ├── vector-compare.js        # dem5a-vs-dem1a-vector.html の標高帯と式
│   ├── terrain-dem.js           # mapbox-terrain-dem-raster.html の Terrain-RGB のデコードとタイル座標
│   ├── token.js                 # 全ページ共通の Mapbox トークンの入力画面（localStorage に保存、config.js が予備）
│   ├── page-nav.js              # 全ページ共通のページ切り替え（パネルの上に出す）。ページを足したら PAGES に加える
│   └── map-locale.js            # 全ページ共通の背景地図の言語（ja）と worldview（JP）
├── css/common.css               # 全ページ共通の見た目（左上の操作パネル、ボタン、凡例、ページ切り替え）
├── config.example.js   # Mapbox トークンの設定の見本。config.js にコピーして使う
├── config.js           # 実際のトークン（git の対象外、なくてもよい）。各ページが読み込む
├── data/                        # 元データ（国土地理院の zip）。重いので git 管理の対象外にする想定
│   ├── DEM5A/
│   ├── DEM10B/
│   └── DEM1A/
├── recipes/
│   ├── recipe-dem5m.json / recipe-dem1m.json   # ベクター用レシピ
│   ├── recipe-dem10b-raster.json               # 10B ラスター用レシピ（z5–13）
│   └── recipe-dem5a-jp-{p1-kyushu,p2-chubu-w,p3-kinki,p4-kanto-tohoku,p5-hokkaido}-raster.json
│                                               # 全国 5A の地域ごとのレシピ（z5–12。p5 だけ offset -200）
├── scripts/
│   ├── fgd_zip_to_tif.py        # zip を展開せずに読み、2 次メッシュごとの GeoTIFF にする（標高で切る・切った所に決まった値を入れる・粗くする・並列）
│   ├── fgd_dem_to_asc.py        # GML → ESRI ASCII グリッド（正規表現で読むので XSD は不要）
│   └── build_pages.js           # GitHub Pages に出すファイルを集め、シークレットのトークンから config.js を作る
├── tests/                       # scripts/ とレシピのテスト（unittest。合成した小さな GML・zip で動かす）
│   └── js/                      # js/ のテスト（node --test）
├── build/
│   ├── asc5m/                   # 533946 の 5A を変換した ASCII グリッド（100 本）
│   ├── dem5m.vrt / dem5m.tif    # 533946 の 5A を 1 枚にしたもの
│   ├── bands5m.gpkg / bands5m.geojsonl   # 標高帯ポリゴン（ベクター用）
│   ├── japan-mark50/
│   │   ├── mesh/                # 全国の 2 次メッシュごとの GeoTIFF（0.4 秒格子、50m 超 = 51、4,573 本、1.3GB）
│   │   ├── japan_dem5a_mark50.{vrt,tif}   # 全国を 1 枚にしたもの（1.3GB）。アップロードできなかった（§7）
│   │   ├── parts/               # 5 地域の GeoTIFF（{地域}.tif）と、メッシュの一覧（{地域}.txt）、build.sh
│   │   └── run_publish.sh       # 同時に 2 ジョブまで publish して終わるのを待つ
│   └── islands/
│       ├── asc5a/               # 5A の ASCII グリッド（3 次メッシュ単位、3,138 本）
│       ├── asc10b/              # 10B の ASCII グリッド（2 次メッシュ単位、106 本）
│       └── tif/
│           ├── dem10b.tif / dem10b.vrt   # 10B だけを 0.4 秒格子で 1 枚にしたもの（58MB）。10B タイルセットの入力
│           └── （ほかのファイル）        # §5 の試みで作った 2 バンド GeoTIFF とその中間ファイル。今は使っていない
├── .github/workflows/pages.yml   # main への push で GitHub Pages に公開（js/ のテスト → build_pages.js → deploy）
└── .claude/launch.json   # "static": python3 -m http.server 8765 --bind 127.0.0.1
```

**元データについて:** `data/` には、国土地理院の基盤地図情報からダウンロードした DEM の zip を、種類ごとのフォルダに入れています。zip の名前は `FG-GML-{2次メッシュ番号}-{種類}-{日付}.zip` です。必要なメッシュはそこから探してください。元データは重く、入手元も別なので、git では管理しません。`.gitignore` で `data/` と `build/` を除外しています。

**ページの名前:** 表示に使うタイルの種類を名前の最後に付けています（`-raster` はラスター、`-vector` はベクター）。

**ページの見方:** 公開トークンは localhost と 127.0.0.1 でしか使えないように制限してあります。ページは `file://` で開かず、`http://localhost:8765/xxx.html` で開いてください。

**ページの作り:** どのページも、操作パネルを `<div id="panel">` として左上（幅 310px）に置き、見た目は `css/common.css` で揃えています。`js/page-nav.js` がパネルの先頭にページ切り替えを入れます。ページの一覧は `PAGES` にあり、テスト（`tests/js/page-nav.test.js`）が、フォルダの HTML がすべて `PAGES` に入っていて、どのページも共通の CSS と切り替えを読んでいることを確かめます。比較ページは、パネルが地図に重なるので、データ範囲に合わせるときに左を空けています（スワイプのときだけ。左右に並べるときは地図が半分の幅なので空けません）（2026-12-14）。

**URL で設定を共有:** どのページも、表示設定を URL のクエリに、地図の位置をハッシュ（GL JS の `hash: true`、比較ページは左の地図だけ）に入れます。共通の処理は `js/url-state.js`（`UrlState`）で、ページごとに項目の型と範囲（`URL_SCHEMA`）と初期値（`DEFAULTS`）を書きます。読み込み時に `UrlState.parse` で読み、不正な値は捨てて初期値に戻します。操作のたびに `UrlState.bind` が返す関数を呼ぶと、少し待ってから `history.replaceState` で URL を書き換えます（履歴は増やしません）。初期値と同じ項目と、知らない項目（`region` など）はそのままにします。ページに設定を足したら `URL_SCHEMA` と `DEFAULTS` にも足してください（2026-12-14）。

**言語と worldview:** どのページも、地図に `...MapLocale.mapOptions()`（`language: 'ja'`、`worldview: 'JP'`）を渡し、`MapLocale.apply(map)` を呼びます（`js/map-locale.js`、2026-12-14）。
- `worldview: 'JP'` を付けると、GL JS は TileJSON とタイルを `worldview=JP` で取ります。そのタイルの国境・国名などは `worldview` が `JP` か `all` のものだけになります。
- ところが light-v11 の 17 レイヤー（国境・都道府県境・地名のラベルなど）は、条件が `["match", ["get", "worldview"], ["all", "US"], true, false]` に固定されています。オプションだけでは、日本の worldview の国境や国名が描かれません。
- そこで `apply` が、スタイルを読み込むたびに、この条件を `["all", "JP"]` に書き換えます（`setFilter`）。書き換えたあとは、大陸側の国境・係争中の境界・国名が `JP` の地物で描かれることをブラウザで確かめました。
- 北方領土のあたりの国境は海上の線なので、スタイルの条件（`maritime` が `false` のものだけ）で元から描かれません。

**GitHub Pages:** `.github/workflows/pages.yml` が、`main` への push（または手動の Run workflow）で公開します（2026-12-14）。
- 流れ: `js/` のテスト → `scripts/build_pages.js _site` → `upload-pages-artifact` → `deploy-pages`。
- `build_pages.js` は、`PAGES` の HTML、`js/*.js`、`css/*.css` をコピーします。シークレット `MAPBOX_PUBLIC_TOKEN` から `config.js` を書き、トップの `index.html`（`PAGES` の先頭へ移るだけ）を作ります。
- トークンは `js/token.js` の `checkToken` で確かめ、`pk.` 以外なら止まります。エラーの文にトークンは入れません。シークレットが空なら `config.js` は作らず、警告を出します（ページはトークンの入力画面を出します）。
- 公開した `config.js` は誰でも読めるので、Pages のアドレスに URL 制限をかけた公開トークンを使います。手元用（localhost 制限）とは別のトークンにするのが安全です。
- **公開先:** リポジトリ `jtogashi/mapbox-japan-elevation-map`（公開）。ページは https://jtogashi.github.io/mapbox-japan-elevation-map/ です。Pages の Source は「GitHub Actions」で、シークレット `MAPBOX_PUBLIC_TOKEN` に、Pages のアドレスに URL 制限をかけた公開トークンを入れています。
- 2026-12-14 に初めて push し、ワークフローは成功しました（build・deploy とも約 11 秒、テスト 53 件が通過）。公開先で 4 ページとも、トークンの入力画面が出ずに地図とデータが出ること、トップから全国 5A のページへ移ることを確かめました。
- リポジトリは公開なので、HANDOFF.md や recipes/ も誰でも読めます。`data/`・`build/`・`config.js`・`_site/` は git に入れていません。
- Actions の版（2026-12-14 時点の最新）: checkout v7、setup-node v7、configure-pages v6、upload-pages-artifact v5、deploy-pages v5。

**トークン:** トークンを git の履歴に残さないため、HTML には書きません。各ページは `js/token.js` の `MapboxToken.ensureToken()` でトークンを決めます。順番は、画面の入力画面で入れて localStorage（キー `mapboxAccessToken`）に保存したもの → `config.js` の `window.MAPBOX_ACCESS_TOKEN`（`.gitignore` で除外。`config.example.js` をコピーして作る）です。どちらもないときは入力画面を出し、ページのスクリプトを例外で止めます（保存すると読み直します）。画面の上の真ん中の「Mapbox トークン」ボタンでいつでも入力画面を開けます。`MapboxToken.watch(map)` は、地図の読み込みが 401・403 で断られたときに入力画面を出します。`pk.` の形でないもの、`sk.`・`tk.` は保存できません（2026-12-14 追加）。

---

## 3. データ処理の手順と分かったこと

### GML の読み方
- `gml:Envelope` の `lowerCorner` と `upperCorner` は「緯度 経度」の順に書かれています。
- 格子の大きさは `gml:high` と `gml:startPoint` で決まり、値は `tupleList` に入っています。並び順を表す sequenceRule は `+x-y` です。
- -9999 は値なし（nodata）です。座標系は JGD2011 または JGD2024 で、EPSG:6668 として扱っています。
- 変換コマンド: `python3 -I scripts/fgd_dem_to_asc.py OUT_DIR in.xml...`
  - 10B も同じスクリプトで読めます。10B は 2 次メッシュ 1 つが 1125×750 の 0.4 秒格子です。

### ベクター（標高帯ポリゴン）の作り方
- 流れ: `gdal_contour -p -amin elev_min -amax elev_max -fl ...` → `ogr2ogr`（GeoJSONSeq、`-explodecollections`、EPSG:4326、`COORDINATE_PRECISION=7`）→ `tilesets upload-source / create / publish`
- 区切りの標高: -10 / -2 / -1 / 0 / 1 / 2 / 3 / 4 / 5 / 7 / 10 / 15 / 20 / 40 m
- ベクターの maxzoom は 16 までです（17 は MTS に拒否されました）。
- 1m 版は `gdal_contour` だけで 29 分かかったため、以後は 5m だけを使う方針にしました。

### ラスター（rasterarray）の作り方
- レシピの主な設定: tilesize 512、buffer 1、resampling nearest、offset -100、scale 0.01、units m、input_no_data_value -9999
- 解像度: tilesize 512 で z14 にすると、日本付近で 1 ピクセル約 3.4〜4.4m になり、5m メッシュとほぼ同じです。
- scale を 0.1 にしても、合計サイズは 6% しか減りませんでした（東京東部 533946 を z5–14 で作った試験で 1,978KB → 1,858KB）。そのため 0.01 のままにしています。
- `raster` ではなく `rasterarray` にしているのは、ブラウザ側で標高値そのものを使ってしきい値を自由に変えるためです。
- 表示に使う GL JS の機能（v3.36.1）:
  - ソースは `raster-array`、色付けは `raster-color` に `['raster-value']` を使います。
  - `raster-color` は、`raster-color-range` の範囲を 1024 段階に分けた色表で塗られます（GL JS v3.18.1 で 256 から 1024 に増えました。コミット 92b5d1f の `COLOR_RAMP_RES`）。範囲を広くすると、色の境目の精度が下がります。`dem5a-raster.html` と `dem10b-raster.html` の精度表示は 1024 段階で計算しています。
  - 値の取得は `map.queryRasterValue(source, lngLat, {layerName})` で、戻り値は `{elevation: {"band-1": [v]}}` の形です。
  - 画面の外の地点を問い合わせると、読み込み済みの粗いズームのタイルから値が返ります（四国で、元データでは nodata の地点に 41.1m が返った例があります）。正しい値が欲しいときは、その地点を表示してから問い合わせます。マウスカーソルの位置は常に画面内なので、ページの表示には影響しません。
- ラスタータイルを URL で直接取るときは、`jobid` を付けないとエラーになります。
- `dem5a-raster.html` だけの工夫（2026-12-10）:
  - ベーススタイルの `water` と `waterway` を標高レイヤーのすぐ上に移し、`bridge-*` をさらにその上に戻しています。5A の海や川の中の値（港の底など）を隠すためです。
  - 地図は `maxBounds: [[120, 19], [156, 47]]` で日本の周りだけ動かせるようにしています。地名の日本語化は、今は全ページ共通の `js/map-locale.js` で行います（下の「言語と worldview」）。GL JS v3 は低いズームで地球儀表示になり、そこでは `maxBounds` が効かないので、`projection: 'mercator'` に固定しています。
  - 市区町村の境界は、ベーススタイルの `composite` ソース（Mapbox Streets v8）の `admin` レイヤーのうち `admin_level 2` の線です。日本ではこれが市区町村にあたり、政令市の区の境界も入っています。z8 以上で、標高・水面より上、地名より下に細い点線で描きます。パネルのチェックボックスで消せます。
  - 都道府県の境界（スタイルの `admin-1-boundary` と、その下の淡い縁取り `admin-1-boundary-bg`）は、スタイルのままだと標高の塗りの下に隠れて、市区町村より薄く見えていました。市区町村の線より上に移し、濃い色の実線にして、市区町村より太くしています。
  - 出典として、国土地理院の基盤地図情報ダウンロードサービス（数値標高モデルの検索画面 `https://service.gsi.go.jp/kiban/app/map/?search=dem`）へのリンクを、パネルの下と地図右下の帰属表示（`customAttribution`）の両方に入れています。
  - `raster-fade-duration: 100`（ミリ秒）にしています。既定の 300 より短くして、ズームが変わるときに前後のタイルが半透明で重なるちらつきを減らすためです。
  - **短くしすぎると描画が壊れます（v3.36.1）。** 0 だけでなく 10 でも、z12 から z11 にズームアウトすると、タイルが「読み込み済み」なのにほとんど描かれず、塗りが一部しか出ませんでした。ページを z11 で直接開くと正しく出るので、データではなく描画の問題です。100 と 300 では、z12 → z11 → z10 や素早い拡大・縮小の往復でも、直接開いたときと同じ表示になりました（ブラウザの画面で確認。試したのはそれぞれ 1〜2 回）。

### 5A・5B・5C・10B の違い（国土地理院 FAQ より）

| 種類 | 作り方 | 格子 | 精度（RMS） | 整備範囲 |
|---|---|---|---|---|
| 5A | 航空レーザ | 0.2 秒 | 0.3m（計測点がない所は 2.0m） | 一部 |
| 5B | 写真測量（20cm） | 0.2 秒 | 0.7m | 一部 |
| 5C | 写真測量（40cm） | 0.2 秒 | 1.4m | 一部 |
| 1A | 航空レーザ | 0.04 秒 | 0.3m | 一部 |
| 10B | 1/25,000 の等高線 | 0.4 秒 | 5m | 全国（2006 年度時点） |

- **内水面（川や湖）:** -9999 ではなく参考値が入っています。手元の 533946 の 5A と 1A で、内水面の -9999 は 0 件でした。
  - 以前「1m 版で川が塗られないのは内水面が -9999 だから」と説明しましたが、これは誤りで訂正済みです。川が白く見えた本当の原因は、まだ分かっていません。
- **10B は低地に弱い:** 等高線の間を補間した値なので、0〜10m の低地の形は信用できません。実際に表示すると、那覇空港から那覇港あたりが角ばった大きな塊で「3m 以下」として塗られました。
- **優先順位:** 5A > 5B > 5C > 10B の順で使うのが自然ですが、国土地理院が決めたルールはありません。種類の違うデータの境目には段差が出ます。

---

## 4. 南西諸島データ

- **中身:** 183 メッシュ。DEM5A が 77、DEM10B が 106 で、両方あるのは 37 メッシュです。
- **地域分けと、地域ごとの GeoTIFF の範囲:**

| 地域 | 1 次メッシュ | 5A | 10B | 範囲 [W, S, E, N] |
|---|---|---|---|---|
| 八重山 | 3622–3624 | なし | 25 | 122.875, 24.0, 124.75, 24.6667 |
| 宮古・尖閣 | 3724, 3725, 3823, 3824 | なし | 18 | 123.375, 24.6667, 125.5, 26.0 |
| 沖縄本島 | 3926–3928, 4027, 4028 | 1,542 | 63 | 126.625, 26.0, 128.5875, 27.3333 |
| 奄美 | 4128, 4129, 4229, 4230 | 1,502 | なし | 128.5125, 27.3333, 130.0375, 28.5333 |
| 小笠原 | 3942, 4042 | 94 | なし | 142.1125, 26.6, 142.25, 27.1083 |

  5A と 10B の数は ASCII グリッドの数です（5A は 3 次メッシュ単位、10B は 2 次メッシュ単位）。

- **10B タイルセットの入力（`build/islands/tif/dem10b.tif`）:** `asc10b/` の 106 本を 0.4 秒格子のまま 1 枚にしたものです（49,500×28,500、Float32、nodata -9999）。作ったときのコマンドは記録が残っていないため、下はファイルの中身（VRT の内容と GeoTIFF の作成オプション）から起こしたものです。
  ```
  cd build/islands
  gdalbuildvrt -a_srs EPSG:6668 tif/dem10b.vrt asc10b/*.asc
  gdal_translate tif/dem10b.vrt tif/dem10b.tif \
    -co TILED=YES -co BLOCKXSIZE=512 -co BLOCKYSIZE=512 -co COMPRESS=DEFLATE -co PREDICTOR=3
  tilesets upload-raster-source jtogashi tsunami-dem10b-raster tif/dem10b.tif
  ```
- **地域ごとの 2 バンド GeoTIFF（§5 の試み用）:** `scripts/build_islands_2band.sh` で、0.2 秒の共通格子に 5A と 10B を重ねて作りました。10B を単独のタイルセットにしたので、このスクリプトとレシピ `recipe-islands-raster.json` は 2026-12-10 に削除しました。必要になったら git の履歴（コミット 3cbb661 まで）から戻せます。戻すときは、`gdalbuildvrt` に `-resolution highest` を付けてください。付けないと、解像度の違う 5A と 10B を束ねたときに平均の 0.3 秒の格子になり、範囲の南端・東端が最大 1 マス欠けることがあります。

---

## 5. 5A+10B を 1 つのタイルセットにする試み（失敗の記録）

| # | 入力 | レシピ | 結果 |
|---|---|---|---|
| 1 | 地域ごとの GeoTIFF 5 本を 1 つのソースに入れる | `source_rules.name = ["get","DEM_TYPE"]` | ❌ `Expected first dimension of data to reflect number of bands (2) but got size 10` → **複数ファイルは地域ごとにつながらず、バンドが積み重なる**（5 本 × 2 バンド = 10） |
| 2 | 1 枚にまとめた GeoTIFF（348,750×81,600、sparse、BigTIFF、252MB） | 同上 | ❌ `An error occurred during the processing of this job.` |
| 3 | 同上（BigTIFF なし、252MB） | 同上 | ❌ 同上 |
| 4 | 那覇周辺だけを切り出したもの（1800×1800） | 同上 | ✅ 成功。バンド名は `["dem5a","dem10b"]` |
| 5 | 1 枚にまとめた GeoTIFF（dense、948MB） | 同上 | ❌ `The supplied filters did not match against any bands found within your source data.` |
| 6 | 沖縄地域の GeoTIFF 1 本（35,325×24,000、sparse） | 同上 | ✅ 成功 |
| 7 | #5 と同じファイル | **`source_rules` を外す** | ❌ #5 と同じ「filters did not match」 |

**結論**
- `source_rules` で band metadata からバンド名を付ける方法そのものは動きます（#4、#6）。
- 範囲が非常に広い 1 ファイル（約 285 億画素、ほとんどが海の nodata）になると、MTS がバンドを取り出せずに失敗します。レシピの書き方は関係ありません（#7）。
- 小笠原（経度 142°）を含めると、東西の幅が 19° 以上に広がるのが大きな原因です。

---

## 6. 次の候補

1. **（推奨）5A を別のタイルセットにして、HTML で重ねる**
   - `jtogashi.tsunami-dem10b-raster` はすでにあります。沖縄本島・奄美の 5A は、全国版の `jtogashi.tsunami-dem5a-jp-p1-kyushu` に入っています（小笠原の 5A は全国の zip に含まれていません）。
   - `dem5a-raster.html` と `dem10b-raster.html` は同じ作りなので、10B を `parts` の一つとして 5A より下に加えれば重ねられます。ただし 10B には 50m 超を 51 にする処理をしていないので、色の設定を分ける必要があります。
   - カーソル位置の値は、ソースごとに `queryRasterValue` で取り、5A を優先します。
2. **地域ごとに 2 バンドのタイルセットを作り、HTML で並べる:** 地域の数だけタイルセットとソースが増えます。
3. **Mapbox に問い合わせる:** 1 つの rasterarray ソースで、複数ファイルを地域ごとにつなぐ方法があるかどうかです。v2 のレシピや別の設定があるか確認します。

### dem10b-raster.html の設定
- `dem5a-raster.html` をもとにしていて、違うのは設定（`REGIONS` に `jtogashi.tsunami-dem10b-raster` 1 本、`TILE_MAX` 13）、出典、説明の文だけです。10B は 50m で切っていないので、`aboveValue` はありません。
- 10B の範囲は東経 122.875〜128.375°、北緯 24.0〜27.167°（八重山・宮古・沖縄本島）です。

---

## 7. 全国の 5A（四国・西日本での試験 2026-12-09〜10、全国版 2026-12-10）

全国の 5A（zip 4,578 本、23GB）を扱う前に、四国で手順と規模を確かめ、次に西日本（九州〜近畿）まで広げました。そのうえで全国版を作り、5 地域のタイルセットに分けました（この節の最後）。

### 方針
- **津波に関係ない所を捨てる:** 標高 50m より上を nodata にします（東日本大震災の最大遡上高 約 40m に余裕を足した値）。海とのつながりや海岸からの距離では、まだ切っていません。
- **最大ズームは z12（tilesize 512）:** 1 ピクセルは約 16m（北緯 35°）です。z13 以上は余裕がなくなるので見送りました。
- **入力は 0.4 秒格子:** 5A の 0.2 秒格子を 2×2 で平均しています（nodata は除く）。z12 には十分細かく、画素数は 1/4 になります。

### 手順（全国版）
```
# 1. 全国の zip を 2 次メッシュごとの GeoTIFF にする（約 7 分半）
/opt/homebrew/opt/python@3.13/bin/python3.13 -I scripts/fgd_zip_to_tif.py build/japan-mark50/mesh data/DEM5A/*.zip \
  --max-elev 50 --above-value 51 --factor 2 --jobs 10
# 2. メッシュを 5 地域に分け、地域ごとに 1 枚にする（parts/{地域}.txt にメッシュの一覧、約 40 秒）
build/japan-mark50/parts/build.sh
# 3. 地域ごとにソースを作り（ID は 32 文字以内）、タイルセットを作る
tilesets upload-raster-source jtogashi dem5a-jp-m50-p1-kyushu build/japan-mark50/parts/p1-kyushu.tif
tilesets create jtogashi.tsunami-dem5a-jp-p1-kyushu --recipe recipes/recipe-dem5a-jp-p1-kyushu-raster.json --name "..."
# 4. publish は同時に 2 本まで。run_publish.sh が空きを待って順に publish する
build/japan-mark50/run_publish.sh p1-kyushu p2-chubu-w p3-kinki p4-kanto-tohoku p5-hokkaido
```
- **地域の分け方:** メッシュの南西の角の位置で分けます。経度 133° 未満は、緯度 35° 未満なら p1-kyushu、35° 以上なら p2-chubu-w。経度 133〜138° は、緯度 35° 未満なら p3-kinki、以上なら p2-chubu-w。経度 138° 以上は、緯度 40° 未満なら p4-kanto-tohoku、以上なら p5-hokkaido。地域どうしは重なりません。
- `build/` は git の対象外なので、`build.sh` と `run_publish.sh` は手元にしかありません。作り直すときは上の分け方を使ってください。
- 四国・西日本の試験では、範囲を `--bbox` で切りました（四国 `132.0 32.7 134.8 34.42`、西日本 `128.5 30.0 137.0 36.4`）。
- `fgd_zip_to_tif.py` は numpy と GDAL の Python バインディングが必要です。入っているのは Homebrew の `python3.13` だけです（`python3` には numpy がありません）。
- 東京東部 533946 で、旧手順（GML → ASCII → `dem5m.tif`）と値が完全に一致することを確認済みです。
- 範囲の bbox は四角形なので、目的の地域の外も入ります。四国は瀬戸内海の対岸（広島・山口の沿岸の一部）、西日本は福井・岐阜・愛知の西の端も入っています。
- 西日本の範囲: `--bbox 128.5 30.0 137.0 36.4`（五島・対馬・種子島・屋久島・隠岐を含み、奄美より南は含まない）。1 枚にまとめるときは `-co BIGTIFF=IF_SAFER` も付けました。
- tileset の name に `<` や `=` は使えません（英数字、空白、`-`、`_`、`.` だけ）。

### 結果

最初は 50m 超を nodata にした版（`-le50`）で作りました。その後、50m 超に 51 を入れる版（`-mark50`、次の小節）に切り替えました。

| 項目 | 四国 `tsunami-dem5a-shikoku-le50` | 西日本 `tsunami-dem5a-west-le50` |
|---|---|---|
| 対象メッシュ（50m 以下が残った数） | 347（264） | 1,756（1,201） |
| 手元の変換（8 並列、M2 Pro） | 34 秒 | 約 3 分（出力ファイルの時刻から） |
| 1 枚にまとめる | 8 秒 | 41 秒 |
| MTS の入力（画素数、有効画素、サイズ） | 25,875×16,500（約 4.3 億）、7.2%、87MB | 76,500×57,750（約 44 億）、4.2%、476MB |
| アップロード | 7 秒 | 5 分 |
| MTS の処理 | 約 1 分 47 秒、成功 | 約 7 分、成功 |
| 出力タイル（z5–12） | 中身のある 578 枚、合計 30MB | 中身のある 2,498 枚、合計 168MB |
| z12 で中身のあるタイル | 377 枚（平均 55KB、最大 227KB） | 1,622 枚（平均 71KB、最大 275KB） |

- 「中身のある」は 2KB を超えるタイルです。範囲内でも陸地や 50m 以下の所がないタイルは、ほぼ空（数百バイト）で返ってきます。
- 標高の最小値は、四国 -41.2m、西日本 -67.4m です。港の中などに -10m 以下の値があります。5A に入っている元の値で、変換の誤りではありません。
- 大阪では、川の部分が -9999（nodata）になっていました。§3 の「内水面にも参考値が入っている」（東京東部 533946 の結果）とは違うので、地域によって扱いが違う可能性があります。まだ詳しくは調べていません。

### 50m 超に値を入れる試験（四国、2026-12-10）

50m 超を nodata にすると、「わざと切った所」と「元からデータがない所（海や 5A の未整備地）」が区別できません。そこで、50m 超に決まった値 51 を入れた版を四国で作りました。

- 変換: `fgd_zip_to_tif.py ... --max-elev 50 --above-value 51`（それ以外は四国と同じ）。

| 項目 | 50m 超 = nodata（`-le50`） | 50m 超 = 51（`-mark50`） |
|---|---|---|
| 手元の変換 / 1 枚にまとめる | 34 秒 / 8 秒 | 35 秒 / 10 秒 |
| 書き出したメッシュ | 264 / 347 | 347 / 347 |
| MTS の入力（有効画素、サイズ） | 7.2%、87MB | 43.1%、88MB |
| MTS の処理 | 約 1 分 47 秒 | 約 2 分 7 秒 |
| 出力（z5–12） | 30.0MB、中身のあるタイル 578 枚 | **29.4MB**、中身のあるタイル 599 枚 |

- 西日本でも同じ方式で作り直しました（2026-12-10）。手元の変換 193 秒、1 枚にまとめる 50 秒、MTS の入力 484MB（有効画素 23.9%）、アップロード 41 秒、MTS の処理 約 7 分 13 秒。出力は **165.6MB**、中身のあるタイル 2,657 枚（nodata 版は 168.2MB、2,498 枚）。
- 山地は 51 が並ぶだけなので圧縮がよく効き、合計サイズはほとんど変わりませんでした（むしろ少し小さい）。50m の境目がギザギザの nodata 境界でなくなったためと思われます。
- 表示: `dem5a-raster.html` の地域に `aboveValue: 51` を書くと、50.5 以上を灰色（`#aeb7c1`）の「50m 超」として塗ります。色の範囲は 52m まで広げますが、1024 段階なので精度は約 6cm です。レイヤーを分ける必要はありません。
- 塗られていない陸地は「5A がない所」か「どの色の条件にも入らない所（H 以下なら H〜50m）」です。海は `water` レイヤーで隠れます。

### 全国にしたときの見積もり（西日本 1,756 メッシュの結果を 4,513 メッシュに比例させたもの）
- 手元の変換: 約 8 分。MTS の入力: 約 1.2GB。アップロード: 十数分。MTS の処理: 20 分前後。出力: 約 450MB。
- **心配な点:** 西日本の 1 ファイル（約 44 億画素、東西 8.5°）は成功しました。全国の範囲（東経 122〜154°、北緯 20〜46°）は 0.4 秒格子で約 670 億画素になり、§5 で失敗した 1 ファイル（約 285 億画素、東西 19°）よりも大きくなります。全国 1 ファイルは失敗する可能性が高いので、西日本と同じくらいの大きさの地域（例: 東日本、北海道、南西諸島・小笠原）ごとにタイルセットを分け、`dem5a-raster.html` で切り替えるか重ねる方が確実です。

### 全国版（2026-12-10）— 1 つにはできず、5 地域のタイルセットを重ねた

- **変換:** 全国 4,578 メッシュを `--max-elev 50 --above-value 51 --factor 2 --jobs 10` で変換。約 7 分半、書き出し 4,573 本（有効値のない 5 本は飛ばす）、1.3GB。出力先は `build/japan-mark50/mesh/`。
- **5A の実際の範囲:** 東経 127.625〜145.875°、北緯 26.0〜45.583°（5A は小笠原を含まない）。0.4 秒格子で 164,250×176,250（約 289 億画素）。
- **試み 1: 全国を 1 ファイルにする。** 1 枚にまとめるのは 56 秒で、1.3GB（`build/japan-mark50/japan_dem5a_mark50.tif`）。`tilesets upload-raster-source` が 2 回とも `Read timed out`（`Errno 60`）で失敗し、ソースは作られませんでした。2 回目は約 15 分待ってからのタイムアウトです。ヘルプセンターの「Upload large source files to MTS」も、大きいファイルはタイムアウトすることがあるので分割するよう書いています。
- **試み 2: 5 地域に分けたファイルを、1 つのレシピの `sources` に並べる。** 地域は `build/japan-mark50/parts/` の 5 本です（p1-kyushu 252MB、p2-chubu-w 136MB、p3-kinki 189MB、p4-kanto-tohoku 396MB、p5-hokkaido 325MB。どれも約 46 億画素以下）。アップロードは合計 132 秒で成功しましたが、MTS は約 15 分後に `Expected first dimension of data to reflect number of bands (1) but got size 5` で失敗しました。§5 の #1 と同じで、**rasterarray では複数のソース（ファイル）は地域ごとにつながらず、バンドとして積み重なります。**
- **わかったこと:** 1 つの rasterarray タイルセットにするには入力を 1 ファイルにする必要があり、全国の 1 ファイルはアップロードの段階で通りません。全国を表示するなら、地域ごとのタイルセットを作り、`dem5a-raster.html` で重ねるのが現実的です。
- **ソースの ID は 32 文字以内**（英数字、`-`、`_`）。`tsunami-dem5a-japan-mark50-p4-kanto-tohoku` は長すぎて拒否されたので、`dem5a-jp-m50-p1-kyushu` の形にしました。

**地域ごとのタイルセット（採用）**
- 試み 2 でアップロードした 5 つのソース（`dem5a-jp-m50-p1-kyushu` など）から、タイルセットを 1 本ずつ作りました。名前は `jtogashi.tsunami-dem5a-jp-<地域>` で、レシピは `recipes/recipe-dem5a-jp-<地域>-raster.json` です。手順のスクリプトは `build/japan-mark50/run_publish.sh` です（同時に 2 ジョブまで publish し、終わるのを待ちます）。
- **MTS が同時に動かせるジョブは 2 本まで**です。3 本目を publish すると `Too Many Requests` が返り、ジョブは作られません。
- 結果:

| 地域 | 範囲（経度, 緯度） | MTS の処理 | 出力 |
|---|---|---|---|
| p1-kyushu（九州・沖縄・山口西部） | 127.625〜133.0, 26.0〜35.0 | 約 5 分 | 264MB |
| p2-chubu-w（山陰〜北陸・中部の北） | 132.125〜138.0, 35.0〜37.92 | 約 3 分 | 143MB |
| p3-kinki（四国・近畿・中国の南） | 133.0〜138.0, 32.67〜35.0 | 約 2〜3 分 | 198MB |
| p4-kanto-tohoku（東海〜東北南部、伊豆諸島） | 138.0〜142.25, 26.58〜40.0 | 約 4〜6 分 | 415MB |
| p5-hokkaido（東北北部・北海道） | 139.375〜145.875, 40.0〜45.58 | 約 5 分 | 341MB |

- 5 本の出力は合計約 1.36GB です（西日本からの比例の見積もり 450MB より大きく、z5–12 の重なりなどが効いていると思われます）。
- **p5 は最初、`Data range (-150.525, 51.0) exceeds permissible range (-100.0, ...)` で失敗しました。** メッシュ 604154（北緯 40.4°、東経 141.5° 付近）に −100m 未満が 1,255 セル（最小 −150.5m）あります。八戸の石灰石鉱山の露天掘りの穴と思われ、データの誤りではありません。p5 だけレシピを `offset: -200` にして作り直しました。GL JS は元の値に戻して読むので、表示には影響しません。
- **表示:** `dem5a-raster.html` の地域 `japan` は `parts` に 5 本を持ち、ソースとレイヤー `dem-0`〜`dem-4` を同じ色設定で重ねます。地域どうしは重ならず、nodata は透明なので、境目はつながって見えます（133°E・138°E 付近で確認）。カーソル位置の標高は、点を含む範囲のタイルセットに順に問い合わせ、最初に値が返ったものを使います。
- **作り直した直後は、古い TileJSON が返ることがあります。** GL JS が読む `…/v4/<id>.json?secure&access_token=…` は、Mapbox の CDN が最長約 10 分（`s-maxage=300` と `stale-while-revalidate=300`）、ブラウザが最長 12 時間（`max-age=43200`）キャッシュします。失敗したジョブのあとに開いたページは `jobid` なしの TileJSON をつかみ、タイルが 404 になって何も描かれません。CDN が新しくなってから、キャッシュを使わずに読み直してください。

---

## 8. 作業上の注意

- レシピは `recipes/` にあります。`tilesets` コマンドでは `recipes/recipe-xxx.json` のように指定します。
- GML は `data/` の zip から展開し直せます（`fgd_zip_to_tif.py` は zip を展開せずに読みます）。
- `rm` と `rm -rf` は権限設定で拒否されます。ファイルの削除は、ユーザーに頼んでください。

### テスト
```
/opt/homebrew/opt/python@3.13/bin/python3.13 -m unittest discover -s tests -v
node --test tests/js/*.test.js
```
- 1 行目は `scripts/` とレシピ、2 行目は `js/` と `scripts/build_pages.js` のテストです。`scripts/`・`recipes/`・`js/` を変えたら実行してください。どちらも数秒〜10 秒ほどで終わり、`data/` と `build/` には触りません。
- numpy・GDAL を使うテストは、それらが入っていない `python3` で実行すると skip されます。全部を動かすには上の `python3.13` を使います。
- レシピのテスト（`tests/test_recipes.py`）は `tilesets validate-recipe` で全レシピを Tilesets API に検証させます。`tilesets` コマンドと `MAPBOX_ACCESS_TOKEN` がないと skip されます。`validate-recipe` は不正なレシピでも終了コード 0 を返すので、出力の `"valid"` を見ています。
- Node は 22 で、npm のパッケージは使っていません（`node:test` だけ）。Node 22 の `--test` はフォルダを受け付けないので、上のようにファイルのパターンで渡します。
- `js/` の関数はページの中で `RasterViewer`・`VectorCompare`・`TerrainDem` として使います。ページに地図や画面の操作だけを残し、計算は `js/` に置くと、テストを書けます。
- `js/` に切り出したとき（2026-12-10）、4 ページとも切り出す前と後で、スタイルの式・凡例・範囲・表示する値が一致することをブラウザで確かめました。
- テストを足したときに見つかって直したこと（2026-12-10）:
  - `fgd_zip_to_tif.py`: 格子の幅や高さを割り切れない `--factor`（例: 1125×750 の 10B に `--factor 2`）は、reshape のエラーではなく、原因が分かるメッセージで止まるようにしました。オプションの誤りは、出力フォルダを作る前に検出します。
- テストを足したときに見つかり、まだ直していないこと（どれも普段の使い方では起きません）:
  - `dem5a-raster.html` / `dem10b-raster.html`: H を -10m より下にすると（数値の欄には入力できます）、「H 以下」でも「浸水深」でも塗りが正しくなくなります。-10m より低い値は色表の端（-10m）に寄せて塗られるためです。
  - `dem5a-raster.html`: 標高帯の区切りに 50m より大きい値を入れると、塗られない帯（例: 「60m 以上」）も凡例に出ます。50m 超は灰色の 1 区分で塗るためです。
  - `dem5a-vs-dem1a-vector.html`: タイルセットの情報を読み込む前の一瞬、状態の表示が「読み込み中…」ではなく「タイル z0〜22」になります。ソースの minzoom・maxzoom の初期値が 0 と 22 だからです。
