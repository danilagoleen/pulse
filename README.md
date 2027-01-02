# PULSE
### Perceptual Untethered Loop Synthesis Engine
**See harmony. Shape sound.**

PULSE is a gesture-controlled musical instrument. Play, shape and record independent loops with your hands using a camera, then change their harmony without having to record them again. It is built for improvisation: the pattern is yours, and the music can keep moving.

## Music you can see

Harmony is part of the instrument, not an animation added afterwards. A circle of fifths with Camelot-compatible notation, an Itten-inspired colour mapping for the twelve pitch classes, and geometric contours of intervals and scales help you see relationships between notes. Relative patterns let you move the same gesture into another key or scale while keeping its rhythmic shape.

## Play

- Use two hands for notes and effects; swap the hand roles to suit you.
- Shape sound with synthesis controls, arpeggiation and gesture mappings.
- Record independent loops on up to twelve tracks and mix their levels, pan, solo and mute.
- Shift or unify the harmony of all tracks or a selected group. Use the mixer and automation to shape the performance.
- Save and open projects, and undo or redo edits with the native menu.

## Optional local CHECK

Harmony and tempo CHECK offer advisory candidates for live improvisation. AUTO Listen is an explicitly started, bounded-memory advisory input session; Tap Downbeat lets the musician supply a first-beat anchor. See [AUTO Listen](docs/AUTO_LISTEN.md). External synchronization and independent bar polarity are not established. CHECK requires a separately configured local analysis runtime; neither Python analysis dependencies nor model weights are included. Ordinary PULSE performance requires neither. See [local CHECK setup](scripts/check-local.md).

## Optional local agent jam

PULSE supports an explicitly granted, local MCP track interface. An agent can read session state and work with assigned tracks, not take over the musician’s unassigned tracks. See [local MCP setup](docs/JAM_MCP.md) for limits and use.

## Get PULSE

PULSE 0.18.0 is available as source, adding sequence length controls, per-voice Surge gain, and the optional master LOUD control (off by default). The previous PULSE 0.15.6 is available as source and as a [macOS Apple silicon DMG preview](https://github.com/danilagoleen/pulse/releases/tag/v0.15.6). Download the [DMG](https://github.com/danilagoleen/pulse/releases/download/v0.15.6/PULSE_0.15.6_aarch64_preview.dmg) and [SHA-256 checksum](https://github.com/danilagoleen/pulse/releases/download/v0.15.6/PULSE_0.15.6_aarch64_preview.sha256). The [binary notice verification](https://github.com/danilagoleen/pulse/releases/download/v0.15.6/BINARY_NOTICE_VERIFICATION.md) is included in the release. The built-in instrument and camera tracking do not require an external synthesizer.

1. Download the DMG from the official GitHub Releases page and compare its SHA-256 checksum with the value published alongside it.
2. Open the DMG and drag PULSE into Applications.
3. **macOS security:** the current preview is ad-hoc signed, not signed with an Apple Developer ID and not notarized by Apple. macOS may warn or refuse to open it. See [Apple’s guidance on safely opening apps](https://support.apple.com/en-us/102445); do not disable Gatekeeper or ignore malware warnings. Alternatively, build from source below.
4. Grant camera access if you want gesture control (and microphone access only if you use audio input). These are separate macOS privacy permissions.

For more sounds, install optional Audio Unit instruments separately:
- [Surge XT](https://surge-synthesizer.github.io/downloads/)
- [Dexed](https://github.com/asb2m10/dexed/releases)

PULSE does not distribute those plug-ins. They remain separate projects with their own licences and installers.

## Build from source

For the macOS native build, install the Rust toolchain and Xcode Command Line Tools, plus a compatible Node.js/npm version. In the source checkout:

```sh
npm ci
npm test
npm run build
npm run tauri build
```

The macOS sidecar is built from the project Swift/C sources; the pinned MediaPipe Hands resources are copied from the installed npm package during the build.

## Licence

This release uses Mozilla Public License 2.0 for the rights-controlled PULSE code; see [LICENSE](LICENSE). Earlier MIT-licensed releases retain the rights granted by their original [MIT licence](LICENSE-MIT). Third-party components, symbols and assets retain their own licences and copyright notices; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

PULSE is an independent project. Camelot notation is a compatibility reference to the harmonic mixing system associated with Mixed In Key and Mark Davis, not a claim of affiliation or ownership.
