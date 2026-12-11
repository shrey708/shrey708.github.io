#!/bin/bash
# Full measurement of one video: VIDEO Y0 Y1 PITCH OUTPREFIX
V=$1; Y0=$2; Y1=$3; P=$4; O=$5
cd "$(dirname "$0")"
python3 measure_pitch.py $V $Y0 $Y1 6,8,10,12,14,16 > ${O}_pitch.json
python3 measure_cells.py $V $Y0 $Y1 $P 5 18.6 2>/dev/null > ${O}_cells.json
python3 measure_patch.py $V $Y0 $Y1 $P 6,9,12,15 2>/dev/null > ${O}_patch.txt
python3 measure_flow.py $V ${O}_flow.json $Y0 $Y1 $P > /dev/null
python3 - "$O" <<'PY'
import json, sys, numpy as np
O = sys.argv[1]
p = json.load(open(O + '_pitch.json')); c = json.load(open(O + '_cells.json')); D = json.load(open(O + '_flow.json'))
R = [r for r in D['frames'] if 5 <= r['t'] <= 18.5 and 'speed_med' in r]
med = lambda k: float(np.median([r[k] for r in R if r.get(k) is not None]))
dec = {lag: float(np.median([x['c'] for x in D['decorrelation'][lag] if 5 <= x['t'] <= 18])) for lag in ('15', '30')}
out = dict(pitch=p['pitch_x'], cells_across=p['cells_across'], coverage=med('coverage'), speed=med('speed_med'), speed_p90=med('speed_p90'),
           vort=med('vort_abs'), omega=med('omega'), corr05=dec['15'], corr1=dec['30'], shapes=c['shape_share_pct'], tone=c['tone_of_filled_cells_pct'],
           palette=c['palette_kmeans5'], patch=open(O + '_patch.txt').read().strip())
json.dump(out, open(O + '_summary.json', 'w'), indent=1)
print(json.dumps(out, indent=1))
PY
