// Decode the complete recording, independent of the player's current position.
export async function takeWav(blob: Blob) {
  const ctx = new OfflineAudioContext(1, 1, 48000);
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  if (!audio.length) throw new Error('Empty recording');
  const channels = Array.from({length: audio.numberOfChannels}, (_, i) => audio.getChannelData(i));
  const stride = channels.length * 2;
  const bytes = audio.length * stride;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const label = (i: number, s: string) => Array.from(s).forEach((c,j) => view.setUint8(i+j,c.charCodeAt(0)));
  label(0,'RIFF'); view.setUint32(4,36+bytes,true); label(8,'WAVEfmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true);
  view.setUint16(22,channels.length,true); view.setUint32(24,audio.sampleRate,true);
  view.setUint32(28,audio.sampleRate*stride,true); view.setUint16(32,stride,true);
  view.setUint16(34,16,true); label(36,'data'); view.setUint32(40,bytes,true);
  let offset = 44;
  for (let i=0; i<audio.length; i++) {
    for (const channel of channels) {
      const value = Math.max(-1, Math.min(1, channel[i]));
      view.setInt16(offset, Math.round(value * (value < 0 ? 32768 : 32767)), true);
      offset += 2;
    }
  }
  return new Blob([view.buffer], {type:'audio/wav'});
}
