// Finds button presses that expire without ever being used, using the BUF and
// USE entries from trace.log. Run: node tools/input-buffer-test.mjs
//
// A press is "used" when a USE logs the same press frame: the log prints the
// age, so pressFrame = useFrame - age. A press with no such USE was eaten.

const { Input } = await import('../src/input.js');
const { trace } = await import('../src/debug.js');
const { TUNE } = await import('../src/config.js');

function parseAge(text) {
  const m = /\+(\d+)/.exec(text);
  return m ? Number(m[1]) : null;
}

// One run. `freeze` frames start at `freezeAt`; `noPause` copies the old
// behaviour, where a frozen frame still aged the buffered press.
function sim({ frames = 60, mashGap = 3, busy = 0, freezeAt = -1, freeze = 0, noPause = false }) {
  const input = new Input({}, 9);
  const events = [];
  const pressFrames = [];
  trace.sink = (kind, text) => events.push({ kind, text, frame: input.frame });
  for (let f = 0; f < frames; f++) {
    const frozen = f >= freezeAt && f < freezeAt + freeze;
    input.update(frozen && !noPause);
    if (f % mashGap === 0) {
      input.press('L', { right: false });
      pressFrames.push(input.frame);
    }
    // The fighter only reads a button when it is free.
    if (f >= busy && input.pressed('L')) {
      // used
    }
  }
  trace.sink = null;
  const used = new Set(
    events
      .filter((e) => e.kind === 'USE')
      .map((e) => e.frame - parseAge(e.text))
  );
  const lost = pressFrames.filter((f) => !used.has(f));
  const queued = events.filter((e) => e.kind === 'BUF' && e.text.includes('QUEUED')).length;
  return { presses: pressFrames.length, used: used.size, lost: lost.length, queued };
}

function line(name, r) {
  const pct = r.presses ? Math.round((r.lost / r.presses) * 100) : 0;
  console.log(
    name.padEnd(44) +
      `presses ${String(r.presses).padStart(3)}  used ${String(r.used).padStart(3)}  ` +
      `lost ${String(r.lost).padStart(3)} (${pct}%)  queued ${r.queued}`
  );
}

console.log(`bufferFrames ${TUNE.bufferFrames}  queueFrames ${TUNE.queueFrames}\n`);

line('A mash every 3F, always free', sim({ mashGap: 3, busy: 0 }));
line('B mash every 3F, busy 20F then free', sim({ mashGap: 3, busy: 20 }));
line('C press, 10F hit-stop, free after (old clock)', sim({ mashGap: 999, busy: 11, freezeAt: 1, freeze: 10, noPause: true }));
line('D press, 10F hit-stop, free after (frozen)', sim({ mashGap: 999, busy: 11, freezeAt: 1, freeze: 10 }));
line('E press, 14F hit-stop, free after (old clock)', sim({ mashGap: 999, busy: 15, freezeAt: 1, freeze: 14, noPause: true }));
line('F press, 14F hit-stop, free after (frozen)', sim({ mashGap: 999, busy: 15, freezeAt: 1, freeze: 14 }));
line('G mash every 2F, always free', sim({ mashGap: 2, busy: 0 }));
line('H mash every 5F, busy 30F then free', sim({ mashGap: 5, busy: 30 }));
