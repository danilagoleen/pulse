# Optional local CHECK analysis

PULSE core instrument, gesture tracking, playback, mixer and project functions do not require a Python analysis runtime.

The Harmony CHECK provides advisory scale and tempo candidates; the BPM CHECK provides tempo candidates only. Applying a result requires an explicit choice. Capture is initiated by the musician, lasts 8–24 seconds, and uses a native input sidecar at 48 kHz. The audio is held in memory rather than saved to disk. There is no playback monitoring or intentional mute.

For CHECK, use your own isolated Python environment. Install NumPy for BPM analysis; harmony analysis additionally requires PyTorch and Dettato 2.0.0 transcription and repair packages, with their model files already present in your local cache. See [Dettato upstream](https://github.com/kobimusic/dettato) for the Python package and model setup. Review and comply with the separate licences and model terms. PULSE does not redistribute those packages or models, download them automatically, or require them for ordinary performance.

Example for a locally configured Apple silicon app:

```sh
PULSE_CHECK_PYTHON=/absolute/path/to/venv/bin/python HF_HOME=/absolute/path/to/local-cache /Applications/PULSE.app/Contents/MacOS/tauri-app
```

For development, pass the same environment variables to `npm run tauri dev`. Allow microphone access only if you want CHECK. The worker uses offline model loading; missing dependencies or models cause an error, not a download or a musical-state change. An unconfigured interpreter causes an analysis error. An optional real microphone integration test, `python3 scripts/test_native_check_capture.py`, requires the compiled native audio host and separately installed Surge XT. The current implementation is not a guarantee of compatibility with every microphone or audio device.
