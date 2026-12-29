// Run on Node 22.15+: node --test tests/pitch-export.test.mjs
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
registerHooks({ resolve(specifier, context, next) {
  return next(specifier === '@/lib/pitch' ? new URL('../lib/pitch.ts', import.meta.url).href : specifier, context);
}});
globalThis.window = { setTimeout };
const { analyzeBuffer, tuneBuffer, encodeWav } = await import('../lib/tune.ts');

const tune = { key: 'C', scale: 'major', strength: 100, speed: 100 };
const three = [[261.625565, 35], [329.627557, -35], [391.995436, 40]];
function fixture(sr, sections=three, channels=1) {
  const length = Math.round(sr * (sections.length * 2.3 + .3));
  const mono = new Float32Array(length);
  sections.forEach(([goal, cents], index) => {
    const start = Math.round(sr * (.3 + index * 2.3));
    const hz = goal * 2 ** (cents / 1200);
    for (let i = 0; i < sr * 2; i++) {
      const t = i / sr;
      const p = 2 * Math.PI * hz * t;
      const amp = Math.min(1, t / .04, (2-t) / .06);
      mono[start+i] = amp * [.38,.22,.12,.06,.04,.025].reduce((sum, g, k) => sum + g * Math.sin(p * (k+1)), 0);
    }
  });
  const right = mono.map(x => x * .5);
  return {length, sampleRate: sr, duration: length / sr, numberOfChannels: channels, getChannelData: (i) => i ? right : mono};
}
// Independent measurement at successive positive crossings on the stable plateau.
function measure(pcm, sr, start, end, target) {
  const crossings = [];
  for (let k = Math.round(start*sr); k < Math.round(end*sr); k++) {
    if (pcm(k) <= 0 && pcm(k+1) > 0) crossings.push(k-pcm(k)/(pcm(k+1)-pcm(k)));
  }
  assert.ok(crossings.length > 10, 'stable tone remains audible');
  const f = sr * (crossings.length-1)/(crossings.at(-1)-crossings[0]);
  return 1200 * Math.log2(f/target);
}
for (const [sr, channels] of [[44100,1],[48000,2]]) {
  test(`export corrects over and under target, ${sr} Hz / ${channels} channel(s)`, async () => {
    const input = fixture(sr, three, channels);
    const analysis = await analyzeBuffer(input, tune);
    assert.equal(analysis.notes.length, 3);
    const result = await tuneBuffer(input, tune, analysis);
    const data = new DataView(await encodeWav(result.channels, sr).arrayBuffer());
    assert.equal(data.getUint16(22,true), channels);
    assert.equal(data.getUint32(24,true), sr);
    assert.equal(data.getUint32(40,true), input.length*2*channels);
    for (let c=0;c<channels;c++) for (let i=0;i<three.length;i++) {
      const base = .3 + i*2.3;
      const cents = measure(k => data.getInt16(44+2*(channels*k+c),true), sr, base+.4, base+1.6, three[i][0]);
      assert.ok(Math.abs(cents) <= 15, `tone ${i+1}, channel ${c+1}: ${cents.toFixed(2)} cents`);
      if (!c) console.log(`  tone ${i+1} at ${sr} Hz: ${cents.toFixed(2)} cents`);
    }
  });
}
test('zero strength keeps all samples and silence unchanged', async () => {
  const input=fixture(44100, three, 2);
  const analysis=await analyzeBuffer(input,tune);
  const result=await tuneBuffer(input,{...tune,strength:0},analysis);
  assert.deepEqual(result.channels,[input.getChannelData(0),input.getChannelData(1)]);
});
test('50% correction is partial and close to half the input deviation', async () => {
  const input=fixture(44100, [[261.625565,35]]);
  const settings={...tune,strength:50};
  const result=await tuneBuffer(input,settings,await analyzeBuffer(input,settings));
  const cents=measure(k=>result.channels[0][k],44100,.7,1.9,261.625565);
  assert.ok(cents>9 && cents<24, `partial correction measured ${cents.toFixed(2)} cents`);
});

