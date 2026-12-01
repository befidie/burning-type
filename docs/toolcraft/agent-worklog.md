# Toolcraft App Agent Worklog

## Status

Mode: product

Burning Type ports the burning-text effect analysed from the Instagram reference video (`FDown.vn_Instagram_Video_Downloader_fc3a.mp4`) into a standalone Toolcraft product.

Active change: burning-type-burn-into-fire

## Decisions

### Renderer

- Decision: One stateless WebGL fragment pass renders the flames, text mask and XOR/behind composite as a transparent foreground; preview and export share `BurningGlRenderer`.
- Reason: The effect is a per-pixel thresholded, domain-warped noise field; the inspected prototype already rendered it in WebGL and the runtime owns background, time and export.
- Evidence: `src/app/burning/burning-shader.ts`, `burning-gl.ts`, `burning-pipeline.ts` (runtimeId `burning-type-v1`); `rendererTechnique.gpu` uses `reference-runtime` WebGL with a `reference-parity` exception.

### View Interaction

- Decision: `non-spatial`.
- Reason: The product is a flat 2D composition with no camera or model; there is nothing to orbit.
- Evidence: `appProductReadiness.viewInteraction` in `src/app/app-acceptance-data.ts`; no orientation targets.

### Interaction Ownership

- Decision: Panel owns text content, vertical position and wind angle; canvas owns viewport pan and zoom.
- Reason: Canvas handles would cover the flames they edit and leak into exports; exact values belong in labelled controls. Pan/zoom are spatial gestures.
- Evidence: `interactionOwnership` entries `text-content`, `text-position`, `wind-angle`, `viewport-pan`, `viewport-zoom`.

### Timeline

- Decision: Top Toolcraft playback timeline, `timelineModule({ mode: "playback", defaultDurationSeconds: 10 })`; the shader samples `getToolcraftTimelineLoopProgress` and blends the field at t and t − L, so loops are seamless and forward-only at any duration.
- Reason: Product animation plus requested video export require the timeline; the reference clip lasts 10.0 s.
- Evidence: `animationIntent.loopDuration` (source `reference`, 10 s); `timeline.playback` acceptance row with `timelineLoopProof`.

### Layers

- Decision: No layers.
- Reason: The user did not request a layer workflow; the product has one composition.
- Evidence: `layersModule()` absent from `src/app/app-schema.ts`.

### Controls

