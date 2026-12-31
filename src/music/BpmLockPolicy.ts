export type BpmLockPolicyConfig = {
  minBpm: number;
  maxBpm: number;
  minConfidenceToUpdate: number;
  lowConfidenceMaxJump: number;
  lockLerp: number;
};

export const DEFAULT_BPM_LOCK_POLICY: BpmLockPolicyConfig = {
  minBpm: 50,
  maxBpm: 190,
  minConfidenceToUpdate: 0.45,
  lowConfidenceMaxJump: 6,
  lockLerp: 0.18,
};

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

export const nextLockedBpm = (
  previousLockedBpm: number | null,
  observedBpm: number,
  confidence: number,
  cfg: BpmLockPolicyConfig = DEFAULT_BPM_LOCK_POLICY,
): number => {
  const observed = clamp(observedBpm, cfg.minBpm, cfg.maxBpm);
  if (previousLockedBpm === null || !Number.isFinite(previousLockedBpm)) {
    return observed;
  }

  const prev = clamp(previousLockedBpm, cfg.minBpm, cfg.maxBpm);
  const delta = observed - prev;

  if (confidence < cfg.minConfidenceToUpdate && Math.abs(delta) > cfg.lowConfidenceMaxJump) {
    return prev;
  }

  const next = prev + delta * cfg.lockLerp;
  return clamp(next, cfg.minBpm, cfg.maxBpm);
};

// Manual playing may use very slow tempos; keep the independent auto estimator bounds.
export const MIN_MANUAL_BPM=20;
export const MAX_MANUAL_BPM=300;
export function clampManualBpm(v:number):number{return Math.max(MIN_MANUAL_BPM,Math.min(MAX_MANUAL_BPM,Math.round(Number.isFinite(v)?v:120)));}
export function nextTapTempo(previous:readonly number[],now:number):{times:number[];bpm:number|null}{
 if(!Number.isFinite(now))return {times:[...previous],bpm:null};const last=previous[previous.length-1];
 if(last!==undefined&&(now-last>3300||now<=last))return {times:[now],bpm:null};
 if(last!==undefined&&now-last<180)return {times:[...previous],bpm:null};const times=[...previous,now].slice(-5);if(times.length<2)return {times,bpm:null};const intervals=times.slice(1).map((v,i)=>v-times[i]).sort((a,b)=>a-b);const n=intervals.length,m=n%2?intervals[(n-1)/2]:(intervals[n/2-1]+intervals[n/2])/2;return {times,bpm:clampManualBpm(60000/m)};
}