test('the same detected note targets the currently selected scale', async () => {
  const sr = 44100;
  const Eb4 = 311.126984, E4 = 329.627557;
  const input = fixture(sr, [[Eb4, 22]]);
  const analysis = await analyzeBuffer(input,tune);
  const major = await tuneBuffer(input,tune,analysis);
  const minor = await tuneBuffer(input,{...tune,scale:'minor'},analysis);
  assert.ok(Math.abs(measure(k=>major.channels[0][k],sr,.7,1.9,E4)) < 15);
  assert.ok(Math.abs(measure(k=>minor.channels[0][k],sr,.7,1.9,Eb4)) < 15);
});

function continuousFixture(points, amplitude, duration) {
  const sr=44100, length=Math.round(duration*sr), signal=new Float32Array(length);
  let phase=0, segment=0;
  for(let i=0;i<length;i++){
    const t=i/sr;
    while(segment<points.length-2 && t>=points[segment+1][0]) segment++;
    const [a,m]=points[segment], [b,k]=points[segment+1];
    const midi=m+(k-m)*((t-a)/(b-a))+amplitude/100*Math.sin(2*Math.PI*5.35*t);
    phase+=2*Math.PI*440*2**((midi-69)/12)/sr;
    const fade=Math.min(1,t/.09,(duration-t)/.09);
    signal[i]=fade*(.37*Math.sin(phase)+.21*Math.sin(2*phase+.3)+.14*Math.sin(3*phase-.2));
  }
  return {length, sampleRate:sr, duration, numberOfChannels:1, getChannelData:()=>signal};
}
function quantile(values,f) {
  return [...values].sort((a,b)=>a-b)[Math.floor(f*(values.length-1))];
}
test('vibrato crossing a note boundary stays one note, with measurable expression at both settings', async () => {
  const input=continuousFixture([[0,64.31],[2.8,64.31]],43,2.8);
  const analysis=await analyzeBuffer(input,tune);
  assert.equal(analysis.notes.length,1);
  assert.equal(analysis.notes[0].midi,64);
  const cents=(signal)=>Array.from({length:100},(_,i)=>{
    const t=.4+i*.02;
    return measure(k=>signal[k],44100,t,t+.043,329.627557);
  });
  const original=cents(input.getChannelData(0));
  const range=(a)=>quantile(a,.9)-quantile(a,.1);
  const mid=cents((await tuneBuffer(input,{...tune,strength:50,speed:50},analysis)).channels[0]);
  const full=cents((await tuneBuffer(input,tune,analysis)).channels[0]);
  assert.ok(Math.abs(quantile(full,.5))<10);
  assert.ok(Math.abs(quantile(mid,.5))<23 && Math.abs(quantile(mid,.5))>8);
  assert.ok(range(mid)>range(original)*.7);
  assert.ok(range(full)>range(original)*.45 && range(full)<range(mid));
});
test('continuous phrase corrects four separate targets without removing audible transitions', async () => {
  const input=continuousFixture([[0,60.34],[.65,60.34],[.72,63.64],[1.34,63.64],[1.42,67.38],[2.04,67.38],[2.12,65.35],[2.64,65.35]],7,2.64);
  const analysis=await analyzeBuffer(input,tune);
  for (const [midi,t] of [[60,.4],[64,1.05],[67,1.8],[65,2.43]]) {
    assert.ok(analysis.notes.some(n=>n.midi===midi && n.t<t && n.t+n.dur>t));
  }
  const corrected=(await tuneBuffer(input,tune,analysis)).channels[0];
  assert.equal(corrected.length,input.length);
  for (const [midi,t] of [[60,.4],[64,1.05],[67,1.8],[65,2.43]]) {
    const target=440*2**((midi-69)/12);
    assert.ok(Math.abs(measure(i=>corrected[i],44100,t-.075,t+.075,target))<10);
  }
  for (const t of [.65,.72,1.34,1.42,2.04,2.12]) {
    const rms=(x)=>Math.sqrt(x.slice(Math.round((t-.01)*44100),Math.round((t+.01)*44100)).reduce((s,v)=>s+v*v,0)/882);
    assert.ok(rms(corrected)>rms(input.getChannelData(0))*.6,'transition must not drop out');
  }
});
