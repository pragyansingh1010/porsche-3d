#!/usr/bin/env bash
# bash tools/make-film.sh out.mp4   plays the walk-through once for its times, records it in parts at the same time, joins them
set -e; out="$1"; d=.cache/film; mkdir -p $d; rm -f $d/seg*.mkv $d/strip.mkv; node tools/film.mjs plan; N=$(node -p "JSON.parse(require('fs').readFileSync('$d/plan.json')).frames"); K=${K:-4}; A=60; pids=()
node tools/strip.mjs $d/strip.mkv & pids+=($!)
for ((i=0;i<K;i++)); do a=$((A+(N-A)*i/K)); b=$((A+(N-A)*(i+1)/K)); node tools/film.mjs rec $a $b $d/seg$i.mkv & pids+=($!); done
for p in "${pids[@]}"; do wait $p; done
: > $d/list.txt; for ((i=0;i<K;i++)); do echo "file 'seg$i.mkv'" >> $d/list.txt; done
ffmpeg -v error -y -r 60 -f concat -safe 0 -i $d/list.txt -r 60 -i $d/strip.mkv -filter_complex "[0:v]setpts=N/60/TB[a];[1:v]setpts=N/60/TB[b];[a][b]vstack=shortest=1,format=yuv420p" -r 60 -c:v libx264 -threads 8 -preset slow -crf ${CRF:-17} -aq-mode 3 -profile:v high -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart -metadata title="Porsche 3D site, unofficial concept" "$out"
ls -la "$out" | awk '{print $5/1e6 " MB"}'; ffprobe -v error -show_entries stream=width,height,r_frame_rate,duration,codec_name -of csv=p=0 "$out"
