interface ValueRef<T> {current:T;}
// Camera registration stores its callback. Read current refs on each gesture rather
// than retaining the key, tempo or output routing from the day the camera started.
export function readLiveGestureControls(key:ValueRef<string>,scale:ValueRef<string>,bpm:ValueRef<number>,external:ValueRef<boolean>) {
  return {key:key.current,scale:scale.current,bpm:bpm.current || 120,external:external.current};
}
