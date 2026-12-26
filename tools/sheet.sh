# sheet.sh outdir cols prefix...  : joins renders into one picture
d="$1"; c="$2"; shift 2; n=$#; a=(); f=""; i=0; for x in "$@"; do a+=(-i "$d/$x.png"); f="$f[$i:v]scale=${SW:-1200}:-2:flags=lanczos[v$i];"; i=$((i+1)); done
l=""; for ((k=0;k<n;k++)); do l="$l[v$k]"; done; ffmpeg -v error -y "${a[@]}" -filter_complex "${f}${l}concat=n=$n:v=1,tile=${c}x$(( (n+c-1)/c ))" -frames:v 1 "$d/m.png"
