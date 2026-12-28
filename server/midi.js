// Pioneer DDJ-FLX4 deck detection from its MIDI output, no dependencies.
// The DJ console reads the controller with Web MIDI (Chrome on the Mac), or bridge/flx4_midi.py does,
// and forwards raw 3 byte messages here. Rekordbox keeps working: macOS lets several apps read the same MIDI input.
//
// Message numbers are from the Mixxx DDJ-FLX4 mapping (res/controllers/Pioneer-DDJ-FLX4.midi.xml):
//   LOAD deck 1 / 2      note on, status 0x96, note 0x46 / 0x47
//   Channel fader 1/2    CC, status 0xB0 / 0xB1, CC 0x13 (MSB, 0-127)

export const FLX4 = {
  load: { status: 0x96, notes: { 0x46: 1, 0x47: 2 } },
  fader: { cc: 0x13, status: { 0xb0: 1, 0xb1: 2 } },
};

/**
 * Works out which deck the room can hear from the channel faders only. The crossfader is ignored (often switched off in
 * Rekordbox), and so is PLAY: counting button presses gets out of step.
 * onLoad(deck) when a LOAD button is pressed; onLive(deck) once one fader alone has been up for holdMs.
 */
export class DeckDetector {
  constructor({ onLoad, onLive, holdMs = 2000, now = () => Date.now() }) {
    this.onLoad = onLoad;
    this.onLive = onLive;
    this.holdMs = holdMs;
    this.now = now;
    this.fader = { 1: null, 2: null }; // null until the fader moves: assume up
    this.live = null;
    this.candidate = null;
    this.candidateSince = 0;
    this.lastAt = null;
    this.timer = null;
  }

  /** Feed one MIDI message: [status, data1, data2]. Returns what it meant, for logs and tests. */
  handle(msg) {
    const [status, d1, d2] = msg.map(Number);
    if (!Number.isFinite(status)) return null;
    this.lastAt = this.now();
    let what = null;
    if (status === FLX4.load.status && FLX4.load.notes[d1] && d2 > 0) {
      const deck = FLX4.load.notes[d1];
      if (this.live === deck) this.live = null;
      this.onLoad?.(deck);
      what = { load: deck };
    } else if (FLX4.fader.status[status] && d1 === FLX4.fader.cc) {
      this.fader[FLX4.fader.status[status]] = d2 / 127;
      what = { fader: FLX4.fader.status[status], value: d2 / 127 };
    }
    if (what && !what.load) this.evaluate();
    return what;
  }

  audible(n) {
    return (this.fader[n] ?? 1) > 0.25;
  }

  evaluate() {
    const a1 = this.audible(1);
    const a2 = this.audible(2);
    const only = a1 && !a2 ? 1 : a2 && !a1 ? 2 : null;
    clearTimeout(this.timer);
    if (!only || only === this.live) {
      this.candidate = null;
      return;
    }
    if (this.candidate !== only) {
      this.candidate = only;
      this.candidateSince = this.now();
    }
    const left = this.holdMs - (this.now() - this.candidateSince);
    if (left <= 0) {
      this.live = only;
      this.candidate = null;
      this.onLive?.(only);
    } else {
      this.timer = setTimeout(() => this.evaluate(), left + 5);
    }
  }

  status() {
    return { lastAt: this.lastAt, fader: { ...this.fader }, live: this.live };
  }

  close() {
    clearTimeout(this.timer);
  }
}
