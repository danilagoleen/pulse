import ctypes as C, pathlib, subprocess, tempfile, math
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as td:
    lib=pathlib.Path(td)/'clock.dylib'
    subprocess.run(['clang','-std=c11','-O2','-dynamiclib',str(root/'src-tauri/surge-host/sample_clock.c'),'-o',str(lib)],check=True)
    c=C.CDLL(str(lib))
    class E(C.Structure): _fields_=[('step',C.c_double),('op',C.c_int),('note',C.c_int),('velocity',C.c_int),('gateSteps',C.c_double),('intervalSteps',C.c_double)]
    class O(C.Structure): _fields_=[('offset',C.c_uint32),('op',C.c_int),('note',C.c_int),('velocity',C.c_int),('gateFrames',C.c_uint32),('intervalFrames',C.c_uint32),('epoch',C.c_uint64)]
    c.sc_submit.argtypes=[C.c_int,C.c_uint64,C.c_uint64,C.c_double,C.c_int,C.POINTER(E),C.c_int]
    c.sc_stop.argtypes=[C.c_int,C.c_uint64]
    c.sc_render.argtypes=[C.c_int,C.c_uint64,C.c_uint32,C.POINTER(O),C.c_int]
    c.sc_dropped.restype=C.c_uint64
    e=(E*3)(E(0,2,60,104,.5,1),E(1,2,62,104,.5,1),E(2,0,0,0,0,0))
    b=(E*3)(E(0,2,65,104,.5,1),E(1,2,67,104,.5,1),E(2,0,0,0,0,0))
    origin=2048;bpm=137
    assert c.sc_submit(0,1,origin,bpm,2,e,3)
    assert c.sc_submit(1,1,origin,bpm,2,e,3)
    def render(t,f,size=512):
        out=(O*64)(); n=c.sc_render(t,f,size,out,64)
        return [(f+o.offset,o.op,o.note,o.epoch) for o in out[:n]]
    events=[];other=[];change=12000
    for f in range(0,96000,512):
        if f==12288: assert c.sc_submit(0,2,0,bpm,2,b,3)
        events+=render(0,f);other+=render(1,f)
    pulses=[x for x in events if x[1]==2];other_p=[x for x in other if x[1]==2]
    assert len(pulses)>15 and len(pulses)==len(other_p)
    # New plan applies at a boundary, never early. Other lane keeps original notes and times.
    first_new=next(x for x in pulses if x[3]==2)
    assert first_new[0]>change and first_new[2]==65
    assert all(x[2] in (60,62) for x in other_p)
    relative=[x[0] for x in other_p]
    assert all(abs((origin+i*(720000/bpm))-f)<=.5+1e-7 for i,f in enumerate(relative))
    c.sc_stop(0,2);post=render(0,96256);assert post and post[0][1]==0
    assert render(0,96768)==[];assert c.sc_dropped(0)==0 and c.sc_dropped(1)==0
    # Same absolute tempo epoch for two unequal loop lengths; phase does not reset.
    e4=(E*4)(E(0,2,60,104,.5,1),E(1,2,61,104,.5,1),E(2,2,62,104,.5,1),E(3,2,63,104,.5,1))
    e8=(E*8)(*[E(i,2,70+i,104,.5,1) for i in range(8)])
    assert c.sc_submit(2,1,2048,120,4,e4,4) and c.sc_submit(3,1,2048,120,8,e8,8)
    a=[];b=[];switch=2048+6000*3
    for f in range(0,48000,512):
        if f==10240:
            assert c.sc_submit(2,2,switch,240,4,e4,4)
            assert c.sc_submit(3,2,switch,240,8,e8,8)
        a+=render(2,f);b+=render(3,f)
    aa=[v for v in a if v[1]==2 and v[3]==2];bb=[v for v in b if v[1]==2 and v[3]==2]
    assert aa[0][0]==bb[0][0]==switch and aa[0][2]==63 and bb[0][2]==73,(aa[:3],bb[:3])
    assert all(y[0]-x[0]==3000 for x,y in zip(aa,aa[1:]))
    assert all(y[0]-x[0]==3000 for x,y in zip(bb,bb[1:]))
    print('native core: absolute sample rounding, independent tracks, epoch swap, shared tempo phase, stop; PASS')

    # Independent live ownership: silence, held notes and pulse, return at the
    # current musical phase. Reference lane must keep its original sample clock.
    c.sc_live.argtypes=[C.c_int,C.c_uint64,C.c_uint64,C.c_int,C.c_int,C.c_int,C.c_uint32,C.c_uint32]
    hold=(E*4)(E(0,1,60,96,0,0),E(1,1,62,96,0,0),E(2,2,64,104,.75,1),E(3,1,65,96,0,0))
    assert c.sc_submit(4,1,0,120,4,hold,4) and c.sc_submit(5,1,0,120,4,hold,4)
    def live(serial,mode,note=0,velocity=0,gate=0,interval=0): assert c.sc_live(4,1,serial,mode,note,velocity,gate,interval)
    def tick(f,size=512):
        a,b=render(4,f,size),render(5,f,size)
        return a,b
    a,b=tick(0);assert a==b and a[0][2]==60
    live(1,1);a,b=tick(512);assert [v[1] for v in a]==[0] and not b
    live(2,2,80,96);a,b=tick(1024);assert a==[(1024,1,80,1)]
    for f in range(1536,8192,512):
        a,b=tick(f);assert not a,(f,a)
    # Resume the current (step 1) held pitch, not the former pitch or step zero.
    live(3,0);a,b=tick(8192);assert a==[(8192,0,0,1),(8192,1,62,1)],a
    live(4,3,81,104,300,600);a,b=tick(8704);assert a==[(8704,0,0,1),(8704,2,81,1),(9004,3,0,1)],a
    live(5,1);a,b=tick(9216);assert a[0][1]==0
    for f in range(9728,13312,512):
        a,b=tick(f);assert not a
    live(6,0);a,b=tick(13312);assert a[-1][:3]==(13312,2,64),a
    for f in range(13824,17408,512):
        a,b=tick(f);assert a==b,(f,a,b)
    # Stale IPC messages cannot reassert ownership after return or stop.
    live(5,2,90,96);a,b=tick(17408);assert a==b
    live(7,2,90,96);a,b=tick(17920);assert a[-1][2]==90
    c.sc_stop(4,1);a,b=tick(18432);assert a[0][1]==0
    live(8,2,91,96);a,b=tick(18944);assert not a
    assert c.sc_dropped(4)==0
    print('native live takeover: continuous phase, silent audition, live hold/pulse, return mid held/pulse, stop/stale guard; PASS')

    # High tempo plus plan/tempo switch while live; exact phase equality for
    # simultaneous render intervals, with no recorded event leaking through.
    c.sc_phase.argtypes=[C.c_int,C.POINTER(C.c_double)]
    def phase(t):
        result=(C.c_double*5)();c.sc_phase(t,result);return list(result)
    assert c.sc_submit(6,1,0,300,4,hold,4) and c.sc_submit(7,1,0,300,4,hold,4)
    for f in range(0,32768,512):
        if f==512:assert c.sc_live(6,1,1,2,84,96,0,0)
        if f==4096:
            assert c.sc_submit(6,2,9600,120,4,hold,4) and c.sc_submit(7,2,9600,120,4,hold,4)
        if f==16384:assert c.sc_live(6,1,2,0,0,0,0,0)
        aa=render(6,f);bb=render(7,f)
        assert phase(6)[:4]==phase(7)[:4],(f,phase(6),phase(7))
        if 512<=f<16384:
            assert phase(6)[4]==84,(f,aa)
            assert all(v[1]==0 or v[2]==84 for v in aa)
        if f>16384:assert aa==bb,(f,aa,bb)
    print('live takeover keeps exact phase through 300→120 BPM native transition; PASS')

    # Empty lane joins a running ensemble at a nonzero phase. After recording
    # an edited plan is installed while hand ownership remains; resume only
    # after the new epoch, no stale notes or reset.
    c.sc_submit_phase.argtypes=[C.c_int,C.c_uint64,C.c_uint64,C.c_double,C.c_int,C.c_double,C.POINTER(E),C.c_int]
    assert c.sc_submit(8,1,0,120,4,hold,4)
    for f in range(0,12288,512):render(8,f);render(9,f)
    join=12288;phase_at_join=join/6000
    assert c.sc_submit_phase(9,1,join,120,4,phase_at_join,None,0)
    assert c.sc_live(9,1,1,2,85,96,0,0)
    for f in range(join,16384,512):
        render(8,f);a=render(9,f);assert abs(phase(8)[0]-phase(9)[0])<1e-8
        assert phase(9)[4]==85
    revised=(E*2)(E(0,1,72,96,0,0),E(2,1,73,96,0,0))
    assert c.sc_submit(9,2,16896,120,4,revised,2)
    for f in range(16384,18432,512):
        render(8,f);a=render(9,f);assert abs(phase(8)[0]-phase(9)[0])<1e-8
        assert phase(9)[4]==85
    assert phase(9)[3]==2
    assert c.sc_live(9,1,2,0,0,0,0,0)
    render(8,18432);a=render(9,18432);assert a[-1][2]==73,a
    assert abs(phase(8)[0]-phase(9)[0])<1e-8
    print('native record join at nonzero phase, phase-preserving new plan while live, return to edited notes; PASS')

    # Voice switching is a marker, not a new plan or epoch. It takes effect
    # between the old cycle note-off and new cycle note-on, unaffected by
    # another lane's different loop length.
    c.sc_queue_voice.argtypes=[C.c_int,C.c_uint64,C.c_int]
    c.sc_ack_voice.argtypes=[C.c_int,C.c_uint64]
    pulse5=(E*5)(*[E(j,2,48+j,96,.5,1) for j in range(5)])
    pulse7=(E*7)(*[E(j,2,60+j,96,.5,1) for j in range(7)])
    assert c.sc_submit(10,1,1024,120,5,pulse5,5) and c.sc_submit(11,1,1024,120,7,pulse7,7)
    a=[];b=[]
    for f in range(0,102400,512):
        if f==8192:assert c.sc_queue_voice(10,1,1)
        if f==16384:assert c.sc_queue_voice(10,2,1)  # newer ready request replaces old
        if f==40960:assert c.sc_queue_voice(10,3,0)
        if f==45056:assert c.sc_queue_voice(10,0,0) # cancel
        if f==65536:assert c.sc_queue_voice(10,4,0)
        block=render(10,f);a+=block;b+=render(11,f)
        for marker in [x for x in block if x[1]==4]:
            assert not c.sc_queue_voice(10,99,0) and not c.sc_cancel_voice(10)
            c.sc_ack_voice(10,marker[3])
    markers=[x for x in a if x[1]==4];assert markers==[(31024,4,1,2),(91024,4,0,4)],markers
    for marker in markers:
        j=a.index(marker);assert a[j-1][0]==marker[0] and a[j-1][1]==0 and a[j+1][0]==marker[0] and a[j+1][1]==2,a[j-1:j+2]
    assert all(x[3]==1 for x in a if x[1]!=4) and all(x[3]==1 for x in b)
    assert all(y[0]-x[0]==6000 for x,y in zip([x for x in a if x[1]==2],[x for x in a if x[1]==2][1:]))
    assert not [x for x in b if x[1]==4] and not c.sc_dropped(10) and not c.sc_dropped(11)
    print('voice markers: exact independent boundary, latest request, cancellation, unchanged MIDI epochs; PASS')
