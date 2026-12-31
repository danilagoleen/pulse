#!/usr/bin/env python3
"""Run locally with installed Surge XT AU and compiled Pulse host; mixer always muted."""
import json
import subprocess
import sys
import time

with subprocess.Popen([sys.argv[1]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1) as host:
    def receive():
        for line in host.stdout:
            if line.startswith('PULSE_AU '):
                result = json.loads(line[9:])
                assert result.get('ok'), result
                return result
        raise RuntimeError('Surge host exited')

    def send(**command):
        host.stdin.write(json.dumps(command) + '\n')
        host.stdin.flush()
        return receive()

    try:
        voices = receive()['presets']
        send(op='master', level=0, muted=True)
        for source in range(len(voices)):
            for target in range(len(voices)):
                assert send(op='preset', index=source)['voice'] == source
                send(op='note', note=60, velocity=90)
                time.sleep(.035)
                assert send(op='preset', index=target)['voice'] == target
                send(op='note', note=64, velocity=90)
                send(op='off')
        print(f'{len(voices)**2} preset transitions passed')
        send(op='shutdown')
    finally:
        if host.poll() is None:
            host.terminate()
