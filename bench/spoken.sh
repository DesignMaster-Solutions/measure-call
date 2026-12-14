#!/bin/zsh
# Speaks each case with macOS TTS, squeezes it into the phone band (8 kHz mono, 300-3400 Hz,
# mu-law round trip), transcribes it with local Whisper and writes bench/out/transcripts.json.
# shortcut: macOS voice + local Whisper stand in for a real caller + Deepgram; rerun on real call audio once the line is live.
set -euo pipefail
cd "${0:A:h}"
MODEL=${WHISPER_MODEL:-$HOME/.cache/whisper-models/ggml-small.bin}
mkdir -p out
n=$(node -e 'console.log(require("./cases.json").length)')
echo '[' > out/transcripts.json
for i in $(seq 0 $((n-1))); do
  text=$(node -e "console.log(require('./cases.json')[$i].say)")
  voice=$([ $((i % 2)) -eq 0 ] && echo Samantha || echo Fred)
  say -v "$voice" -o out/$i.aiff "$text"
  ffmpeg -loglevel error -y -i out/$i.aiff -af "highpass=f=300,lowpass=f=3400" -ar 8000 -ac 1 -c:a pcm_mulaw out/$i.phone.wav
  ffmpeg -loglevel error -y -i out/$i.phone.wav -ar 16000 -ac 1 -c:a pcm_s16le out/$i.16k.wav
  heard=$(whisper-cli -m "$MODEL" -l en -nt -np -f out/$i.16k.wav 2>/dev/null | tr '\n' ' ' | sed 's/^ *//;s/ *$//')
  node -e 'process.stdout.write(JSON.stringify({i:+process.argv[1],voice:process.argv[2],heard:process.argv[3]}))' "$i" "$voice" "$heard" >> out/transcripts.json
  [ $i -lt $((n-1)) ] && echo ',' >> out/transcripts.json
  echo "$i [$voice] $heard"
done
echo ']' >> out/transcripts.json
