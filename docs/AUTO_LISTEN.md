# AUTO Listen — global advisory MVP
Explicit visible AUTO LISTEN ON/OFF beside Tempo, independent of MCP grants. Starting creates exactly one persistent input-only native AudioQueue process; it never constructs the synth/output graph. Legacy continuous input and manual Check are mutually exclusive while AUTO is on. OFF cancels active analysis and kills the native capture, drops RAM history; leaving Performance or installing a new project stops first, error/stop not confirmed remains visible. No automatic start on app load, no external tool can toggle AUTO. Ordinary user tracks see advisory candidates and may explicitly apply the existing choices. MCP state exposes diagnostic snapshot only when existing ownership permissions allow state access. No tempo/harmony/transport changes are made automatically, and external beat entry still refuses as unproven.

## Stream and progressive memory
* Native four-second approximate packets of whole AQ buffers, per-packet sequence/offset, sample/host flags, timestamps and discontinuities. Three-packet native backpressure limit; lost packet/sample gap resets consumer history. No raw PCM disk storage. WebView RAM ring capped 48 seconds, overlapping latest 16s quick rhythm windows every eight newly captured seconds; slower Harmony Check every fourth worker cycle can use 24s. Exactly one analysis worker at a time; streaming input continues while worker analyzes. Raw PCM lives only in bounded native/WebView/worker memory. Harmony ages out after 48s and gap clears all old advisories.
* The existing BPM/Check heads produce candidate pulse/beat offsets and optional sparse meter; v3 combined structural head examines percussive, sustained bass/chroma repeat and weak tonal evidence as a separate structuralAdvisory only, does not promote a dense downbeat to actual bar/scheduling.
* RollingRhythm uses cumulative sample offsets from one continuous session, predicts beat in input frame units and compares NEW supported observations in successive overlapping windows; rejects/reacquires on >40ms innovation or >0.75% period change, missing/gapped/untrusted samples abstain, at least 3 compatible windows for consistent candidate, age increases uncertainty/staleness. This is **interval-level** closed-loop evidence, not a continuously updating per-beat native PLL. No LLM is in this loop. No acoustic device latency/clock alignment proven and schedulingAllowed always false. Native/internal grid pulse unchanged. Longer 4/8/16-bar phrase tracking and physically aligned external first-beat animation require further independent validation; structural head here studies only current-window acoustic meter hypotheses.
* Worker receives AUTO marker but no path or arbitrary command. Optional 24s existing harmony model may take longer; quick rhythm windows are skipped while same worker is busy rather than start parallel jobs. Manual one-shot ABI still accepts raw Capture and standard Check commands when AUTO off.

## Verification and limitations
Controlled offline tests cover explicit microphone start, single capture/read loop, cancellation, bounded memory, gaps, invalid clocks, prediction refutation and stale evidence. The deterministic worker replay detects clean tactus, tempo change, ambiguity and silence without opening a microphone. A live native integration on one macOS device also demonstrated continuous capture with 11 analysis intervals over approximately 96 seconds without observed sample gaps. This does not prove independent downbeat/bar identification, external clock alignment or compatibility with every audio device. Do not use AUTO output as a scheduling permission.

## Manual external downbeat (advisory only)
With AUTO off the existing Tap tempo is unchanged. While AUTO is listening,
that same button is Tap Downbeat. Each new explicit tap replaces the current
user anchor within the session. The native command timestamps its ingress on
the macOS monotonic host clock, not on packet/worker response arrival. IPC round
trips over 150 ms are rejected; a valid input packet maps the timestamp using
signed BigInt tick differences and measured host/sample slope (within 0.5%).
The raw tap and refined sample are separate. Initial uncertainty is 150 ms
(a conservative provisional allowance, not a measured confidence interval).
No valid native map within 12 captured seconds is rejected. Stop clears the
anchor; discontinuity rejects it. Independent tactus support may refine phase,
but is not proof of bar polarity; only independent admitted bar evidence can
produce bar-supported. Two missed observations or stale support cause
abstention; the musician can tap again. The UI and read-only MCP state expose
the entity and its reason. None of these actions change tempo, harmony, play,
or schedule against an external source. Physical device latency and native
tap ingress latency on a live instrument still require verification.
