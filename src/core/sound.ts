import { createAudioPlayer, AudioPlayer } from 'expo-audio';

let player: AudioPlayer | null = null;
let last = 0;

/** Short chime for in-app alerts. Never throws. */
export function playChime() {
  const now = Date.now();
  if (now - last < 800) return;
  last = now;
  try {
    if (!player) player = createAudioPlayer(require('../../assets/sounds/chime.wav'));
    player.seekTo(0);
    player.play();
  } catch {
    // sound is optional
  }
}
