# Measurements behind the hero background

Every number in the spec and the verification report comes from these scripts.
The reference video is not stored here (it is someone else's work); save it
locally and pass its path.

| Script | What it measures |
| --- | --- |
| `measure_pitch.py VIDEO Y0 Y1 TIMES` | grid pitch (autocorrelation + FFT peak) |
| `measure_cells.py VIDEO Y0 Y1 PITCH T0 T1` | shape mix (per-cell classifier), pale share, k-means palette |
| `measure_patch.py VIDEO Y0 Y1 PITCH TIMES` | share of same-shape neighbours vs chance |
| `measure_flow.py VIDEO OUT Y0 Y1 PITCH` | coverage, streak coherence, DIS optical flow speed, vorticity, rotation, decorrelation |
| `compare.sh VIDEO Y0 Y1 PITCH OUTPREFIX` | all of the above into `OUTPREFIX_summary.json` |
| `render_ours.py URL OUTDIR SECONDS` | our hero on a fixed clock, 30 fps, text hidden, encoded to MP4 |
| `contrast300.py [DIST]` | worst-case text contrast over 300 frames, desktop and mobile |
| `cls_rm_axe.py [DIST]` | layout shift, reduced-motion behaviour, axe-core on both pages |

Reference: Praveen Kumar's video 3 measured with `Y0=0 Y1=1349 PITCH=16.875`.
Ours: `render_ours.py http://localhost:PORT/?clock=manual out 24`, then
`compare.sh out.mp4 0 1050 18 out` (rows below 1050 hold the convergence strip).
