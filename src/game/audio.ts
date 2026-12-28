// Optional ambient audio (off by default): surf noise, a slow pad, and small SFX. Tone.js is loaded lazily.
type ToneT = typeof import('tone');
export class Audio {
  on = false;
  private T: ToneT | null = null;
  private surf: any; private filter: any; private pad: any; private sfx: any; private thump: any; private loop: any; private master: any;
  async toggle() {
    if (!this.T) {
      const T = await import('tone');
      await T.start();
      this.T = T;
      this.master = new T.Volume(-6).toDestination();
      this.filter = new T.AutoFilter({ frequency: 0.08, baseFrequency: 300, octaves: 3.5 }).connect(this.master).start();
      this.surf = new T.Noise('pink').connect(this.filter); this.surf.volume.value = -20;
      const rev = new T.Reverb({ decay: 8, wet: 0.6 }).connect(this.master);
      this.pad = new T.PolySynth(T.Synth, { oscillator: { type: 'sine' }, envelope: { attack: 3, decay: 1, sustain: 0.7, release: 5 } }).connect(rev);
      this.pad.volume.value = -26;
      const chords = [['C4', 'E4', 'G4', 'B4'], ['A3', 'C4', 'E4', 'G4'], ['F3', 'A3', 'C4', 'E4'], ['G3', 'B3', 'D4', 'A4']];
      let i = 0;
      this.loop = new T.Loop((time) => { this.pad.triggerAttackRelease(chords[i++ % chords.length], '4m', time); }, '4m');
      T.getTransport().bpm.value = 60;
      this.sfx = new T.PluckSynth().connect(this.master); this.sfx.volume.value = -8;
      this.thump = new T.MembraneSynth().connect(this.master); this.thump.volume.value = -4;
    }
    const T = this.T!;
    this.on = !this.on;
    if (this.on) { this.surf.start(); this.loop.start(0); T.getTransport().start(); }
    else { this.surf.stop(); this.loop.stop(); T.getTransport().stop(); }
    return this.on;
  }
  underwater(u: boolean) { if (this.on && this.filter) this.filter.baseFrequency = u ? 90 : 300; }
  pluck(note = 'C5') { if (this.on) this.sfx?.triggerAttackRelease(note, '8n'); }
  bite() { if (this.on) this.thump?.triggerAttackRelease('C1', '8n'); }
}
