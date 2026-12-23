# Stage 3 measurements

Before runtime edits, revision 071b10c, Windows, headless Chrome 159.0.8154.108, 1280 × 720, default settings, localhost Vite release preview. Node 25.2.1, 429 tests passed. Each pair uses a fresh browser context followed by a same-page navigation. Times include automation polling through the first observation of hidden gameLoading. Bytes sum completed resource transferSize at observation, excluding the document. Asset requests can still be in flight.

| Run | Cold ms | Repeat ms | Cold bytes | Repeat bytes |
| --- | --- | --- | --- | --- |
| 1 | 1544 | 739 | 1594903 | 12034928 |
| 2 | 390 | 333 | 1594903 | 1594903 |
| 3 | 381 | 336 | 1590555 | 1590692 |
| 4 | 383 | 371 | 1590555 | 1590555 |
| 5 | 396 | 339 | 1590692 | 1594903 |

Median 390 / 339 ms. No separate module, lock, recovery or script timings in this run. Hardware thresholds and physical-device performance measurements are deferred to the [post-migration profiling task](VUE_MIGRATION_PLAN.md#post-migration-performance-profiling).

## Stage 3 local comparison

Same Chrome and polling method during stage 3, before the last cleanup and cache version changes. The medians were 401 / 343 ms (+11 / +4 ms against the samples above). This small sample does not isolate a cause. The stage 0 menu reference was 365.6 / 314.9 ms under its [original protocol](STAGE_0_BASELINE.md#startup-and-transfer).

| Run | Cold ms | Repeat ms | Cold bytes | Repeat bytes |
| --- | --- | --- | --- | --- |
| 1 | 1419 | 520 | 3348647 | 12078612 |
| 2 | 391 | 343 | 1638724 | 1634376 |
| 3 | 401 | 336 | 1634513 | 1634513 |
| 4 | 380 | 331 | 1638724 | 1638724 |
| 5 | 412 | 354 | 1634513 | 1634513 |

Three consecutive 60-second samples per scene in a stage 3 release preview. Each frame interval came from a separate animation frame callback. The custom scenario used 45 bots on a 3000 × 2500 field with player HP held high to keep the scenario running. Headless frame cadence differs from a phone or a 60 Hz display. Counts above 25 ms are long intervals, not a hardware missed-frame measurement.

| Scene | Frame counts | p95 interval ms | Intervals above 25 ms | Reported JS heap MB at sample end |
| --- | --- | --- | --- | --- |
| Exhibition | 14272, 14367, 14364 | 4.3, 4.3, 4.3 | 6, 1, 1 | 12.8, 16.0, 14.9 |
| Custom | 11948, 10821, 13991 | 8.4, 10.5, 4.3 | 9, 0, 0 | 31.8, 17.6, 21.6 |

After cycles 1 and 10 of gallery → Solo → pause restart → menu with garbage collection, Chrome reported 287 listeners both times and 3199 → 3175 nodes. Eight synthetic biome changes, including redraw and persistence, took 5, 9, 4, 5, 4, 4, 5 and 5 ms with a starting dictionary of 200 maps and 922181 UTF-16 code units.

Only startup has a pre-change sample here. The scene and editor measurements are local observations for future comparisons. The owner will establish actual-device baselines on the released, installed PWA.
