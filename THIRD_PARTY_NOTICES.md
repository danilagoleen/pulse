# Third-party notices (release candidate — verification pending)

PULSE own source licensing is separate from all third-party components. Below is a conservative inventory of installed npm packages and target-specific Rust dependencies; build/test dependencies may not ship. Full locally found licence/notice texts are indexed in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt). Do not treat a package manifest as proof of distribution rights.

MediaPipe Hands 0.4.1675469240 is Apache-2.0 according to official npm metadata and upstream repository. Its pinned JS/WASM/data/model files are copied verbatim; the JS header credits the Closure Library Authors. See https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE and https://www.npmjs.com/package/@mediapipe/hands. Exact model/packed asset notices still require release verification. The standard Apache-2.0 text is included in the aggregated texts.

Surge XT and Dexed are separately installed GPLv3 plug-ins, not included with PULSE. See https://github.com/surge-synthesizer/surge and https://github.com/asb2m10/dexed.

The optional local CHECK runtime uses separately obtained Python packages (NumPy, PyTorch and Dettato, whose installed 2.0.0 package declares Apache-2.0). None of these packages, their dependencies or model weights are bundled or redistributed. See [local CHECK setup](scripts/check-local.md).

| Component | License metadata | Source | Local texts |
|---|---|---|---|
| @acemir/cssom 0.9.31 [dev] | MIT | acemir/CSSOM | LICENSE.txt [e539937c489c4928] |
| @asamuzakjp/css-color 4.1.2 [dev] | MIT | git+https://github.com/asamuzaK/cssColor.git | LICENSE [2f11a643ac2dfffa] |
| lru-cache 11.2.6 [dev] | BlueOak-1.0.0 | git+ssh://git@github.com/isaacs/node-lru-cache.git | LICENSE.md [8a1af140fdfbf5af] |
| @asamuzakjp/dom-selector 6.8.1 [dev] | MIT | git+https://github.com/asamuzaK/domSelector.git | LICENSE [c2fe8edc65723125] |
| lru-cache 11.2.6 [dev] | BlueOak-1.0.0 | git+ssh://git@github.com/isaacs/node-lru-cache.git | LICENSE.md [8a1af140fdfbf5af] |
| @asamuzakjp/nwsapi 2.3.9 [dev] | MIT | git://github.com/dperini/nwsapi.git | LICENSE [9b0ffd74f2cde752] |
| @babel/code-frame 7.29.0 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/compat-data 7.29.0 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/core 7.29.0 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/generator 7.29.1 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/helper-compilation-targets 7.28.6 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/helper-globals 7.28.0 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/helper-module-imports 7.28.6 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/helper-module-transforms 7.28.6 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/helper-plugin-utils 7.28.6 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/helper-string-parser 7.27.1 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/helper-validator-identifier 7.28.5 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/helper-validator-option 7.27.1 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/helpers 7.28.6 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [4be9d87b56a30629] |
| @babel/parser 7.29.0 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [2e97627cb278aa75] |
| @babel/plugin-transform-react-jsx-self 7.27.1 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/plugin-transform-react-jsx-source 7.27.1 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/runtime 7.29.20 | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/template 7.28.6 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/traverse 7.29.0 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @babel/types 7.29.0 [dev] | MIT | https://github.com/babel/babel.git | LICENSE [117da2af0d4ce0fe] |
| @bramus/specificity 2.4.2 [dev] | MIT | git+https://github.com/bramus/specificity.git | LICENSE [ae842a63dd9bc829] |
| @csstools/color-helpers 6.0.2 [dev] | MIT-0 | git+https://github.com/csstools/postcss-plugins.git | LICENSE.md [947e32047a166cd0] |
| @csstools/css-calc 3.1.1 [dev] | MIT | git+https://github.com/csstools/postcss-plugins.git | LICENSE.md [d00d032f517721b4] |
| @csstools/css-color-parser 4.0.2 [dev] | MIT | git+https://github.com/csstools/postcss-plugins.git | LICENSE.md [d00d032f517721b4] |
| @csstools/css-parser-algorithms 4.0.0 [dev] | MIT | git+https://github.com/csstools/postcss-plugins.git | LICENSE.md [d00d032f517721b4] |
| @csstools/css-syntax-patches-for-csstree 1.0.28 [dev] | MIT-0 | git+https://github.com/csstools/postcss-plugins.git | LICENSE.md [947e32047a166cd0] |
| @csstools/css-tokenizer 4.0.0 [dev] | MIT | git+https://github.com/csstools/postcss-plugins.git | LICENSE.md [d00d032f517721b4] |
| @esbuild/darwin-arm64 0.27.3 | MIT | git+https://github.com/evanw/esbuild.git | REVIEW: none in package |
| @exodus/bytes 1.14.1 [dev] | MIT | git+https://github.com/ExodusOSS/bytes.git | LICENSE [dbffd380d59504ba] |
| @jridgewell/gen-mapping 0.3.13 | MIT | git+https://github.com/jridgewell/sourcemaps.git | LICENSE [769d154fbde32a91] |
| @jridgewell/remapping 2.3.5 | MIT | git+https://github.com/jridgewell/sourcemaps.git | LICENSE [769d154fbde32a91] |
| @jridgewell/resolve-uri 3.1.2 | MIT | https://github.com/jridgewell/resolve-uri | LICENSE [b8778b155bfde5a2] |
| @jridgewell/sourcemap-codec 1.5.5 | MIT | git+https://github.com/jridgewell/sourcemaps.git | LICENSE [769d154fbde32a91] |
| @jridgewell/trace-mapping 0.3.31 | MIT | git+https://github.com/jridgewell/sourcemaps.git | LICENSE [769d154fbde32a91] |
| @mediapipe/camera_utils 0.3.1675466862 | Apache-2.0 | https://registry.npmjs.org/@mediapipe/camera_utils/-/camera_utils-0.3.1675466862.tgz | REVIEW: none in package |
| @mediapipe/drawing_utils 0.3.1675466124 | Apache-2.0 | https://registry.npmjs.org/@mediapipe/drawing_utils/-/drawing_utils-0.3.1675466124.tgz | REVIEW: none in package |
| @mediapipe/hands 0.4.1675469240 | Apache-2.0 | https://registry.npmjs.org/@mediapipe/hands/-/hands-0.4.1675469240.tgz | REVIEW: none in package |
| @rolldown/pluginutils 1.0.0-beta.27 [dev] | MIT | git+https://github.com/rolldown/rolldown.git | LICENSE [23ecfff35a5a2e80] |
| @rollup/rollup-darwin-arm64 4.59.0 | MIT | git+https://github.com/rollup/rollup.git | REVIEW: none in package |
| @standard-schema/spec 1.1.0 [dev] | MIT | https://github.com/standard-schema/standard-schema | LICENSE [653b779005a3a4d6] |
| @tailwindcss/node 4.2.0 | MIT | https://github.com/tailwindlabs/tailwindcss.git | LICENSE [60e0b68c0f35c078] |
| @tailwindcss/oxide 4.2.0 | MIT | git+https://github.com/tailwindlabs/tailwindcss.git | LICENSE [60e0b68c0f35c078] |
| @tailwindcss/oxide-darwin-arm64 4.2.0 | MIT | git+https://github.com/tailwindlabs/tailwindcss.git | LICENSE [60e0b68c0f35c078] |
| @tailwindcss/vite 4.2.0 | MIT | https://github.com/tailwindlabs/tailwindcss.git | LICENSE [60e0b68c0f35c078] |
| @tauri-apps/api 2.10.1 | Apache-2.0 OR MIT | git+https://github.com/tauri-apps/tauri.git | LICENSE_APACHE-2.0 [0d542e0c8804e39a]; LICENSE_MIT [9dd42ea92cff2ede] |
| @tauri-apps/cli 2.10.0 [dev] | Apache-2.0 OR MIT | git+https://github.com/tauri-apps/tauri.git | LICENSE_APACHE-2.0 [0d542e0c8804e39a]; LICENSE_MIT [9dd42ea92cff2ede] |
| @tauri-apps/cli-darwin-arm64 2.10.0 [dev] | Apache-2.0 OR MIT | git+https://github.com/tauri-apps/tauri.git | REVIEW: none in package |
| @tauri-apps/plugin-opener 2.5.3 | MIT OR Apache-2.0 | https://github.com/tauri-apps/plugins-workspace | LICENSE.spdx [eb8a6c84630461b3] |
| @testing-library/dom 10.4.1 [dev] | MIT | https://github.com/testing-library/dom-testing-library | LICENSE [bf8fd38056b7606d] |
| @testing-library/react 16.3.2 [dev] | MIT | https://github.com/testing-library/react-testing-library | LICENSE [9680978280d50952] |
| @tonaljs/abc-notation 4.9.1 | MIT | https://registry.npmjs.org/@tonaljs/abc-notation/-/abc-notation-4.9.1.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/array 4.8.4 | MIT | https://registry.npmjs.org/@tonaljs/array/-/array-4.8.4.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/chord 6.1.2 | MIT | https://registry.npmjs.org/@tonaljs/chord/-/chord-6.1.2.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/chord-detect 4.9.1 | MIT | https://registry.npmjs.org/@tonaljs/chord-detect/-/chord-detect-4.9.1.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/chord-type 5.1.1 | MIT | https://registry.npmjs.org/@tonaljs/chord-type/-/chord-type-5.1.1.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/collection 4.9.0 | MIT | https://registry.npmjs.org/@tonaljs/collection/-/collection-4.9.0.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/core 5.0.2 | MIT | https://registry.npmjs.org/@tonaljs/core/-/core-5.0.2.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/duration-value 4.9.0 | MIT | https://registry.npmjs.org/@tonaljs/duration-value/-/duration-value-4.9.0.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/interval 5.1.0 | MIT | https://registry.npmjs.org/@tonaljs/interval/-/interval-5.1.0.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/key 4.11.2 | MIT | https://registry.npmjs.org/@tonaljs/key/-/key-4.11.2.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/midi 4.10.2 | MIT | https://registry.npmjs.org/@tonaljs/midi/-/midi-4.10.2.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/mode 4.9.2 | MIT | https://registry.npmjs.org/@tonaljs/mode/-/mode-4.9.2.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/note 4.12.1 | MIT | https://registry.npmjs.org/@tonaljs/note/-/note-4.12.1.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/pcset 4.10.1 | MIT | https://registry.npmjs.org/@tonaljs/pcset/-/pcset-4.10.1.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/pitch 5.0.2 | MIT | https://registry.npmjs.org/@tonaljs/pitch/-/pitch-5.0.2.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/pitch-distance 5.0.5 | MIT | https://registry.npmjs.org/@tonaljs/pitch-distance/-/pitch-distance-5.0.5.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/pitch-interval 6.1.0 | MIT | https://registry.npmjs.org/@tonaljs/pitch-interval/-/pitch-interval-6.1.0.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/pitch-note 6.1.0 | MIT | https://registry.npmjs.org/@tonaljs/pitch-note/-/pitch-note-6.1.0.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/progression 4.9.2 | MIT | https://registry.npmjs.org/@tonaljs/progression/-/progression-4.9.2.tgz | REVIEW: none in package |
| @tonaljs/range 4.9.2 | MIT | https://registry.npmjs.org/@tonaljs/range/-/range-4.9.2.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/rhythm-pattern 1.0.0 | MIT | https://registry.npmjs.org/@tonaljs/rhythm-pattern/-/rhythm-pattern-1.0.0.tgz | REVIEW: none in package |
| @tonaljs/roman-numeral 4.9.1 | MIT | https://registry.npmjs.org/@tonaljs/roman-numeral/-/roman-numeral-4.9.1.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/scale 4.13.4 | MIT | https://registry.npmjs.org/@tonaljs/scale/-/scale-4.13.4.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/scale-type 4.9.2 | MIT | https://registry.npmjs.org/@tonaljs/scale-type/-/scale-type-4.9.2.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/time-signature 4.9.0 | MIT | https://registry.npmjs.org/@tonaljs/time-signature/-/time-signature-4.9.0.tgz | LICENSE [0ff1a12a0f689d1a] |
| @tonaljs/voice-leading 5.1.2 | MIT | https://registry.npmjs.org/@tonaljs/voice-leading/-/voice-leading-5.1.2.tgz | LICENSE [37584977f692d8fb] |
| @tonaljs/voicing 5.1.3 | MIT | https://registry.npmjs.org/@tonaljs/voicing/-/voicing-5.1.3.tgz | LICENSE [37584977f692d8fb] |
| @tonaljs/voicing-dictionary 5.1.3 | MIT | https://registry.npmjs.org/@tonaljs/voicing-dictionary/-/voicing-dictionary-5.1.3.tgz | LICENSE [37584977f692d8fb] |
| @types/aria-query 5.0.4 [dev] | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/babel__core 7.20.5 [dev] | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/babel__generator 7.27.0 [dev] | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/babel__template 7.4.4 [dev] | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/babel__traverse 7.28.0 [dev] | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/chai 5.2.3 [dev] | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/deep-eql 4.0.2 [dev] | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/estree 1.0.8 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/react 19.2.14 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/react-dom 19.2.3 [dev] | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @types/react-reconciler 0.32.3 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| @vitejs/plugin-react 4.7.0 [dev] | MIT | git+https://github.com/vitejs/vite-plugin-react.git | LICENSE [29b68325fe026047] |
| @vitest/expect 4.0.18 [dev] | MIT | git+https://github.com/vitest-dev/vitest.git | LICENSE [04575fc5bfae19a9] |
| @vitest/mocker 4.0.18 [dev] | MIT | git+https://github.com/vitest-dev/vitest.git | LICENSE [04575fc5bfae19a9] |
| @vitest/pretty-format 4.0.18 [dev] | MIT | git+https://github.com/vitest-dev/vitest.git | LICENSE [04575fc5bfae19a9] |
| @vitest/runner 4.0.18 [dev] | MIT | git+https://github.com/vitest-dev/vitest.git | LICENSE [04575fc5bfae19a9] |
| @vitest/snapshot 4.0.18 [dev] | MIT | git+https://github.com/vitest-dev/vitest.git | LICENSE [04575fc5bfae19a9] |
| @vitest/spy 4.0.18 [dev] | MIT | git+https://github.com/vitest-dev/vitest.git | LICENSE [04575fc5bfae19a9] |
| @vitest/utils 4.0.18 [dev] | MIT | git+https://github.com/vitest-dev/vitest.git | LICENSE [04575fc5bfae19a9] |
| agent-base 7.1.4 [dev] | MIT | https://github.com/TooTallNate/proxy-agents.git | LICENSE [8d8c55319c7729d5] |
| ansi-regex 5.0.1 [dev] | MIT | chalk/ansi-regex | license [48da2f39e100d408] |
| ansi-styles 5.2.0 [dev] | MIT | chalk/ansi-styles | license [48da2f39e100d408] |
| aria-query 5.3.0 [dev] | Apache-2.0 | git+https://github.com/A11yance/aria-query.git | LICENSE [c8df456c7ccba74b] |
| assertion-error 2.0.1 [dev] | MIT | git@github.com:chaijs/assertion-error.git | LICENSE [2130216d5ab4c021] |
| automation-events 7.1.19 | MIT | https://github.com/chrisguttandin/automation-events.git | LICENSE [04238a17c611b988] |
| baseline-browser-mapping 2.10.0 [dev] | Apache-2.0 | git+https://github.com/web-platform-dx/baseline-browser-mapping.git | LICENSE.txt [c71d239df91726fc] |
| bidi-js 1.0.3 [dev] | MIT | https://github.com/lojjic/bidi-js.git | LICENSE.txt [49d4d143fed599de] |
| browserslist 4.28.1 [dev] | MIT | browserslist/browserslist | LICENSE [f25bf9bf3ae8984b] |
| caniuse-lite 1.0.30001772 [dev] | CC-BY-4.0 | browserslist/caniuse-lite | LICENSE [fd3a263fe19ed8fa] |
| chai 6.2.2 [dev] | MIT | https://github.com/chaijs/chai | LICENSE [b181da80336ff9dd] |
| convert-source-map 2.0.0 [dev] | MIT | git://github.com/thlorenz/convert-source-map.git | LICENSE [1fa6ee8bb95a81ae] |
| css-tree 3.1.0 [dev] | MIT | csstree/csstree | LICENSE [a7d4ce7343a169d6] |
| cssstyle 6.0.2 [dev] | MIT | git+https://github.com/jsdom/cssstyle.git | LICENSE [768faff9f6908c78] |
| lru-cache 11.2.6 [dev] | BlueOak-1.0.0 | git+ssh://git@github.com/isaacs/node-lru-cache.git | LICENSE.md [8a1af140fdfbf5af] |
| csstype 3.2.3 | MIT | https://github.com/frenic/csstype | LICENSE [11d55bd4541c75ee] |
| data-urls 7.0.0 [dev] | MIT | git+https://github.com/jsdom/data-urls.git | LICENSE.txt [528eec83cb836a0a] |
| debug 4.4.3 [dev] | MIT | git://github.com/debug-js/debug.git | LICENSE [3a61c6c96caf5c1d] |
| decimal.js 10.6.0 [dev] | MIT | https://github.com/MikeMcl/decimal.js.git | LICENCE.md [a0df2307b3288032] |
| dequal 2.0.3 [dev] | MIT | lukeed/dequal | license [306fa513e39b23a6] |
| detect-libc 2.1.2 | Apache-2.0 | git://github.com/lovell/detect-libc.git | LICENSE [b40930bbcf80744c] |
| dom-accessibility-api 0.5.16 [dev] | MIT | https://github.com/eps1lon/dom-accessibility-api.git | LICENSE.md [0ffe67fe630169de] |
| electron-to-chromium 1.5.302 [dev] | ISC | git+https://github.com/kilian/electron-to-chromium.git | LICENSE [25ba5c59dad3e0dd] |
| enhanced-resolve 5.19.0 | MIT | git://github.com/webpack/enhanced-resolve.git | LICENSE [9068a8782d2fb4c6] |
| entities 6.0.1 [dev] | BSD-2-Clause | git://github.com/fb55/entities.git | LICENSE [cb992345949ccd6e] |
| es-module-lexer 1.7.0 [dev] | MIT | git+https://github.com/guybedford/es-module-lexer.git | LICENSE [8a4b6c44eebfb026] |
| esbuild 0.27.3 | MIT | git+https://github.com/evanw/esbuild.git | LICENSE.md [b40ec5baec7bb34f] |
| escalade 3.2.0 [dev] | MIT | lukeed/escalade | license [9a9edad7baae5262] |
| estree-walker 3.0.3 [dev] | MIT | https://github.com/Rich-Harris/estree-walker | LICENSE [8a6dcbabe7179f9c] |
| expect-type 1.3.0 [dev] | Apache-2.0 | https://github.com/mmkal/expect-type.git | LICENSE [7c6cc83c84eaa249] |
| fdir 6.5.0 | MIT | git+https://github.com/thecodrr/fdir.git | LICENSE [9a39f2aadab11a36] |
| fsevents 2.3.3 | MIT | https://github.com/fsevents/fsevents.git | LICENSE [2a8a5d6197bb97a0] |
| gensync 1.0.0-beta.2 [dev] | MIT | https://github.com/loganfsmyth/gensync.git | LICENSE [e3a956681ee067f9] |
| graceful-fs 4.2.11 | ISC | https://github.com/isaacs/node-graceful-fs | LICENSE [f65c5d9f22a317b2] |
| html-encoding-sniffer 6.0.0 [dev] | MIT | git+https://github.com/jsdom/html-encoding-sniffer.git | LICENSE.txt [528eec83cb836a0a] |
| http-proxy-agent 7.0.2 [dev] | MIT | https://github.com/TooTallNate/proxy-agents.git | LICENSE [71368fd0f5b41291] |
| https-proxy-agent 7.0.6 [dev] | MIT | https://github.com/TooTallNate/proxy-agents.git | LICENSE [8d8c55319c7729d5] |
| is-potential-custom-element-name 1.0.1 [dev] | MIT | https://github.com/mathiasbynens/is-potential-custom-element-name.git | LICENSE-MIT.txt [483acb265f182907] |
| its-fine 2.0.0 | MIT | https://github.com/pmndrs/its-fine | LICENSE [643123eeb38f154d] |
| @types/react-reconciler 0.28.9 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped.git | LICENSE [c2cfccb812fe4821] |
| jiti 2.6.1 | MIT | unjs/jiti | LICENSE [46231df5a7733c3f] |
| js-tokens 4.0.0 [dev] | MIT | lydell/js-tokens | LICENSE [2213d91c606205c7] |
| jsdom 28.1.0 [dev] | MIT | git+https://github.com/jsdom/jsdom.git | LICENSE.txt [242d37e7cab25cba] |
| jsesc 3.1.0 [dev] | MIT | https://github.com/mathiasbynens/jsesc.git | LICENSE-MIT.txt [483acb265f182907] |
| json5 2.2.3 [dev] | MIT | git+https://github.com/json5/json5.git | LICENSE.md [53e59feb13058722] |
| konva 10.2.0 | MIT | git://github.com/konvajs/konva.git | LICENSE [7190132c82df3024] |
| lightningcss 1.31.1 | MPL-2.0 | https://github.com/parcel-bundler/lightningcss.git | LICENSE [5eba353fe5076ac3] |
| lightningcss-darwin-arm64 1.31.1 | MPL-2.0 | https://github.com/parcel-bundler/lightningcss.git | LICENSE [5eba353fe5076ac3] |
| lru-cache 5.1.1 [dev] | ISC | git://github.com/isaacs/node-lru-cache.git | LICENSE [4ec3d4c66cd87f5c] |
| lucide-react 0.575.0 | ISC | https://github.com/lucide-icons/lucide.git | LICENSE [668dcc52803480e0] |
| lz-string 1.5.0 [dev] | MIT | https://github.com/pieroxy/lz-string.git | LICENSE [433fc9dfe659dbfb] |
| magic-string 0.30.21 | MIT | git+https://github.com/Rich-Harris/magic-string.git | LICENSE [1cbe51b907662f6c] |
| mdn-data 2.12.2 [dev] | CC0-1.0 | https://github.com/mdn/data.git | LICENSE [36ffd9dc085d529a] |
| ms 2.1.3 [dev] | MIT | vercel/ms | license.md [1662fae9b5314d11] |
| nanoid 3.3.11 | MIT | ai/nanoid | LICENSE [da4db1480d9beea3] |
| node-releases 2.0.27 [dev] | MIT | git+https://github.com/chicoxyzzy/node-releases.git | LICENSE [3706296ed6118881] |
| obug 2.1.1 [dev] | MIT | git+https://github.com/sxzz/obug.git | LICENSE [ee48679d379ca6b4] |
| parse5 8.0.0 [dev] | MIT | git://github.com/inikulin/parse5.git | LICENSE [8c535800331e1e44] |
| pathe 2.0.3 [dev] | MIT | unjs/pathe | LICENSE [52e92576851154ba] |
| picocolors 1.1.1 | ISC | alexeyraspopov/picocolors | LICENSE [6582629e29794668] |
| picomatch 4.0.3 | MIT | micromatch/picomatch | LICENSE [d0cd141b0c322fde] |
| postcss 8.5.6 | MIT | postcss/postcss | LICENSE [c4630ac8b89cb317] |
| pretty-format 27.5.1 [dev] | MIT | https://github.com/facebook/jest.git | LICENSE [52412d7bc7ce4157] |
| punycode 2.3.1 [dev] | MIT | https://github.com/mathiasbynens/punycode.js.git | LICENSE-MIT.txt [483acb265f182907] |
| react 19.2.4 | MIT | https://github.com/facebook/react.git | LICENSE [da6d3703ed11cbe4] |
| react-dom 19.2.4 | MIT | https://github.com/facebook/react.git | LICENSE [da6d3703ed11cbe4] |
| react-is 17.0.2 [dev] | MIT | https://github.com/facebook/react.git | LICENSE [52412d7bc7ce4157] |
| react-konva 19.2.2 | MIT | git@github.com:konvajs/react-konva.git | LICENSE [0874c25d40dcf71f] |
| react-reconciler 0.33.0 | MIT | https://github.com/facebook/react.git | LICENSE [da6d3703ed11cbe4] |
| react-refresh 0.17.0 [dev] | MIT | https://github.com/facebook/react.git | LICENSE [da6d3703ed11cbe4] |
| require-from-string 2.0.2 [dev] | MIT | floatdrop/require-from-string | license [6ee0feb1f6ef996f] |
| rollup 4.59.0 | MIT | git+https://github.com/rollup/rollup.git | LICENSE.md [fa1bd040c5bdeefe] |
| saxes 6.0.0 [dev] | ISC | https://github.com/lddubeau/saxes.git | REVIEW: none in package |
| scheduler 0.27.0 | MIT | https://github.com/facebook/react.git | LICENSE [da6d3703ed11cbe4] |
| semver 6.3.1 [dev] | ISC | https://github.com/npm/node-semver.git | LICENSE [4ec3d4c66cd87f5c] |
| siginfo 2.0.0 [dev] | ISC | git+https://github.com/emilbayes/siginfo.git | LICENSE [3bdddf0b9b08aaa2] |
| source-map-js 1.2.1 | BSD-3-Clause | 7rulnik/source-map-js | LICENSE [6cb0631f71c77497] |
| stackback 0.0.2 [dev] | MIT | git://github.com/shtylman/node-stackback.git | REVIEW: none in package |
| standardized-audio-context 25.3.77 | MIT | https://github.com/chrisguttandin/standardized-audio-context.git | LICENSE [8d1fa516b18bd6ed] |
| std-env 3.10.0 [dev] | MIT | unjs/std-env | LICENCE [a6f36438e46fb911] |
| symbol-tree 3.2.4 [dev] | MIT | https://github.com/jsdom/js-symbol-tree.git | LICENSE [9ea1eccdabe46976] |
| tailwindcss 4.2.0 | MIT | https://github.com/tailwindlabs/tailwindcss.git | LICENSE [60e0b68c0f35c078] |
| tapable 2.3.0 | MIT | http://github.com/webpack/tapable.git | LICENSE [824ef6c33ae5ecbb] |
| tinybench 2.9.0 [dev] | MIT | tinylibs/tinybench | LICENSE [cebc084d54e6dd99] |
| tinyexec 1.0.2 [dev] | MIT | git+https://github.com/tinylibs/tinyexec.git | LICENSE [f95f668fe64081dd] |
| tinyglobby 0.2.15 | MIT | git+https://github.com/SuperchupuDev/tinyglobby.git | LICENSE [22c68811e174cbbf] |
| tinyrainbow 3.0.3 [dev] | MIT | git+https://github.com/tinylibs/tinyrainbow.git | LICENCE [cebc084d54e6dd99] |
| tldts 7.0.23 [dev] | MIT | git+ssh://git@github.com/remusao/tldts.git | LICENSE [c64182d48160db94] |
| tldts-core 7.0.23 [dev] | MIT | git+ssh://git@github.com/remusao/tldts.git | LICENSE [c64182d48160db94] |
| tonal 6.4.3 | MIT | https://github.com/tonaljs/tonal.git | LICENSE [0ff1a12a0f689d1a] |
| tone 15.1.22 | MIT | https://github.com/Tonejs/Tone.js.git | LICENSE.md [391ed5af60b7b5d1] |
| tough-cookie 6.0.0 [dev] | BSD-3-Clause | git://github.com/salesforce/tough-cookie.git | LICENSE [22ec6791c91ba42c] |
| tr46 6.0.0 [dev] | MIT | git+https://github.com/jsdom/tr46.git | LICENSE.md [499d6d466d064e04] |
| tslib 2.9.1 | 0BSD | https://github.com/Microsoft/tslib.git | CopyrightNotice.txt [72ba857a2d06a6d4]; LICENSE.txt [0e8d2550baea17eb] |
| typescript 5.8.3 [dev] | Apache-2.0 | https://github.com/microsoft/TypeScript.git | LICENSE.txt [a5e9f9b1575301c7] |
| undici 7.22.0 [dev] | MIT | git+https://github.com/nodejs/undici.git | LICENSE [a6db8096b2707bc0] |
| update-browserslist-db 1.2.3 [dev] | MIT | browserslist/update-db | LICENSE [c414dde36704bd9c] |
| vite 7.3.1 | MIT | git+https://github.com/vitejs/vite.git | LICENSE.md [2ef0b8a67599690e] |
| vitest 4.0.18 [dev] | MIT | git+https://github.com/vitest-dev/vitest.git | LICENSE.md [addb0e18ef4b689d] |
| w3c-xmlserializer 5.0.0 [dev] | MIT | jsdom/w3c-xmlserializer | LICENSE.md [ab654de803cdaa9e] |
| webidl-conversions 8.0.1 [dev] | BSD-2-Clause | git+https://github.com/jsdom/webidl-conversions.git | LICENSE.md [a889cc4dbee2ae17] |
| whatwg-mimetype 5.0.0 [dev] | MIT | jsdom/whatwg-mimetype | LICENSE.txt [528eec83cb836a0a] |
| whatwg-url 16.0.1 [dev] | MIT | git+https://github.com/jsdom/whatwg-url.git | LICENSE.txt [db480f236292a093] |
| why-is-node-running 2.3.0 [dev] | MIT | https://github.com/mafintosh/why-is-node-running.git | LICENSE [6a134e51aa31496c] |
| xml-name-validator 5.0.0 [dev] | Apache-2.0 | jsdom/xml-name-validator | LICENSE.txt [a6cba85bc92e0cff] |
| xmlchars 2.2.0 [dev] | MIT | https://github.com/lddubeau/xmlchars.git | LICENSE [45d196313c2647d3] |
| yallist 3.1.1 [dev] | ISC | git+https://github.com/isaacs/yallist.git | LICENSE [4ec3d4c66cd87f5c] |
| base64 0.22.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/marshallpierce/rust-base64 | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [0dd882e53de11566] |
| midir 0.10.3 [Rust macOS graph] | MIT | https://github.com/Boddlnagg/midir | LICENSE [6fe6f623b1fa80e9] |
| bitflags 1.3.2 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/bitflags/bitflags | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [6485b8ed310d3f03] |
| coremidi 0.8.0 [Rust macOS graph] | MIT | https://github.com/chris-zen/coremidi | LICENSE [c1c457e1b2794c90] |
| block 0.1.6 [Rust macOS graph] | MIT | http://github.com/SSheldon/rust-block | REVIEW: none in package |
| core-foundation 0.9.4 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [62065228e42caebc] |
| core-foundation-sys 0.8.7 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [62065228e42caebc] |
| libc 0.2.182 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/libc | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [123a331b5dbf04c3] |
| coremidi-sys 3.2.0 [Rust macOS graph] | MIT | https://github.com/jonas-k/coremidi-sys | LICENSE [9e3de4600052da55] |
| objc2 0.6.3 [Rust macOS graph] | MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-encode 4.1.0 [Rust macOS graph] | MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-exception-helper 0.1.1 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| cc 1.2.56 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [378f5840b258e277] |
| find-msvc-tools 0.1.9 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [378f5840b258e277] |
| shlex 1.3.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/comex/rust-shlex | LICENSE-APACHE [553fffcd9b1cb158]; LICENSE-MIT [4455bf75a9115410] |
| objc2-app-kit 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| bitflags 2.11.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/bitflags/bitflags | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [6485b8ed310d3f03] |
| serde_core 1.0.228 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/serde-rs/serde | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| block2 0.6.2 [Rust macOS graph] | MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-cloud-kit 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-foundation 0.3.2 [Rust macOS graph] | MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-core-foundation 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-core-data 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-core-graphics 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-core-image 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-core-text 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-core-video 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-quartz-core 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| serde 1.0.228 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/serde-rs/serde | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| serde_derive 1.0.228 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/serde-rs/serde | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| proc-macro2 1.0.106 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/proc-macro2 | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| unicode-ident 1.0.24 [Rust macOS graph] | (MIT OR Apache-2.0) AND Unicode-3.0 | https://github.com/dtolnay/unicode-ident | LICENSE-UNICODE [f7db81051789b729]; LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| quote 1.0.44 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/quote | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| syn 2.0.117 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/syn | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| serde_json 1.0.149 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/serde-rs/json | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| itoa 1.0.17 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/itoa | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| memchr 2.8.0 [Rust macOS graph] | Unlicense OR MIT | https://github.com/BurntSushi/memchr | COPYING [01c266bced4a434d]; LICENSE-MIT [0f96a83840e146e4] |
| zmij 1.0.21 [Rust macOS graph] | MIT | https://github.com/dtolnay/zmij | LICENSE-MIT [23f18e03dc49df91] |
| tauri 2.10.2 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri | LICENSE_APACHE-2.0 [0d542e0c8804e39a]; LICENSE_MIT [9dd42ea92cff2ede] |
| anyhow 1.0.102 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/anyhow | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| cookie 0.18.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/SergioBenitez/cookie-rs | LICENSE-APACHE [2773e20df8f4c52a]; LICENSE-MIT [f28420c1906af38b] |
| time 0.3.47 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/time-rs/time | LICENSE-Apache [0d542e0c8804e39a]; LICENSE-MIT [2537228d9a1b44a5] |
| deranged 0.5.8 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/jhpratt/deranged | LICENSE-Apache [edd65bdd88957a20]; LICENSE-MIT [231c837c45eb53f1] |
| powerfmt 0.2.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/jhpratt/powerfmt | LICENSE-Apache [155420c6403d4e0f]; LICENSE-MIT [070dbc7dda03a292] |
| num-conv 0.2.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/jhpratt/num-conv | LICENSE-Apache [c0fd5f9df8d17e13]; LICENSE-MIT [af85fff507d80e6c] |
| time-core 0.1.8 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/time-rs/time | LICENSE-Apache [0d542e0c8804e39a]; LICENSE-MIT [2537228d9a1b44a5] |
| time-macros 0.2.27 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/time-rs/time | LICENSE-Apache [0d542e0c8804e39a]; LICENSE-MIT [2537228d9a1b44a5] |
| version_check 0.9.5 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/SergioBenitez/version_check | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [b7e650f3fce5c532] |
| dirs 6.0.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/soc/dirs-rs | LICENSE-APACHE [d3174ad63e721d4c]; LICENSE-MIT [6a2e0ade09a7d5f8] |
| dirs-sys 0.5.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dirs-dev/dirs-sys-rs | LICENSE-APACHE [d3174ad63e721d4c]; LICENSE-MIT [6a2e0ade09a7d5f8] |
| option-ext 0.2.0 [Rust macOS graph] | MPL-2.0 | https://github.com/soc/option-ext.git | LICENSE.txt [66a3107d5ad6a058] |
| dunce 1.0.5 [Rust macOS graph] | CC0-1.0 OR MIT-0 OR Apache-2.0 | https://gitlab.com/kornelski/dunce | LICENSE [a2010f343487d3f7] |
| embed_plist 1.2.2 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/nvzqz/embed-plist-rs | LICENSE-APACHE [cfc7749b96f63bd3]; LICENSE-MIT [daacc37f680c7dd0] |
| getrandom 0.3.4 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom | LICENSE-APACHE [aaff376532ea30a0]; LICENSE-MIT [29e9fe5074bd27e0] |
| cfg-if 1.0.4 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/cfg-if | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [378f5840b258e277] |
| glob 0.3.3 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/glob | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [6485b8ed310d3f03] |
| heck 0.5.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/withoutboats/heck | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [7b63ecd5f1902af1] |
| http 1.4.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/hyperium/http | LICENSE-APACHE [8bb1b50b0e5c9399]; LICENSE-MIT [dc91f8200e4b2a1f] |
| bytes 1.11.1 [Rust macOS graph] | MIT | https://github.com/tokio-rs/bytes | LICENSE [45f522cacecb1023] |
| log 0.4.29 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/log | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [6485b8ed310d3f03] |
| mime 0.3.17 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/hyperium/mime | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [df9cfd06d8a44d9a] |
| muda 0.17.1 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/amrbashir/muda | LICENSE-APACHE [a60eea8175145316]; LICENSE.spdx [b99f9d43803f2ac9]; LICENSE-MIT [2ab5537b8c0cb1d4] |
| crossbeam-channel 0.5.15 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/crossbeam-rs/crossbeam | LICENSE-THIRD-PARTY [b16db96b93b1d7cf]; LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [5734ed989dfca1f6] |
| crossbeam-utils 0.8.21 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/crossbeam-rs/crossbeam | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [5734ed989dfca1f6] |
| dpi 0.1.2 [Rust macOS graph] | Apache-2.0 AND MIT | https://github.com/rust-windowing/winit | LICENSE [6dc0e068dcf3a5bc]; LICENSE-LIBM-MIT [9eff396a99bafd20] |
| keyboard-types 0.7.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/pyfisch/keyboard-types | LICENSE-APACHE [769f80b5bcb42ed0]; LICENSE-MIT [31dbbab009f1b2e5] |
| unicode-segmentation 1.12.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/unicode-rs/unicode-segmentation | LICENSE-APACHE [a60eea8175145316]; COPYRIGHT [23860c2a7b5d96b2]; LICENSE-MIT [7b63ecd5f1902af1] |
| once_cell 1.21.3 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/matklad/once_cell | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [23f18e03dc49df91] |
| png 0.17.16 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/image-rs/image-png | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [eaf40297c75da471] |
| crc32fast 1.5.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/srijs/rust-crc32fast | LICENSE-APACHE [c6596eb7be8581c1]; LICENSE-MIT [61d383b05b87d78f] |
| fdeflate 0.3.7 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/image-rs/fdeflate | LICENSE-APACHE [0d542e0c8804e39a]; LICENSE-MIT [c77a4cf9da729987] |
| simd-adler32 0.3.8 [Rust macOS graph] | MIT | https://github.com/mcountryman/simd-adler32 | LICENSE.md [42a35170233e83e1] |
| flate2 1.1.9 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/flate2-rs | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [025436edff4cfcdd] |
| miniz_oxide 0.8.9 [Rust macOS graph] | MIT OR Zlib OR Apache-2.0 | https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide | LICENSE-MIT.md [799e9ca9d179295e]; LICENSE-ZLIB.md [0a54e647fe541046]; LICENSE [4108245a1f2df9d4]; LICENSE-APACHE.md [0d542e0c8804e39a] |
| adler2 2.0.1 [Rust macOS graph] | 0BSD OR MIT OR Apache-2.0 | https://github.com/oyvindln/adler2 | LICENSE-APACHE [8ada45cd9f843acf]; LICENSE-0BSD [861399f8c21c042b]; LICENSE-MIT [23f18e03dc49df91] |
| thiserror 2.0.18 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| thiserror-impl 2.0.18 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| objc2-web-kit 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-javascript-core 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| objc2-security 0.3.2 [Rust macOS graph] | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 | REVIEW: none in package |
| percent-encoding 2.3.2 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/rust-url/ | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [b38f11f6096706e6] |
| plist 1.8.0 [Rust macOS graph] | MIT | https://github.com/ebarnard/rust-plist/ | LICENCE [5b0ae40d1a35f7ae] |
| indexmap 2.13.0 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/indexmap-rs/indexmap | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [ecc269ef87fd38a1] |
| equivalent 1.0.2 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/indexmap-rs/equivalent | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [7365cc8878a1d7ce] |
| hashbrown 0.16.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/hashbrown | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [ff8f68cb076caf8c] |
| quick-xml 0.38.4 [Rust macOS graph] | MIT | https://github.com/tafia/quick-xml | LICENSE-MIT.md [f0cf9b1c62bbe3bd] |
| raw-window-handle 0.6.2 [Rust macOS graph] | MIT OR Apache-2.0 OR Zlib | https://github.com/rust-windowing/raw-window-handle | LICENSE-MIT.md [9c5a80639a57c1c9]; LICENSE-ZLIB.md [ae895c8576e682f3]; LICENSE-APACHE.md [0d542e0c8804e39a] |
| serde_repr 0.1.20 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/serde-repr | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| serialize-to-javascript 0.1.2 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/chippers/serialize-to-javascript | LICENSE-APACHE [c71d239df91726fc]; LICENSE-MIT [e53a7165e8bc3ced] |
| serialize-to-javascript-impl 0.1.2 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/chippers/serialize-to-javascript | LICENSE-APACHE [c71d239df91726fc]; LICENSE-MIT [e53a7165e8bc3ced] |
| tauri-macros 2.5.4 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri | LICENSE_APACHE-2.0 [0d542e0c8804e39a]; LICENSE_MIT [9dd42ea92cff2ede] |
| tauri-codegen 2.5.4 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri | LICENSE_APACHE-2.0 [0d542e0c8804e39a]; LICENSE_MIT [9dd42ea92cff2ede] |
| brotli 8.0.2 [Rust macOS graph] | BSD-3-Clause AND MIT | https://github.com/dropbox/rust-brotli | LICENSE.MIT [3d180008e36922a4] |
| alloc-no-stdlib 2.0.4 [Rust macOS graph] | BSD-3-Clause | https://github.com/dropbox/rust-alloc-no-stdlib | LICENSE [c0c56f26d9c051ca] |
| alloc-stdlib 0.2.2 [Rust macOS graph] | BSD-3-Clause | https://github.com/dropbox/rust-alloc-no-stdlib | REVIEW: none in package |
| brotli-decompressor 5.0.0 [Rust macOS graph] | BSD-3-Clause/MIT | https://github.com/dropbox/rust-brotli-decompressor | LICENSE [c0c56f26d9c051ca] |
| ico 0.5.0 [Rust macOS graph] | MIT | https://github.com/mdsteele/rust-ico | LICENSE [41ca90213441b294] |
| byteorder 1.5.0 [Rust macOS graph] | Unlicense OR MIT | https://github.com/BurntSushi/byteorder | COPYING [01c266bced4a434d]; LICENSE-MIT [0f96a83840e146e4] |
| json-patch 3.0.1 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/idubrov/json-patch | LICENSE-APACHE [b40930bbcf80744c]; LICENSE-MIT [87f7527b10663377] |
| jsonptr 0.6.3 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/chanced/jsonptr | LICENSE-APACHE [2cf31f2ae7f3feba]; LICENSE-MIT [2bc107bdc18a7426] |
| thiserror 1.0.69 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| thiserror-impl 1.0.69 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| semver 1.0.27 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/semver | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| sha2 0.10.9 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/RustCrypto/hashes | LICENSE-APACHE [a9040321c3712d8f]; LICENSE-MIT [b4eb00df6e2a4d22] |
| cpufeatures 0.2.17 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils | LICENSE-APACHE [a9040321c3712d8f]; LICENSE-MIT [ae9baa7beea91027] |
| digest 0.10.7 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits | LICENSE-APACHE [a9040321c3712d8f]; LICENSE-MIT [9e0dfd2dd4173a53] |
| block-buffer 0.10.4 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils | LICENSE-APACHE [a9040321c3712d8f]; LICENSE-MIT [d5c22aa3118d240e] |
| generic-array 0.14.7 [Rust macOS graph] | MIT | https://github.com/fizyk20/generic-array.git | LICENSE [ad4fcfaf8d5b12b9] |
| typenum 1.19.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/paholg/typenum | LICENSE-APACHE [516b24e051bf5630]; LICENSE [db11fec9946737df]; LICENSE-MIT [a825bd853ab71619] |
| crypto-common 0.1.7 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits | LICENSE-APACHE [a9040321c3712d8f]; LICENSE-MIT [3521672491a34794] |
| tauri-utils 2.8.2 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri | LICENSE_APACHE-2.0 [0d542e0c8804e39a]; LICENSE_MIT [9dd42ea92cff2ede] |
| cargo_metadata 0.19.2 [Rust macOS graph] | MIT | https://github.com/oli-obk/cargo_metadata | LICENSE-MIT [23f18e03dc49df91] |
| camino 1.2.2 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/camino-rs/camino | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [23f18e03dc49df91] |
| cargo-platform 0.1.9 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/cargo | LICENSE-APACHE [8ada45cd9f843acf]; LICENSE-MIT [23f18e03dc49df91] |
| ctor 0.2.9 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/mmastrac/rust-ctor | LICENSE-APACHE [a8ad31b1c3f40dca]; LICENSE-MIT [bccaa8b6c09f94e8] |
| html5ever 0.29.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/html5ever | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [86dd7f026f916daf] |
| mac 0.1.1 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/reem/rust-mac.git | REVIEW: none in package |
| markup5ever 0.14.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/html5ever | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [86dd7f026f916daf] |
| phf 0.11.3 [Rust macOS graph] | MIT | https://github.com/rust-phf/rust-phf | LICENSE [0ab4d106b6faac07] |
| phf_macros 0.11.3 [Rust macOS graph] | MIT | https://github.com/rust-phf/rust-phf | LICENSE [0ab4d106b6faac07] |
| phf_generator 0.11.3 [Rust macOS graph] | MIT | https://github.com/rust-phf/rust-phf | LICENSE [0ab4d106b6faac07] |
| phf_shared 0.11.3 [Rust macOS graph] | MIT | https://github.com/rust-phf/rust-phf | LICENSE [0ab4d106b6faac07] |
| siphasher 1.0.2 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/jedisct1/rust-siphash | COPYING [c962ee4d1d05ddc1] |
| rand 0.8.5 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/rand | LICENSE-APACHE [35242e7a83f69875]; COPYRIGHT [90eb64f0279b0d94]; LICENSE-MIT [209fbbe0ad52d923] |
| rand_chacha 0.3.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/rand | LICENSE-APACHE [aaff376532ea30a0]; COPYRIGHT [90eb64f0279b0d94]; LICENSE-MIT [209fbbe0ad52d923] |
| ppv-lite86 0.2.21 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/cryptocorrosion/cryptocorrosion | LICENSE-APACHE [0218327e7a480793]; LICENSE-MIT [4cada0bd02ea3692] |
| zerocopy 0.8.39 [Rust macOS graph] | BSD-2-Clause OR Apache-2.0 OR MIT | https://github.com/google/zerocopy | LICENSE-APACHE [9d185ac6703c4b04]; LICENSE-BSD [83c1763356e822ad]; LICENSE-MIT [1a2f5c12ddc934d5] |
| rand_core 0.6.4 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/rand | LICENSE-APACHE [6df43f6f4b5d4587]; COPYRIGHT [90eb64f0279b0d94]; LICENSE-MIT [209fbbe0ad52d923] |
| getrandom 0.2.17 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom | LICENSE-APACHE [aaff376532ea30a0]; LICENSE-MIT [42fa16951ce7f24b] |
| string_cache 0.8.9 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/string-cache | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [62065228e42caebc] |
| new_debug_unreachable 1.0.6 [Rust macOS graph] | MIT | https://github.com/mbrubeck/rust-debug-unreachable | LICENSE-MIT [f7715d38a3fa1b4a] |
| parking_lot 0.12.5 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [c9a75f18b9ab2927] |
| lock_api 0.4.14 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [c9a75f18b9ab2927] |
| scopeguard 1.2.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/bluss/scopeguard | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [fb77f0a9c53e473a] |
| parking_lot_core 0.9.12 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [c9a75f18b9ab2927] |
| smallvec 1.15.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/rust-smallvec | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [0b28172679e0009b] |
| precomputed-hash 0.1.1 [Rust macOS graph] | MIT | https://github.com/emilio/precomputed-hash | LICENSE [7ca6700600dfa9c9] |
| tendril 0.4.3 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/servo/tendril | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [60a7062291b01ba0] |
| futf 0.1.5 [Rust macOS graph] | MIT / Apache-2.0 | https://github.com/servo/futf | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [60a7062291b01ba0] |
| utf-8 0.7.6 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/SimonSapin/rust-utf8 | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| phf_codegen 0.11.3 [Rust macOS graph] | MIT | https://github.com/rust-phf/rust-phf | LICENSE [0ab4d106b6faac07] |
| string_cache_codegen 0.5.4 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/string-cache | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [62065228e42caebc] |
| match_token 0.1.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/html5ever | REVIEW: none in package |
| infer 0.19.0 [Rust macOS graph] | MIT | https://github.com/bojand/infer | LICENSE [270b0d81891aa44c] |
| cfb 0.7.3 [Rust macOS graph] | MIT | https://github.com/mdsteele/rust-cfb | LICENSE [ebaac853b53fec0e] |
| fnv 1.0.7 [Rust macOS graph] | Apache-2.0 / MIT | https://github.com/servo/rust-fnv | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [65fdb6c76cd61612] |
| uuid 1.21.0 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/uuid-rs/uuid | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [436bc5a105d8e57d] |
| getrandom 0.4.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom | LICENSE-APACHE [aaff376532ea30a0]; LICENSE-MIT [523a42c25d245dde] |
| kuchikiki 0.8.8-speedreader [Rust macOS graph] | MIT | https://github.com/brave/kuchikiki | LICENSE [23f18e03dc49df91] |
| cssparser 0.29.6 [Rust macOS graph] | MPL-2.0 | https://github.com/servo/rust-cssparser | LICENSE [fab3dd6bdab226f1] |
| cssparser-macros 0.6.1 [Rust macOS graph] | MPL-2.0 | https://github.com/servo/rust-cssparser | LICENSE [fab3dd6bdab226f1] |
| dtoa-short 0.3.5 [Rust macOS graph] | MPL-2.0 | https://github.com/upsuper/dtoa-short | LICENSE [1f256ecad1928805] |
| dtoa 1.0.11 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/dtoa | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| matches 0.1.10 [Rust macOS graph] | MIT | https://github.com/SimonSapin/rust-std-candidates | LICENSE [d7b49708075b5f43] |
| phf 0.10.1 [Rust macOS graph] | MIT | https://github.com/sfackler/rust-phf | REVIEW: none in package |
| phf_macros 0.10.0 [Rust macOS graph] | MIT | https://github.com/sfackler/rust-phf | REVIEW: none in package |
| phf_generator 0.10.0 [Rust macOS graph] | MIT | https://github.com/sfackler/rust-phf | REVIEW: none in package |
| phf_shared 0.10.0 [Rust macOS graph] | MIT | https://github.com/sfackler/rust-phf | REVIEW: none in package |
| siphasher 0.3.11 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/jedisct1/rust-siphash | COPYING [306b56d1a86d1ff3] |
| proc-macro-hack 0.5.20+deprecated [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/proc-macro-hack | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [d59d2723bbc1627b] |
| syn 1.0.109 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/syn | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [23f18e03dc49df91] |
| selectors 0.24.0 [Rust macOS graph] | MPL-2.0 | https://github.com/servo/servo | REVIEW: none in package |
| derive_more 0.99.20 [Rust macOS graph] | MIT | https://github.com/JelteF/derive_more | LICENSE [8a35369f3ca263b3] |
| convert_case 0.4.0 [Rust macOS graph] | MIT | https://github.com/rutrum/convert-case | REVIEW: none in package |
| rustc_version 0.4.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/djc/rustc-version-rs | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [c9a75f18b9ab2927] |
| fxhash 0.2.1 [Rust macOS graph] | Apache-2.0/MIT | https://github.com/cbreeden/fxhash | REVIEW: none in package |
| phf 0.8.0 [Rust macOS graph] | MIT | https://github.com/sfackler/rust-phf | REVIEW: none in package |
| phf_shared 0.8.0 [Rust macOS graph] | MIT | https://github.com/sfackler/rust-phf | REVIEW: none in package |
| servo_arc 0.2.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/servo | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [23f18e03dc49df91] |
| nodrop 0.1.14 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/bluss/arrayvec | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [0245ee104228a100] |
| stable_deref_trait 1.2.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/storyyeller/stable_deref_trait | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [5e05b024f653a5ce] |
| phf_codegen 0.8.0 [Rust macOS graph] | MIT | https://github.com/sfackler/rust-phf | REVIEW: none in package |
| phf_generator 0.8.0 [Rust macOS graph] | MIT | https://github.com/sfackler/rust-phf | REVIEW: none in package |
| rand 0.7.3 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/rand | LICENSE-APACHE [aaff376532ea30a0]; COPYRIGHT [90eb64f0279b0d94]; LICENSE-MIT [209fbbe0ad52d923] |
| getrandom 0.1.16 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom | LICENSE-APACHE [aaff376532ea30a0]; LICENSE-MIT [209fbbe0ad52d923] |
| rand_chacha 0.2.2 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/rand | LICENSE-APACHE [aaff376532ea30a0]; COPYRIGHT [90eb64f0279b0d94]; LICENSE-MIT [209fbbe0ad52d923] |
| rand_core 0.5.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/rand | LICENSE-APACHE [aaff376532ea30a0]; COPYRIGHT [90eb64f0279b0d94]; LICENSE-MIT [209fbbe0ad52d923] |
| rand_pcg 0.2.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-random/rand | LICENSE-APACHE [aaff376532ea30a0]; COPYRIGHT [90eb64f0279b0d94]; LICENSE-MIT [2234e3cefee876ae] |
| regex 1.12.3 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/regex | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [6485b8ed310d3f03] |
| aho-corasick 1.1.4 [Rust macOS graph] | Unlicense OR MIT | https://github.com/BurntSushi/aho-corasick | COPYING [01c266bced4a434d]; LICENSE-MIT [0f96a83840e146e4] |
| regex-automata 0.4.14 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/regex | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [6485b8ed310d3f03] |
| regex-syntax 0.8.9 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/regex | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [6485b8ed310d3f03] |
| schemars 0.8.22 [Rust macOS graph] | MIT | https://github.com/GREsau/schemars | LICENSE [1954992a2b32e8a2] |
| dyn-clone 1.0.20 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/dyn-clone | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| indexmap 1.9.3 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/bluss/indexmap | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [ecc269ef87fd38a1] |
| hashbrown 0.12.3 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang/hashbrown | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [ff8f68cb076caf8c] |
| autocfg 1.5.0 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/cuviper/autocfg | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [27995d58ad5c1145] |
| schemars_derive 0.8.22 [Rust macOS graph] | MIT | https://github.com/GREsau/schemars | LICENSE [1954992a2b32e8a2] |
| serde_derive_internals 0.29.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/serde-rs/serde | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| url 2.5.8 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/rust-url | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [b38f11f6096706e6] |
| form_urlencoded 1.2.2 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/rust-url | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [20c7855c364d57ea] |
| idna 1.1.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/rust-url/ | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [b38f11f6096706e6] |
| idna_adapter 1.2.1 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/hsivonen/idna_adapter | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [8b43ce8accd61e9d] |
| icu_normalizer 2.1.1 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| icu_collections 2.1.1 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| displaydoc 0.2.5 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/yaahc/displaydoc | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [23f18e03dc49df91] |
| potential_utf 0.1.4 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| zerovec 0.11.5 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| yoke 0.8.1 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| yoke-derive 0.8.1 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| synstructure 0.13.2 [Rust macOS graph] | MIT | https://github.com/mystor/synstructure | LICENSE [219920e865eee70b] |
| zerofrom 0.1.6 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| zerofrom-derive 0.1.6 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| zerovec-derive 0.11.2 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| icu_normalizer_data 2.1.1 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| icu_provider 2.1.1 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| icu_locale_core 2.1.1 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| litemap 0.8.1 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| tinystr 0.8.2 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| writeable 0.6.2 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| zerotrie 0.2.3 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| icu_properties 2.1.2 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| icu_properties_data 2.1.2 [Rust macOS graph] | Unicode-3.0 | https://github.com/unicode-org/icu4x | LICENSE [f367c1b8e1aa2624] |
| utf8_iter 1.0.4 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/hsivonen/utf8_iter | LICENSE-APACHE [cfc7749b96f63bd3]; COPYRIGHT [c30152c94a6d75e0]; LICENSE-MIT [3fa4ca83dcc92378] |
| serde-untagged 0.1.9 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/serde-untagged | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| erased-serde 0.4.9 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/erased-serde | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| typeid 1.0.3 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/dtolnay/typeid | LICENSE-APACHE [62c7a1e35f564068]; LICENSE-MIT [23f18e03dc49df91] |
| serde_with 3.16.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/jonasbb/serde_with/ | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [7576269ea71f767b] |
| serde_with_macros 3.16.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/jonasbb/serde_with/ | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [7576269ea71f767b] |
| darling 0.21.3 [Rust macOS graph] | MIT | https://github.com/TedDriggs/darling | LICENSE [8ea93490d74a5a1b] |
| darling_core 0.21.3 [Rust macOS graph] | MIT | https://github.com/TedDriggs/darling | LICENSE [8ea93490d74a5a1b] |
| ident_case 1.0.1 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/TedDriggs/ident_case | LICENSE [508a77d2e7b51d98] |
| strsim 0.11.1 [Rust macOS graph] | MIT | https://github.com/rapidfuzz/strsim-rs | LICENSE [1e697ce8d21401fb] |
| darling_macro 0.21.3 [Rust macOS graph] | MIT | https://github.com/TedDriggs/darling | LICENSE [8ea93490d74a5a1b] |
| swift-rs 1.0.7 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/Brendonovich/swift-rs | LICENSE-APACHE [908a661cf763bddf]; LICENSE-MIT [f3c3e9f4febe81ff] |
| base64 0.21.7 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/marshallpierce/rust-base64 | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [0dd882e53de11566] |
| toml 0.9.12+spec-1.1.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/toml-rs/toml | LICENSE-APACHE [c6596eb7be8581c1]; LICENSE-MIT [6efb0476a1cc0850] |
| serde_spanned 1.0.4 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/toml-rs/toml | LICENSE-APACHE [c6596eb7be8581c1]; LICENSE-MIT [6efb0476a1cc0850] |
| toml_datetime 0.7.5+spec-1.1.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/toml-rs/toml | LICENSE-APACHE [c6596eb7be8581c1]; LICENSE-MIT [6efb0476a1cc0850] |
| toml_parser 1.0.9+spec-1.1.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/toml-rs/toml | LICENSE-APACHE [c6596eb7be8581c1]; LICENSE-MIT [6efb0476a1cc0850] |
| winnow 0.7.14 [Rust macOS graph] | MIT | https://github.com/winnow-rs/winnow | LICENSE-MIT [cb5aedb296c5246d] |
| toml_writer 1.0.6+spec-1.1.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/toml-rs/toml | LICENSE-APACHE [c6596eb7be8581c1]; LICENSE-MIT [6efb0476a1cc0850] |
| urlpattern 0.3.0 [Rust macOS graph] | MIT | https://github.com/denoland/rust-urlpattern | LICENSE [5cf1c9dc617e4cad] |
| unic-ucd-ident 0.9.0 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/open-i18n/rust-unic/ | REVIEW: none in package |
| unic-char-property 0.9.0 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/open-i18n/rust-unic/ | REVIEW: none in package |
| unic-char-range 0.9.0 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/open-i18n/rust-unic/ | REVIEW: none in package |
| unic-ucd-version 0.9.0 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/open-i18n/rust-unic/ | REVIEW: none in package |
| unic-common 0.9.0 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/open-i18n/rust-unic/ | REVIEW: none in package |
| walkdir 2.5.0 [Rust macOS graph] | Unlicense/MIT | https://github.com/BurntSushi/walkdir | COPYING [01c266bced4a434d]; LICENSE-MIT [0f96a83840e146e4] |
| same-file 1.0.6 [Rust macOS graph] | Unlicense/MIT | https://github.com/BurntSushi/same-file | COPYING [01c266bced4a434d]; LICENSE-MIT [cb3c929a05e6cbc9] |
| tauri-runtime 2.10.0 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri | LICENSE_APACHE-2.0 [0d542e0c8804e39a]; LICENSE_MIT [9dd42ea92cff2ede] |
| tauri-runtime-wry 2.10.0 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri | LICENSE_APACHE-2.0 [0d542e0c8804e39a]; LICENSE_MIT [9dd42ea92cff2ede] |
| tao 0.34.5 [Rust macOS graph] | Apache-2.0 | https://github.com/tauri-apps/tao | LICENSE [6dc0e068dcf3a5bc]; LICENSE.spdx [02b6448337b75777] |
| core-foundation 0.10.1 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [62065228e42caebc] |
| core-graphics 0.24.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs | LICENSE-APACHE [a60eea8175145316]; COPYRIGHT [ec82b96487e9e778]; LICENSE-MIT [62065228e42caebc] |
| core-graphics-types 0.2.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [62065228e42caebc] |
| foreign-types 0.5.0 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/sfackler/foreign-types | LICENSE-APACHE [c6596eb7be8581c1]; LICENSE-MIT [333ea3aaa3cadb81] |
| foreign-types-macros 0.2.3 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/sfackler/foreign-types | LICENSE-APACHE [c6596eb7be8581c1]; LICENSE-MIT [333ea3aaa3cadb81] |
| foreign-types-shared 0.3.1 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/sfackler/foreign-types | LICENSE-APACHE [c6596eb7be8581c1]; LICENSE-MIT [333ea3aaa3cadb81] |
| dispatch 0.2.0 [Rust macOS graph] | MIT | http://github.com/SSheldon/rust-dispatch | REVIEW: none in package |
| lazy_static 1.5.0 [Rust macOS graph] | MIT OR Apache-2.0 | https://github.com/rust-lang-nursery/lazy-static.rs | LICENSE-APACHE [a60eea8175145316]; LICENSE-MIT [0621878e61f0d0fd] |
| wry 0.54.2 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/wry | LICENSE-APACHE [a60eea8175145316]; LICENSE.spdx [26235c41e314fb0d]; LICENSE-MIT [ef88893533af22ff] |
| tokio 1.49.0 [Rust macOS graph] | MIT | https://github.com/tokio-rs/tokio | LICENSE [253cd04c6714889d] |
| pin-project-lite 0.2.16 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/taiki-e/pin-project-lite | LICENSE-APACHE [0d542e0c8804e39a]; LICENSE-MIT [23f18e03dc49df91] |
| window-vibrancy 0.6.0 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri-plugin-vibrancy | LICENSE-APACHE [a60eea8175145316]; LICENSE.spdx [7ccef0d35e8507fa]; LICENSE-MIT [617b85f62a4f1b6a] |
| tauri-build 2.5.5 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri | LICENSE_APACHE-2.0 [0d542e0c8804e39a]; LICENSE_MIT [9dd42ea92cff2ede] |
| cargo_toml 0.22.3 [Rust macOS graph] | Apache-2.0 OR MIT | https://gitlab.com/lib.rs/cargo_toml | LICENSE [ee874098519e956c] |
| tauri-winres 0.3.5 [Rust macOS graph] | MIT | https://github.com/tauri-apps/winres | LICENSE [d9fa6b0e6fed50d4] |
| embed-resource 3.0.6 [Rust macOS graph] | MIT | https://github.com/nabijaczleweli/rust-embed-resource | LICENSE [1abdbbd4e3f95e56] |
| tauri-plugin-opener 2.5.3 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace | LICENSE_APACHE-2.0 [0cec06e0e55fbc3d]; LICENSE.spdx [eb8a6c84630461b3]; LICENSE_MIT [89ff9689dcf9dd53] |
| open 5.3.3 [Rust macOS graph] | MIT | https://github.com/Byron/open-rs | LICENSE.md [e63690624d604aa6] |
| pathdiff 0.2.3 [Rust macOS graph] | MIT/Apache-2.0 | https://github.com/Manishearth/pathdiff | LICENSE-APACHE [dd7818e575815db1]; LICENSE-MIT [23f18e03dc49df91] |
| tauri-plugin 2.5.3 [Rust macOS graph] | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri | REVIEW: none in package |

## Missing local notice files — review before release

- @esbuild/darwin-arm64 0.27.3: MIT; git+https://github.com/evanw/esbuild.git
- @mediapipe/camera_utils 0.3.1675466862: Apache-2.0; https://registry.npmjs.org/@mediapipe/camera_utils/-/camera_utils-0.3.1675466862.tgz
- @mediapipe/drawing_utils 0.3.1675466124: Apache-2.0; https://registry.npmjs.org/@mediapipe/drawing_utils/-/drawing_utils-0.3.1675466124.tgz
- @mediapipe/hands 0.4.1675469240: Apache-2.0; https://registry.npmjs.org/@mediapipe/hands/-/hands-0.4.1675469240.tgz
- @rollup/rollup-darwin-arm64 4.59.0: MIT; git+https://github.com/rollup/rollup.git
- @tauri-apps/cli-darwin-arm64 2.10.0 [dev]: Apache-2.0 OR MIT; git+https://github.com/tauri-apps/tauri.git
- @tonaljs/progression 4.9.2: MIT; https://registry.npmjs.org/@tonaljs/progression/-/progression-4.9.2.tgz
- @tonaljs/rhythm-pattern 1.0.0: MIT; https://registry.npmjs.org/@tonaljs/rhythm-pattern/-/rhythm-pattern-1.0.0.tgz
- saxes 6.0.0 [dev]: ISC; https://github.com/lddubeau/saxes.git
- stackback 0.0.2 [dev]: MIT; git://github.com/shtylman/node-stackback.git
- block 0.1.6 [Rust macOS graph]: MIT; http://github.com/SSheldon/rust-block
- objc2 0.6.3 [Rust macOS graph]: MIT; https://github.com/madsmtm/objc2
- objc2-encode 4.1.0 [Rust macOS graph]: MIT; https://github.com/madsmtm/objc2
- objc2-exception-helper 0.1.1 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-app-kit 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- block2 0.6.2 [Rust macOS graph]: MIT; https://github.com/madsmtm/objc2
- objc2-cloud-kit 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-foundation 0.3.2 [Rust macOS graph]: MIT; https://github.com/madsmtm/objc2
- objc2-core-foundation 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-core-data 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-core-graphics 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-core-image 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-core-text 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-core-video 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-quartz-core 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-web-kit 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-javascript-core 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- objc2-security 0.3.2 [Rust macOS graph]: Zlib OR Apache-2.0 OR MIT; https://github.com/madsmtm/objc2
- alloc-stdlib 0.2.2 [Rust macOS graph]: BSD-3-Clause; https://github.com/dropbox/rust-alloc-no-stdlib
- mac 0.1.1 [Rust macOS graph]: MIT/Apache-2.0; https://github.com/reem/rust-mac.git
- match_token 0.1.0 [Rust macOS graph]: MIT OR Apache-2.0; https://github.com/servo/html5ever
- phf 0.10.1 [Rust macOS graph]: MIT; https://github.com/sfackler/rust-phf
- phf_macros 0.10.0 [Rust macOS graph]: MIT; https://github.com/sfackler/rust-phf
- phf_generator 0.10.0 [Rust macOS graph]: MIT; https://github.com/sfackler/rust-phf
- phf_shared 0.10.0 [Rust macOS graph]: MIT; https://github.com/sfackler/rust-phf
- selectors 0.24.0 [Rust macOS graph]: MPL-2.0; https://github.com/servo/servo
- convert_case 0.4.0 [Rust macOS graph]: MIT; https://github.com/rutrum/convert-case
- fxhash 0.2.1 [Rust macOS graph]: Apache-2.0/MIT; https://github.com/cbreeden/fxhash
- phf 0.8.0 [Rust macOS graph]: MIT; https://github.com/sfackler/rust-phf
- phf_shared 0.8.0 [Rust macOS graph]: MIT; https://github.com/sfackler/rust-phf
- phf_codegen 0.8.0 [Rust macOS graph]: MIT; https://github.com/sfackler/rust-phf
- phf_generator 0.8.0 [Rust macOS graph]: MIT; https://github.com/sfackler/rust-phf
- unic-ucd-ident 0.9.0 [Rust macOS graph]: MIT/Apache-2.0; https://github.com/open-i18n/rust-unic/
- unic-char-property 0.9.0 [Rust macOS graph]: MIT/Apache-2.0; https://github.com/open-i18n/rust-unic/
- unic-char-range 0.9.0 [Rust macOS graph]: MIT/Apache-2.0; https://github.com/open-i18n/rust-unic/
- unic-ucd-version 0.9.0 [Rust macOS graph]: MIT/Apache-2.0; https://github.com/open-i18n/rust-unic/
- unic-common 0.9.0 [Rust macOS graph]: MIT/Apache-2.0; https://github.com/open-i18n/rust-unic/
- dispatch 0.2.0 [Rust macOS graph]: MIT; http://github.com/SSheldon/rust-dispatch
- tauri-plugin 2.5.3 [Rust macOS graph]: Apache-2.0 OR MIT; https://github.com/tauri-apps/tauri

Missing text is not a permission to omit any notice. The isolated npm install was reconciled with the lock: unused Tasks Vision removed; dom-accessibility-api 0.5.16 verified against its cached official registry tarball and lock SHA512. Obtain exact upstream notices and verify delivered artefact before distribution.

## Upstream texts retrieved at pinned source revisions

- https://github.com/google-ai-edge/mediapipe/blob/v0.8.11/LICENSE — [c71d239df91726fc] in aggregate.
- https://github.com/open-i18n/rust-unic/blob/8a6ce83063d90b91ae2ce59eddb803edd393fca9/LICENSE-MIT — [23f18e03dc49df91] in aggregate.
- https://github.com/open-i18n/rust-unic/blob/5878605364af97a3358368a6eaef02104af2e016/LICENSE-MIT — [23f18e03dc49df91] in aggregate.
- https://github.com/madsmtm/objc2/blob/b4167b582b2f75f9a1be75495c41b765344fd03c/LICENSE.md — [7f976f7e9cb2d87d] in aggregate.
- https://github.com/madsmtm/objc2/blob/8d214f5477365ffcbcbb7de058c86ed9a518efb7/LICENSE.md — [7f976f7e9cb2d87d] in aggregate.
- https://github.com/madsmtm/objc2/blob/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b/LICENSE.md — [7f976f7e9cb2d87d] in aggregate.
- https://github.com/rust-phf/rust-phf/blob/bed01538ae576876f11189d541875d228acef9e8/LICENSE — [d8870d5e2ab20fc5] in aggregate.
- https://github.com/rust-phf/rust-phf/blob/3cc6f05cb07933af4cf886645d1170bdcb306b6b/LICENSE — [d8870d5e2ab20fc5] in aggregate.
- https://github.com/rust-phf/rust-phf/blob/3ea14b2166553ad6e7b9afe7244144f5d661b6c6/LICENSE — [d8870d5e2ab20fc5] in aggregate.
- https://github.com/rust-phf/rust-phf/blob/81c7cc5b48649108428671d3b8ad151f6fbdb359/LICENSE — [d8870d5e2ab20fc5] in aggregate.
- https://github.com/dropbox/rust-alloc-no-stdlib/blob/6032b6a9b20e03737135c55a0270ccffcc1438ef/LICENSE — [c0c56f26d9c051ca] in aggregate.
- https://github.com/servo/html5ever/blob/0e4e125b8672abad4ff14d1e0043d3be9305af6a/LICENSE-MIT — [86dd7f026f916daf] in aggregate.
- https://github.com/servo/servo/blob/e82d7868d999d84f6d59719e4c397e5252aecb85/LICENSE — [1af2d2b02d9c8603] in aggregate.
- https://github.com/tauri-apps/tauri/blob/8d67af37b6d3fc0aedaab58549b1bca5b34fda19/LICENSE_MIT — [9dd42ea92cff2ede] in aggregate.

objc2 upstream LICENSE.md mentions licensing nuances for Apple SDK-derived bindings. Review SDK terms and exact copyright notices before public release; it is not a blanket clearance.

## Actual Vite output module inventory (macOS release candidate)

Measured from Rollup generateBundle chunk module IDs; separately copied MediaPipe runtime/model assets are documented above. This is not a claim that all install/build/test packages are in the binary.

- @mediapipe/hands
- @tauri-apps/api
- @tonaljs/chord-type
- @tonaljs/collection
- @tonaljs/duration-value
- @tonaljs/mode
- @tonaljs/pcset
- @tonaljs/pitch
- @tonaljs/pitch-distance
- @tonaljs/pitch-interval
- @tonaljs/pitch-note
- @tonaljs/scale-type
- its-fine
- konva
- lucide-react
- react
- react-dom
- react-konva
- react-reconciler
- scheduler

## 31 Dec verification — distribution scope

The legacy Google **Hand Tracking (Lite/Full)** model card (October 2021, page 2) explicitly assigns Apache-2.0 to the detector and tracker models: https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20%28Lite_Full%29%20with%20Fairness%20Oct%202021.pdf#page=2 . The ten files in `src/vision/mediapipeHandsAssets.json` are unchanged files from npm `@mediapipe/hands@0.4.1675469240`; hashes were checked against the installed official archive. This resolves the model-weight licensing question, not an assertion that every bundled WASM third-party component has a verified separate NOTICE. Preserve the upstream Apache-2.0 text and embedded notices.

The Rust packages below declare these licences in their exact installed Cargo manifests (authors listed there are author attribution, not invented copyright notices). Where a standalone local licence file was absent, the aggregate contains the upstream licence terms retrieved so far; named source copyright notices and release-specific attribution must be retained. `alloc-stdlib` shares the pinned Dropbox BSD-3-Clause copyright notice already present in the aggregate. The exact pinned objc2 LICENSE.md is included and discloses the upstream SDK-derived-bindings caveat; PULSE does not ship the Apple SDK or framework files.

| Exact crate | Declared terms | Authors (manifest) | Source |
|---|---|---|---|
| block 0.1.6 | MIT | Steven Sheldon | http://github.com/SSheldon/rust-block |
| objc2 0.6.3 | MIT | Mads Marquart | https://github.com/madsmtm/objc2 |
| objc2-encode 4.1.0 | MIT | Mads Marquart | https://github.com/madsmtm/objc2 |
| objc2-exception-helper 0.1.1 | Zlib OR Apache-2.0 OR MIT | Mads Marquart | https://github.com/madsmtm/objc2 |
| objc2-app-kit 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| block2 0.6.2 | MIT | Mads Marquart | https://github.com/madsmtm/objc2 |
| objc2-cloud-kit 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-foundation 0.3.2 | MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-core-foundation 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-core-data 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-core-graphics 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-core-image 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-core-text 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-core-video 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-quartz-core 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-web-kit 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-javascript-core 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| objc2-security 0.3.2 | Zlib OR Apache-2.0 OR MIT | Not declared in crate manifest | https://github.com/madsmtm/objc2 |
| alloc-stdlib 0.2.2 | BSD-3-Clause | Daniel Reiter Horn | https://github.com/dropbox/rust-alloc-no-stdlib |
| mac 0.1.1 | MIT/Apache-2.0 | Jonathan Reem | https://github.com/reem/rust-mac.git |
| match_token 0.1.0 | MIT OR Apache-2.0 | Not declared in crate manifest | https://github.com/servo/html5ever |
| phf 0.10.1 | MIT | Steven Fackler | https://github.com/sfackler/rust-phf |
| phf_macros 0.10.0 | MIT | Steven Fackler | https://github.com/sfackler/rust-phf |
| phf_generator 0.10.0 | MIT | Steven Fackler | https://github.com/sfackler/rust-phf |
| phf_shared 0.10.0 | MIT | Steven Fackler | https://github.com/sfackler/rust-phf |
| selectors 0.24.0 | MPL-2.0 | The Servo Project Developers | https://github.com/servo/servo |
| convert_case 0.4.0 | MIT | David Purdum | https://github.com/rutrum/convert-case |
| fxhash 0.2.1 | Apache-2.0/MIT | cbreeden | https://github.com/cbreeden/fxhash |
| phf 0.8.0 | MIT | Steven Fackler | https://github.com/sfackler/rust-phf |
| phf_shared 0.8.0 | MIT | Steven Fackler | https://github.com/sfackler/rust-phf |
| phf_codegen 0.8.0 | MIT | Steven Fackler | https://github.com/sfackler/rust-phf |
| phf_generator 0.8.0 | MIT | Steven Fackler | https://github.com/sfackler/rust-phf |
| unic-ucd-ident 0.9.0 | MIT/Apache-2.0 | The UNIC Project Developers | https://github.com/open-i18n/rust-unic/ |
| unic-char-property 0.9.0 | MIT/Apache-2.0 | The UNIC Project Developers | https://github.com/open-i18n/rust-unic/ |
| unic-char-range 0.9.0 | MIT/Apache-2.0 | The UNIC Project Developers | https://github.com/open-i18n/rust-unic/ |
| unic-ucd-version 0.9.0 | MIT/Apache-2.0 | The UNIC Project Developers | https://github.com/open-i18n/rust-unic/ |
| unic-common 0.9.0 | MIT/Apache-2.0 | The UNIC Project Developers | https://github.com/open-i18n/rust-unic/ |
| dispatch 0.2.0 | MIT | Steven Sheldon | http://github.com/SSheldon/rust-dispatch |
| tauri-plugin 2.5.3 | Apache-2.0 OR MIT | Tauri Programme within The Commons Conservancy | https://github.com/tauri-apps/tauri |

`fxhash` 0.2.1 also carries the source header attribution to the Rust Project Developers (2015) and its upstream COPYRIGHT URL. Build/test-only npm dependencies outside the measured actual output are not redistributed in the DMG. This distinction is recorded rather than treating every installed package as embedded.
