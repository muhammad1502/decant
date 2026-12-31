#!/bin/sh
# Runs everything the proof reports. Takes several minutes: sh test/all.sh
set -e
npm run build
node test/seeds.mjs
node test/matrix.mjs samples
node test/rich.mjs
node test/clean.mjs
node test/quick.mjs
node test/count.mjs
rm -rf test/out/parts test/out/settings test/out/ui
for g in data 'image>image' 'image>document,document>data' 'document>document' 'video,audio,archive,font,image>video'; do node test/matrix.mjs "$g"; done
node test/matrix.mjs 'document>image' 1 2
node test/matrix.mjs 'document>image' 2 2
seq 0 9 | xargs -P 4 -I{} node test/settings.mjs {} 10
rm -rf test/out/size
seq 0 6 | xargs -P 3 -I{} node test/size.mjs {} 7
printf '%s\n' looks flows archives edits clean app zoom move install motion grow back habits offline download | xargs -P 3 -I{} node test/ui.mjs {}
node test/speed.mjs
node test/proof.mjs