- Decision: Sections Text (code + fontPicker), Placement, Flames, Wind, Embers, Fire Look and Background; Blend is the only product branch selector (Keep letters applies to Cut out only).
- Reason: Groups follow user tasks from the prototype tool; typography uses the atomic `fontPicker`; defaults reproduce the reference (Roboto Condensed 700, 192px on 1080², #D8D8D8 on #0B0B0B, 20° wind).
- Evidence: `src/app/burning/burning-controls.ts`, `burning-inventory.ts`; font chosen by measuring cap-height ratios against the reference ("HIGH RISK" 5.95 vs ≈5.9).

### Export

- Decision: Image export (PNG/JPG, 2K/4K/8K) by default plus user-requested video export (MP4/WebM, Current/4K); one shared `rasterFrameRenderer`.
- Reason: Image is the Toolcraft default; the user answered "Có, thêm xuất video MP4/WebM" to an explicit offer (transcript L1412).
- Evidence: `exportIntent` in `src/app/app-acceptance-data.ts`; `src/app/burning/burning-export.ts`.

### Performance

- Decision: Workload dimensions `preview-pixels` (runtime backing at the selected render scale, enforced ≤ 8192 px/edge and 67,108,864 px), `export-long-edge` (image resolution) and derived `export-pixels`; preview source rebuilds only on text/typography/height/base/angle/position/canvas changes; uniform-only sliders, timeline and viewport retain the GL program and source.
- Reason: Fragment cost is linear in backing pixels; the text mask scales with backing pixels while the flame source is fixed at 1024 px.
- Evidence: `src/app/app-performance.ts`, `burning-limits.ts`; paths derived with `deriveToolcraftPerformancePaths`; no measured performance was run (first delivery is functional only).

## Decision Trail

### Delivery 1 - Burning Type product

- Change ID: burning-type-initial
- Request: "Chuyển hiệu ứng sang" — port the burning-text effect (previously recreated in a standalone HTML/WebGL tool from the reference video) into this Toolcraft app; follow-up "Làm tiếp đầy đủ" to complete acceptance and delivery.
- Task type: Generated app porting with a motion reference, custom WebGL renderer, playback timeline and image/video export.
- User-visible result: Editable burning text with 1-bit wind-blown flames, embers and XOR cut-outs, a seamless 10 s loop on the timeline, PNG/JPG and MP4/WebM export.
- Source/reference checked: The reference video (10 s, 30 fps, 720²) via the protected reference study; the agent-authored prototype `~/Downloads/fc3a-frames/tool/index.html` as shader source; `e2e/fixtures/vgpu-physical-feedback` for current runtime API shapes.
- Reference inputs: `FDown.vn_Instagram_Video_Downloader_fc3a.mp4` (referenceId motion-reference-v1-01fdab09…ffe, studies motion-v1-0853415c… and motion-v1-39bf95cd…).
- Docs/contracts read: AGENTS.md, workflow.md, core/reference-study, core/runtime-boundary, assembly-workflow, core/control-selection, core/layout, core/performance, core/timeline-animation, core/setup-export, core/media-upload, core/slider-ranges, core/development-files, core/app-cover, schema-reference, component-rules, decision-contract, renderer-technique, performance, acceptance-testing.
- Contract rules applied: runtime-shell-required, canvas-no-app-ui, canvas-surface-preserved, infinity-canvas-scene-bounds, interaction-surface-ownership, timeline-mode-choice, timeline-enabled-behavior, controls-product-coverage, output-export-required, controls-section-inventory-required, renderer-technique-inventory, renderer-gpu-provider, renderer-view-interaction, video-reference-analysis, acceptance-product-observable, performance-coverage-levels, persistence-policy-explicit, workflow-required.
- View interaction intent: non-spatial — flat 2D composition, no camera.
- Interaction ownership: panel owns text content/position/wind angle (precise values, no handles over output); canvas owns viewport pan/zoom.
- Decision: New Toolcraft app (`mode: "new-toolcraft-app"`) whose behavioural authority is the motion reference; the HTML tool is an agent-authored intermediate, not a user-supplied reference app. The image/logo source mode of the prototype is deferred.
- Alternatives rejected: `reference-runtime-clone` of the HTML prototype (it is not a user reference and its grain/line-height/WebM recording semantics differ from Toolcraft-owned runtime behaviour); VGPU/WebGPU (no compute/feedback pressure); Canvas 2D (too slow per pixel); a sibling line-height slider (fontPicker owns line height).
- State/output mapping: `text.content` + `text.typography` + `text.positionY` → text mask (render resolution) and flame source field (1024 px, wind-dragged by `motion.windAngle`, reach `fire.height`, band `fire.base`); fire/wind/ember/appearance sliders → shader uniforms; timeline loop progress × duration × `motion.speed` → flame phase; `export.includeBackground`/`appearance.background` → runtime background; export renders the same frame at artifact resolution.
- Performance intent: ordinary-product-work
- Verification: Functional only — 33 product Vitest acceptance tests, 34 product/persistence Playwright acceptance tests (controls, typography parts, applicability, exports, Infinity, render scale, timeline loop, viewport, reference parity) passed locally, followed by the protected first-delivery gate; no measured performance was run.
- Risks: fontPicker's minimum line height (1.0 em) is looser than the reference leading (≈0.82 em), so the second line sits lower; grain applies to product pixels only.

### Change 2 - Image source upload

- Entry type: focused
- Change ID: burning-type-image-source
- Request: "Thêm function upload hình như ver cũ cho tôi"
- Changed owner: Source section (`src/app/burning/burning-controls.ts`), `burning-image.ts`, `burning-source.ts`, `burning-renderer.tsx`, `burning-export.ts`, `app-schema.ts` (`mediaSourceModule()`), acceptance rows `source.*` and the Text/Image applicability cases.
- User-visible result: A Burn from selector (Text / Image); Image shows a runtime FileDrop upload (with 90°/flip actions), Mask from (Alpha / Light / Dark) and Image size; the uploaded logo becomes the 1-bit burning mask in preview, PNG and video export.
- Verification: `npm run test:feature` for source.mode, source.image, source.image-mask, source.image-scale, text.content, text.typography and persistence.reload, product Vitest acceptance tests, then the protected delivery gate. Export/appearance/canvas browser tests that inspect decoded video now live directly in their domain spec files (the shared export module keeps fixtures only).
- Risks: Export reuses the bitmap decoded for the live preview and reports an error if an export starts before the upload finished decoding. `test:feature` selected for export rows alone can report Playwright-authority findings on direct `inspectToolcraftVideoDownload` calls depending on which specs are selected together (the full product spec set passes the same check).

### Change 3 - Saved app defaults

- Entry type: focused
- Change ID: burning-type-saved-defaults
- Request: "Tôi muốn set setting này làm setting default của toolcraft" (with `burning-type-settings.json` exported from the app)
- Changed owner: `src/app/app-defaults.json` (version-1 source defaults: values + 1080² finite canvas), `src/app/app-schema.test.ts`, `e2e/product-burning-support.ts`.
- User-visible result: A fresh workspace and Reset start from "befidie / ERA®26" in Krona One with the user's flame, wind, ember and appearance values; `canvas.renderScale` (runtime-owned, already 2) and `canvas.workspaceBackground` (not default-owned, already Dots) were left to the runtime.
- Verification: Defaults validated with the app's own `validateAppDefaults`; product Vitest suite and all product/persistence Playwright specs passed. Browser proofs import the authored reference composition through the real Import Settings action so reference parity no longer depends on saved defaults.
- Risks: None beyond the earlier entries.

### Change 4 - Morph into a second text or image

- Entry type: focused
- Change ID: burning-type-morph
- Request: "Tôi muốn có thêm morph text hoặc image để có thể blend vào phần lửa" — chosen approach: the burning shape melts into a second text/image over the timeline loop and back.
- Changed owner: Morph section (`burning-controls.ts`, inventory), `burning-values.ts` (morph settings, seamless weight), `burning-mask.ts` (signed distance fields), `burning-source.ts` (second shape), `burning-gl.ts` + `burning-shader.ts` (morph textures and blend), renderer/export wiring, pipeline targets, `morph.*` acceptance rows, `e2e/product-morph.spec.ts`.
- User-visible result: Morph to Off / Text / Image; Morph text (Source typography) or Morph image (upload with 90°/flip, Mask from, Image size); Hold (rest on each shape) and Melt (ragged edge plus flame flare during the change). The loop goes source → target → source with a raised-cosine weight, so it stays seamless; flames follow the blended flame fields, letters follow the blended distance field, and both ends show the crisp masks unchanged. Preview, PNG and video export share the same pass.
- Verification: product Vitest (morph rows, seamless weight, distance field); `npm run test:feature` for morph.mode, morph.text, morph.image, morph.image-mask, morph.image-scale, morph.hold and morph.melt (7 passed, includes a PNG export comparison); full product browser regression.
- Risks: The distance field is built at the 1024 px heat resolution, so mid-morph letter edges are softer than the crisp ends; turning Morph on rebuilds a second mask and two distance transforms once per source change.

### Change 5 - Burn into fire

- Entry type: focused
- Change ID: burning-type-burn-into-fire
- Request: "Tôi muốn khi cháy thì chữ bị morph effect blend vào lửa effect luôn chứ không phải transition morph." — keep the transition Morph and add a continuous melt of the letters into the flames.
- Changed owner: Burn Into Fire section (`dissolve.amount`, `dissolve.reach`) in `burning-controls.ts`/inventory/values, `burning-shader.ts` (letter melt), `burning-gl.ts` uniforms, pipeline uniform targets, acceptance rows, `e2e/product-dissolve.spec.ts`, `app-defaults.json` (Amount 0.45, Reach 0.45 for the saved default).
- User-visible result: Letter tops grow thin flame tongues cut from the wind-smeared flame source and get streaky burn holes, driven by the same seamless t / t − L noise blend as the flames, so letters and flames read as one burning shape that changes every frame. Works with images and with Morph (it follows the morph blend). Authored default Amount 0 keeps the reference look.
- Verification: product Vitest; `npm run test:feature` for dissolve.amount, dissolve.reach, morph.mode, text.content (10 passed); visual frames of the saved and reference compositions.
- Follow-up fix ("lửa bị clip cắt mất"): flat cuts removed — tongues taper to points with noise-varying length, the 8-bit falloff threshold is dithered, burn depth is ragged, and the letter outline ripples with a smooth heat-haze warp weighted by the flame-source field (letter bottoms stay crisp per Flame base).
- Risks: High Amount with large Reach can make the top line hard to read; the lower share of the text block excluded by Flame base does not melt.

## Evidence

- Source reviewed: src/app/app-schema.ts, src/app/app-composition.tsx, src/app/burning/burning-renderer.tsx, src/app/burning/burning-export.ts, src/app/burning/burning-pipeline.ts and the reference study evidence under src/app/reference-studies.
- Contract applied: runtime-shell-required, video-reference-analysis, output-export-required and performance-coverage-levels.
- Motion reference study: referenceId=motion-reference-v1-01fdab09a2cfb034ee3a28385dd3ffee5b1a653107f9b67052b604ff18464ffe; studyId=motion-v1-0853415c0517c12b24b44429ae16fa381b3175d90c6387fb7ccd85532c5f21d4; sourceSha256=ddded9c837d4fbe3bd32b63030b0b716734040f1d8e33591c895a2b00d2b7081; timingMode=seconds; contactSheetPath=src/app/reference-studies/motion-v1-0853415c0517c12b24b44429ae16fa381b3175d90c6387fb7ccd85532c5f21d4/contact-sheet.png; review=real-time,slowed
- Motion reference study: referenceId=motion-reference-v1-01fdab09a2cfb034ee3a28385dd3ffee5b1a653107f9b67052b604ff18464ffe; studyId=motion-v1-39bf95cde0ccb8b5e4070f6c759ce52d7e8b40326f5467857c91f252ad66f47f; sourceSha256=ddded9c837d4fbe3bd32b63030b0b716734040f1d8e33591c895a2b00d2b7081; timingMode=seconds; contactSheetPath=src/app/reference-studies/motion-v1-39bf95cde0ccb8b5e4070f6c759ce52d7e8b40326f5467857c91f252ad66f47f/contact-sheet.png; review=real-time
- Review method: all 300 decoded frames were inspected at their decoded timestamps (contact sheets, per-frame difference series and packet sizes); every detected change event lies on the 60-frame near-duplicate cadence of Instagram's frame-rate conversion and is classified as an encoding artifact; the 299→0 seam is the clip cut (edit boundary).
- Reference measurements: flames densest within ~120 px above the text (row densities 0.019–0.16 between y 320–560 at 720²), motion ≈4 px up / 6 px right per frame, per-frame change ≈3–4.8/255.
- The study was produced with ffmpeg 7.1 (imageio-ffmpeg) and ffprobe 6.1 (Eagle plugin) on PATH because ffmpeg 6.1 prints 6-significant-digit timestamps that fail the 1e-6 agreement check.

## Verification

- Renderer scheduling: headless Chromium renders WebGL through SwiftShader; an unbounded draw per timeline tick blocked the main thread (~900 ms per evaluate). Root cause was GPU back-pressure on gl submission, so preview drawing is coalesced to one draw per animation frame and skipped while a WebGL2 fence of the previous frame is unsignalled (main thread ~5 ms afterwards).
- Product boundary: auxiliary canvases use OffscreenCanvas; the viewport-gesture pause uses `useToolcraftViewportInteractionActive`; heat-field loops live in small helpers so the DOM-flow analysis does not exhaust.
- Build: `csstype` is pinned to 3.1.3 through `overrides` because csstype 3.2.4 adds CSS `pathLength: "none"`, which makes the copied timeline's framer-motion 11 styles fail `tsc`.
- Pre-existing framework script tests that also fail on a pristine generated starter in this environment: two pnpm-dependent tests (pnpm is not installed) and "Infinity mode recipe accepts exact restored dormant finite dimensions" (synthetic fixture lacks product output).
- App cover: `public/toolcraft/cover.png` exported by the app itself (16:9, 2K, paused at 0 s); settings in `app-cover-state.json`.

Protected receipts own commands, selectors, measurements and pass/fail evidence. Development checks: typecheck of product code, `vitest run src/app`, and agent-browser inspection comparing live frames and decoded PNG/MP4 exports with the reference.

## Risks

- Risk: Second line sits ~11% lower than the reference because fontPicker line height starts at 1.0 em.
- Risk: Fonts load from Google Fonts at runtime; offline use falls back to the system grotesk stack.
- Risk: Preview backing follows canvas size × DPR × Resolution scale but not viewport zoom, so zooming far in shows interpolated pixels.
